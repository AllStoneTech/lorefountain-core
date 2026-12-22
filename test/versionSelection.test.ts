/**
 * Unit tests for character versions per scene (ADR-0012): `VERSION:` lines
 * in the shot map and breakdown, the manifest's `from`/`event` starts, the
 * choice of version for a scene, and the checks on both.
 */

import { describe, expect, it } from 'vitest';
import { characterAssetEntrySchema, type AssetVersionEntry } from '../src/assets/entityManifest';
import {
  compareProductionCodes,
  findVersionIssues,
  parseVersionStart,
  selectVersion,
  versionsInEffect,
} from '../src/assets/versionSelection';
import { matchPrefixLine } from '../src/fountain/conventions';
import { buildBreakdown } from '../src/shots/breakdown';
import { buildShotMap, parseVersionText, type ShotMapEntity } from '../src/shots/shotMap';

const ENTITIES: ShotMapEntity[] = [
  { id: 'lucien', type: 'character', names: ['Lucien', 'Lucien Marr'] },
  { id: 'mara', type: 'character', names: ['Mara'] },
];

const lines = (...parts: string[]): string => parts.join('\n');
const v = (version: number, extra: Partial<AssetVersionEntry> = {}): AssetVersionEntry => ({ version, file: `characters/lucien-v${version}.png`, ...extra });

describe('compareProductionCodes', () => {
  it('orders codes as numbers', () => {
    const codes = ['2x01', '1x10', '1x9', '1x02'];
    expect([...codes].sort(compareProductionCodes)).toEqual(['1x02', '1x9', '1x10', '2x01']);
    expect(compareProductionCodes('1X03', '1x03')).toBe(0);
  });
});

describe('parseVersionStart', () => {
  const events = new Map<string, string | undefined>([['the-scar', '2x03'], ['undated', undefined]]);
  it('reads a code, or a code and scene', () => {
    expect(parseVersionStart(v(2, { from: '2x01' }))).toEqual({ productionCode: '2x01' });
    expect(parseVersionStart(v(2, { from: ' 2x01 / 4 ' }))).toEqual({ productionCode: '2x01', scene: 4 });
  });
  it('resolves an event through its production code, and gives nothing for a baseline or bad start', () => {
    expect(parseVersionStart(v(2, { event: 'the-scar' }), events)).toEqual({ productionCode: '2x03' });
    expect(parseVersionStart(v(2, { event: 'undated' }), events)).toBeUndefined();
    expect(parseVersionStart(v(1))).toBeUndefined();
    expect(parseVersionStart(v(2, { from: '2x01/four' }))).toBeUndefined();
  });
  it('prefers from over event', () => {
    expect(parseVersionStart(v(2, { from: '1x05', event: 'the-scar' }), events)).toEqual({ productionCode: '1x05' });
  });
});

describe('selectVersion', () => {
  const versions = [v(1), v(2, { from: '2x01' }), v(3, { from: '2x05/3' })];

  it('picks the version with the latest start at or before the scene', () => {
    expect(selectVersion(versions, { productionCode: '1x12', scene: 4 })?.entry.version).toBe(1);
    expect(selectVersion(versions, { productionCode: '2x01', scene: 1 })?.entry.version).toBe(2);
    expect(selectVersion(versions, { productionCode: '2x05', scene: 2 })?.entry.version).toBe(2);
    expect(selectVersion(versions, { productionCode: '2x05', scene: 3 })).toEqual({ entry: versions[2], reason: 'start' });
    expect(selectVersion(versions, { productionCode: '3x01', scene: 1 })?.entry.version).toBe(3);
  });

  it('keeps the old behavior when no version has a start: the highest', () => {
    expect(selectVersion([v(1), v(2), v(3)], { productionCode: '1x01', scene: 1 })).toEqual({ entry: v(3), reason: 'baseline' });
  });

  it('lets a VERSION: override win, when the version exists', () => {
    expect(selectVersion(versions, { productionCode: '2x05', scene: 4 }, { override: 1 })).toEqual({ entry: versions[0], reason: 'override' });
    expect(selectVersion(versions, { productionCode: '2x05', scene: 4 }, { override: 9 })?.entry.version).toBe(3);
  });

  it('places event starts, and skips starts it cannot place', () => {
    const events = new Map<string, string | undefined>([['the-scar', '2x03']]);
    const byEvent = [v(1), v(2, { event: 'the-scar' }), v(3, { event: 'missing' }), v(4, { from: 'not a code/x' })];
    expect(selectVersion(byEvent, { productionCode: '2x02', scene: 9 }, { events })?.entry.version).toBe(1);
    expect(selectVersion(byEvent, { productionCode: '2x03', scene: 1 }, { events })?.entry.version).toBe(2);
    expect(selectVersion(byEvent, { productionCode: '9x99', scene: 1 }, { events })?.entry.version).toBe(2);
  });

  it('shows the earliest version when every version starts later', () => {
    expect(selectVersion([v(2, { from: '2x01' }), v(3, { from: '3x01' })], { productionCode: '1x01', scene: 1 })).toEqual({ entry: v(2, { from: '2x01' }), reason: 'baseline' });
  });

  it('returns nothing for no versions', () => {
    expect(selectVersion([], { productionCode: '1x01', scene: 1 })).toBeUndefined();
  });
});

