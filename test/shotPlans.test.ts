/**
 * Unit tests for `producer/shotPlans.ts` (ADR-0013): the plans file, scene
 * ranges and paragraph starts, the insertions a plan makes, and the shot map
 * with plans applied.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fingerprintText } from '../src/producer/fingerprint';
import {
  applyInsertions,
  paragraphStarts,
  plannedShotMap,
  readShotPlans,
  sceneRanges,
  sceneSourceText,
  shotPlanInsertions,
  shotPlansFileSchema,
  SHOT_PLANS_FILE,
  type PlannedScene,
} from '../src/producer/shotPlans';
import { buildShotMap, type ShotMapEntity } from '../src/shots/shotMap';

const ENTITIES: ShotMapEntity[] = [{ id: 'mara', type: 'character', names: ['Mara'] }];

const SCRIPT = [
  'Title: S', // 0
  'Production Code: 1x01', // 1
  '', // 2
  'INT. HOLLOW HOUSE - NIGHT', // 3
  '', // 4
  'Rain on the glass.', // 5
  'A stove ticks.', // 6
  '', // 7
  'MARA', // 8
  'Who is there?', // 9
  '', // 10
  'SFX: [knock] a knock', // 11
  '', // 12
  'She opens the door.', // 13
  '', // 14
  'EXT. STREET - NIGHT', // 15
  '', // 16
  'SHOT: [1x01-02-01] WIDE', // 17
  '', // 18
  'Empty street.', // 19
].join('\n');

const map = buildShotMap(SCRIPT, ENTITIES);
const scene1 = sceneRanges(map.shots).get(1);

/** A plan for scene 1 starting at the given lines. */
function plan(starts: number[], madeFrom = scene1 ? fingerprintText(sceneSourceText(SCRIPT, scene1)) : ''): PlannedScene {
  return {
    madeFrom,
    shots: starts.map((startLine, index) => ({ tag: `1x01-01-0${index + 1}`, startLine, description: `SHOT ${index + 1}`, ...(index === 1 ? { pose: 'Mara at the door', durationSeconds: 3 } : {}) })),
    approvedAt: '2026-12-21T10:00:00Z',
  };
}

let dir: string | undefined;
afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

describe('scenes and paragraphs', () => {
  it('finds each scene\'s lines and whether it has SHOT: lines', () => {
    expect(scene1).toMatchObject({ scene: 1, start: 3, end: 14, hasShotLines: false, heading: 'INT. HOLLOW HOUSE - NIGHT' });
    expect(sceneRanges(map.shots).get(2)).toMatchObject({ start: 17, hasShotLines: true });
  });

  it('lists paragraph starts after the heading', () => {
    expect(scene1 && paragraphStarts(SCRIPT, scene1)).toEqual([5, 8, 11, 13]);
  });

  it('fingerprints a scene ignoring trailing spaces', () => {
    const spaced = SCRIPT.replace('A stove ticks.', 'A stove ticks.   ');
    expect(scene1 && sceneSourceText(spaced, scene1)).toBe(scene1 && sceneSourceText(SCRIPT, scene1));
  });
});

describe('shotPlanInsertions', () => {
  it('puts SHOT:, POSE: and DURATION: lines before each planned paragraph', () => {
    const found = shotPlanInsertions(SCRIPT, map.shots, { '1': plan([5, 13]) });
    expect(found.applied).toEqual([1]);
    expect(found.insertions).toEqual([
      { beforeLine: 5, lines: ['SHOT: [1x01-01-01] SHOT 1', ''] },
      { beforeLine: 13, lines: ['SHOT: [1x01-01-02] SHOT 2', 'POSE: Mara at the door', 'DURATION: 3s', ''] },
    ]);
  });

  it('skips a plan whose scene changed, gained SHOT: lines, is gone or starts mid-paragraph', () => {
    const found = shotPlanInsertions(SCRIPT, map.shots, {
      '1': plan([5, 13], fingerprintText('something else')),
      '2': plan([19]),
      '7': plan([5]),
    });
    expect(found.stale).toEqual([
      { scene: 1, reason: 'changed' },
      { scene: 2, reason: 'has-shot-lines' },
      { scene: 7, reason: 'missing' },
    ]);
    expect(shotPlanInsertions(SCRIPT, map.shots, { '1': plan([5, 9]) }).stale).toEqual([{ scene: 1, reason: 'bad-start' }]);
  });
});

describe('applyInsertions', () => {
  it('inserts and maps every new line back to the original', () => {
    const { text, toOriginal } = applyInsertions('a\nb\nc', [{ beforeLine: 1, lines: ['X', ''] }]);
    expect(text).toBe('a\nX\n\nb\nc');
    expect([0, 1, 2, 3, 4].map(toOriginal)).toEqual([0, 1, 1, 1, 2]);
  });
});

describe('plannedShotMap', () => {
  it('splits a planned scene into its shots, with original line numbers', () => {
    const { shotMap, applied } = plannedShotMap(SCRIPT, map, ENTITIES, { '1': plan([5, 13]) });
    expect(applied).toEqual([1]);
    const scene = shotMap.shots.filter((shot) => shot.scene === 1 && shot.shot > 0);
    expect(scene.map((shot) => [shot.tag, shot.description, shot.lines.start, shot.lines.end])).toEqual([
      ['1x01-01-01', 'SHOT 1', 5, 12],
      ['1x01-01-02', 'SHOT 2', 13, 14],
    ]);
    expect(scene[0].spoken).toMatchObject([{ speaker: 'MARA', text: 'Who is there?', line: 9 }]);
    expect(scene[0].cues).toEqual([11]);
    expect(scene[1]).toMatchObject({ pose: 'Mara at the door', durationSeconds: 3, action: [{ text: 'She opens the door.', line: 13 }] });
    // Untouched scenes and the original issues stay as they were.
    expect(shotMap.shots.find((shot) => shot.tag === '1x01-02-01')?.lines.start).toBe(17);
    expect(shotMap.issues).toBe(map.issues);
  });

  it('returns the shot map unchanged when no plan applies', () => {
    expect(plannedShotMap(SCRIPT, map, ENTITIES, undefined).shotMap).toBe(map);
  });
});

describe('the file', () => {
  it('reads a missing file as empty, and a good one', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-plans-'));
    expect(await readShotPlans(dir)).toEqual({ ok: true, found: false, value: { schema_version: 1, episodes: {} } });
    fs.mkdirSync(path.join(dir, 'producer'));
    fs.writeFileSync(path.join(dir, SHOT_PLANS_FILE), JSON.stringify({ schema_version: 1, episodes: { '1x01': { '1': plan([5, 13]) } } }));
    const read = await readShotPlans(dir);
    expect(read.ok && read.value.episodes['1x01']['1'].shots).toHaveLength(2);
  });

  it('rejects shots out of order and a bad tag', () => {
    const bad = { schema_version: 1, episodes: { '1x01': { '1': { ...plan([13, 5]) } } } };
    expect(shotPlansFileSchema.safeParse(bad).success).toBe(false);
    const badTag = { schema_version: 1, episodes: { '1x01': { '1': { ...plan([5]), shots: [{ tag: 'Bad Tag', startLine: 5, description: 'x' }] } } } };
    expect(shotPlansFileSchema.safeParse(badTag).success).toBe(false);
  });
});
