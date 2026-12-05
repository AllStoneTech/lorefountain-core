/**
 * Tests for `producer/lineMatch.ts`: recordings follow their lines when a
 * line is inserted, deleted, moved or edited.
 */

import { describe, expect, it } from 'vitest';
import { fingerprintText, lineSourceText, spokenLinesOf } from '../src/producer/fingerprint';
import { applyLineRenames, matchLineTakes } from '../src/producer/lineMatch';
import type { Take } from '../src/producer/records';
import { buildShotMap } from '../src/shots/shotMap';

const script = (...lines: string[]): string => `INT. A - DAY\n\nSHOT: [a] WIDE\n\n${lines.map((text) => `MARA\n${text}\n`).join('\n')}\nSHOT: [b] CLOSE\n\nMARA\nLast word.\n`;
const shots = (text: string) => buildShotMap(text, []).shots.filter((shot) => shot.tag !== undefined);

/** Takes recorded against a script: each line's key with the fingerprint of its text then. */
function recorded(text: string): Record<string, Take> {
  return Object.fromEntries(
    shots(text).flatMap((shot) =>
      spokenLinesOf(shot).map((spoken) => [
        `${shot.tag}.${spoken.index}`,
        { file: `v/${shot.tag}-${spoken.index}.wav`, fingerprint: `sha256-${'0'.repeat(64)}`, madeFrom: fingerprintText(lineSourceText(spoken)), acceptedAt: '2026-12-05T00:00:00Z' },
      ]),
    ),
  );
}

describe('matching recordings to lines', () => {
  const before = script('One.', 'Two.', 'Three.');
  const takes = recorded(before);

  it('keeps every recording where it is when nothing changed', () => {
    const result = matchLineTakes(shots(before), takes);
    expect([...result.byKey.values()].map((match) => [match.key, match.status])).toEqual([['a.1', 'current'], ['a.2', 'current'], ['a.3', 'current'], ['b.1', 'current']]);
    expect(result.renames).toEqual([]);
    expect(result.unclaimed).toEqual([]);
  });

  it('follows the later lines when one is inserted, and leaves the new line unrecorded', () => {
    const result = matchLineTakes(shots(script('One.', 'New line.', 'Two.', 'Three.')), takes);
    expect(result.renames).toEqual([{ from: 'a.2', to: 'a.3' }, { from: 'a.3', to: 'a.4' }]);
    expect(result.byKey.has('a.2')).toBe(false);
    expect(result.byKey.get('a.4')?.take.file).toBe('v/a-3.wav');
  });

  it('follows the later lines when one is deleted, and reports the deleted recording', () => {
    const result = matchLineTakes(shots(script('One.', 'Three.')), takes);
    expect(result.renames).toEqual([{ from: 'a.3', to: 'a.2' }]);
    expect(result.unclaimed).toEqual(['a.2']);
  });

  it('marks an edited line stale in place', () => {
    const result = matchLineTakes(shots(script('One.', 'Two, changed.', 'Three.')), takes);
    expect(result.byKey.get('a.2')).toMatchObject({ status: 'stale', from: 'a.2' });
    expect(result.renames).toEqual([]);
  });

  it('follows a line moved to another shot', () => {
    const moved = 'INT. A - DAY\n\nSHOT: [a] WIDE\n\nMARA\nOne.\n\nMARA\nTwo.\n\nSHOT: [b] CLOSE\n\nMARA\nThree.\n\nMARA\nLast word.\n';
    const result = matchLineTakes(shots(moved), takes);
    expect(result.renames).toEqual([{ from: 'a.3', to: 'b.1' }, { from: 'b.1', to: 'b.2' }]);
  });

  it('gives each repeated identical line one of its recordings, losing none', () => {
    const repeated = recorded(script('Again.', 'Again.'));
    const result = matchLineTakes(shots(script('First.', 'Again.', 'Again.')), repeated);
    expect(result.byKey.has('a.1')).toBe(false);
    expect(new Set([result.byKey.get('a.2')?.take.file, result.byKey.get('a.3')?.take.file])).toEqual(new Set(['v/a-1.wav', 'v/a-2.wav']));
    expect(result.unclaimed).toEqual([]);
  });
});

describe('applying renames', () => {
  it('moves every renamed take at once, keeping the rest', () => {
    const take = (file: string): Take => ({ file, fingerprint: `sha256-${'0'.repeat(64)}`, madeFrom: `sha256-${'1'.repeat(64)}`, acceptedAt: '2026-12-05T00:00:00Z' });
    const lines = { 'a.1': take('1'), 'a.2': take('2'), 'a.3': take('3') };
    const next = applyLineRenames(lines, [{ from: 'a.2', to: 'a.3' }, { from: 'a.3', to: 'a.4' }]);
    expect(Object.fromEntries(Object.entries(next).map(([key, value]) => [key, value.file]))).toEqual({ 'a.1': '1', 'a.3': '2', 'a.4': '3' });
    expect(lines['a.2'].file).toBe('2');
  });
});