describe('the manifest schema', () => {
  it('accepts from and event on a version', () => {
    const parsed = characterAssetEntrySchema.safeParse({ versions: [{ version: 1, file: 'a.png' }, { version: 2, file: 'b.png', from: '2x01/4', event: 'the-scar' }] });
    expect(parsed.success).toBe(true);
  });
  it('rejects an empty from', () => {
    expect(characterAssetEntrySchema.safeParse({ versions: [{ version: 2, file: 'b.png', from: '' }] }).success).toBe(false);
  });
});

describe('VERSION: lines', () => {
  it('is a prefix line', () => {
    expect(matchPrefixLine('VERSION: LUCIEN 1')).toEqual({ keyword: 'VERSION', rest: 'LUCIEN 1', forced: false });
  });

  it('reads the number as 1, v1 or version 1', () => {
    expect(parseVersionText('LUCIEN 1', ENTITIES)).toEqual({ characterEntity: 'lucien', character: 'Lucien', version: 1 });
    expect(parseVersionText('Lucien Marr v2', ENTITIES)?.version).toBe(2);
    expect(parseVersionText('lucien version 3', ENTITIES)?.version).toBe(3);
    expect(parseVersionText('LUCIEN young', ENTITIES)?.version).toBeUndefined();
    expect(parseVersionText('LUCIEN 0', ENTITIES)?.version).toBeUndefined();
    expect(parseVersionText('NOBODY 1', ENTITIES)).toBeUndefined();
  });

  const script = lines(
    'INT. DOCKS - NIGHT', // 0
    '', // 1
    'SHOT: [a] WIDE', // 2
    '', // 3
    'Lucien waits.', // 4
    '', // 5
    'INT. CHAPEL - DAY (FLASHBACK)', // 6
    '', // 7
    'VERSION: LUCIEN 1', // 8
    '', // 9
    'SHOT: [b] CLOSE', // 10
    '', // 11
    'Young Lucien prays.', // 12
    '', // 13
    'SHOT: [c] WIDE', // 14
    '', // 15
    'He stands.', // 16
    '', // 17
    'INT. DOCKS - NIGHT', // 18
    '', // 19
    'SHOT: [d] WIDE', // 20
    '', // 21
    'Lucien again.', // 22
    '', // 23
    'VERSION: NOBODY 2', // 24
    '', // 25
    'VERSION: MARA', // 26
  );
  const map = buildShotMap(script, ENTITIES);
  const byTag = new Map(map.shots.map((shot) => [shot.tag ?? `${shot.scene}.${shot.shot}`, shot]));

  it('sets the version for the rest of its scene only', () => {
    expect(byTag.get('a')?.activeVersions).toBeUndefined();
    expect(byTag.get('2.0')?.versions).toEqual([{ character: 'Lucien', characterEntity: 'lucien', version: 1, line: 8 }]);
    expect(byTag.get('b')?.activeVersions).toEqual([{ characterEntity: 'lucien', version: 1 }]);
    expect(byTag.get('c')?.activeVersions).toEqual([{ characterEntity: 'lucien', version: 1 }]);
    expect(byTag.get('d')?.activeVersions).toBeUndefined();
  });

  it('warns about a line it cannot use', () => {
    expect(map.issues.filter((issue) => issue.code.startsWith('version')).map((issue) => [issue.code, issue.line])).toEqual([
      ['version-unknown-character', 24],
      ['version-missing-number', 26],
    ]);
  });

  it('carries into versionsInEffect within a scene, not across', () => {
    const shots = map.shots;
    const index = (tag: string): number => shots.findIndex((shot) => shot.tag === tag);
    expect(versionsInEffect(shots[index('c')], shots[index('c') - 1]).get('lucien')).toBe(1);
    expect(versionsInEffect(shots[index('d')], shots[index('d') - 1]).size).toBe(0);
  });

  it('puts the version on the breakdown', () => {
    const breakdown = buildBreakdown(map, ENTITIES, []);
    expect(breakdown.scenes[1].cast).toEqual([{ entity: 'lucien', looks: [], version: 1 }]);
    expect(breakdown.scenes[0].cast[0].version).toBeUndefined();
  });
});

describe('findVersionIssues', () => {
  it('reports starts it cannot place, and VERSION: numbers the character lacks', () => {
    const issues = findVersionIssues({
      manifests: [
        {
          file: 'assets/manifests/characters.json',
          entries: {
            lucien: { versions: [v(1), v(2, { from: '9x01' }), v(3, { from: 'bad/x' }), v(4, { event: 'nope' }), v(5, { event: 'undated' }), v(6, { from: '1x01', event: 'the-scar' })] },
          },
        },
      ],
      productionCodes: ['1x01', '2x03'],
      events: new Map([['undated', undefined], ['the-scar', '2x03']]),
      scripts: [{ file: 'scripts/1x01.fountain', shots: buildShotMap('INT. A - DAY\n\nVERSION: LUCIEN 7\n\nLucien.\n', ENTITIES).shots }],
      characters: { lucien: { versions: [v(1), v(2)] } },
    });
    expect(issues.map((issue) => issue.code)).toEqual([
      'version-start-unknown-script',
      'version-start-format',
      'version-event-unknown',
      'version-event-no-script',
      'version-two-starts',
      'unknown-version',
    ]);
    expect(issues[5]).toMatchObject({ file: 'scripts/1x01.fountain', line: 2 });
  });

  it('reports nothing for good starts', () => {
    expect(
      findVersionIssues({
        manifests: [{ file: 'm.json', entries: { lucien: { versions: [v(1), v(2, { from: '2x03/2' }), v(3, { event: 'the-scar' })] } } }],
        productionCodes: ['2x03'],
        events: new Map([['the-scar', '2x03']]),
      }),
    ).toEqual([]);
  });
});
