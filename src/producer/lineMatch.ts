/**
 * Match per-line recordings to the script's current lines by fingerprint as
 * well as position (Producer spec, "Stale assets"). Recordings are keyed by
 * position (`<shot-tag>.<n>`), so inserting or deleting a line would make
 * every later recording in the shot look stale, and attach each to the wrong
 * words. This finds where each recording's line went.
 *
 * Exports {@link matchLineTakes}, {@link applyLineRenames} and their result types.
 *
 * Gotchas:
 * - Pure: it reads takes and shots and plans renames; the Producer, which owns
 *   `producer/takes.lfp.json`, applies them.
 * - Matching runs in three passes, so an exact match is never stolen by a
 *   moved one: the same position with the same text, then the same text at a
 *   new position (within the same shot first, then anywhere in the given
 *   shots, for a line moved to another shot), then the same position with
 *   changed text (stale).
 * - When identical lines repeat, each gets one of their recordings, but not
 *   necessarily in the order they were recorded (the words are the same).
 * - Apply `renames` all at once (build the new `lines` object from the old
 *   one), never one by one: a rename's target is often another's source.
 */

import type { ShotMapEntry } from '../shots/shotMap';
import { fingerprintText, lineSourceText, spokenLinesOf } from './fingerprint';
import type { Take } from './records';

/** Where a current line's recording came from. */
export interface LineTakeMatch {
  /** The current key, `<shot-tag>.<n>`. */
  key: string;
  /** The key the recording is stored under now. */
  from: string;
  take: Take;
  /** `current`: same place, same text. `moved`: same text, new place. `stale`: same place, the text changed. */
  status: 'current' | 'moved' | 'stale';
}

/** Result of {@link matchLineTakes}. */
export interface LineTakeMatches {
  /** One per current line that has a recording, keyed by the current key. */
  byKey: Map<string, LineTakeMatch>;
  /** Recordings to store under a new key (the `moved` matches), in script order. */
  renames: Array<{ from: string; to: string }>;
  /** Keys of recordings no current line claims (a deleted line, or a shot not given). */
  unclaimed: string[];
}

/**
 * Match recordings to the current lines of some shots.
 *
 * @param shots - The shots to match, in script order (untagged shots are skipped).
 * @param lines - The accepted line takes (`takes.lines`).
 * @returns Each line's recording, the renames that keep recordings with their lines, and unclaimed recordings.
 */
export function matchLineTakes(shots: readonly ShotMapEntry[], lines: Readonly<Record<string, Take>>): LineTakeMatches {
  const current = shots.flatMap((shot) =>
    shot.tag === undefined ? [] : spokenLinesOf(shot).map((spoken) => ({ shotTag: shot.tag as string, key: `${shot.tag}.${spoken.index}`, madeFrom: fingerprintText(lineSourceText(spoken)) })),
  );
  const claimed = new Set<string>();
  const byKey = new Map<string, LineTakeMatch>();

  // 1. Same place, same text.
  for (const line of current) {
    const take = lines[line.key];
    if (take && take.madeFrom === line.madeFrom) {
      byKey.set(line.key, { key: line.key, from: line.key, take, status: 'current' });
      claimed.add(line.key);
    }
  }

  // 2. Same text, new place: the same shot first, then any shot given.
  const candidates = Object.keys(lines);
  const shotOf = (key: string): string => key.replace(/\.\d+$/, '');
  const positionOf = (key: string): number => Number(/\.(\d+)$/.exec(key)?.[1] ?? 0);
  const ordered = (keys: string[]): string[] => [...keys].sort((a, b) => shotOf(a).localeCompare(shotOf(b)) || positionOf(a) - positionOf(b));
  for (const sameShot of [true, false]) {
    for (const line of current) {
      if (byKey.has(line.key)) continue;
      const from = ordered(candidates).find((key) => !claimed.has(key) && lines[key].madeFrom === line.madeFrom && (!sameShot || shotOf(key) === line.shotTag));
      if (from === undefined) continue;
      byKey.set(line.key, { key: line.key, from, take: lines[from], status: 'moved' });
      claimed.add(from);
    }
  }

  // 3. Same place, changed text.
  for (const line of current) {
    const take = lines[line.key];
    if (byKey.has(line.key) || !take || claimed.has(line.key)) continue;
    byKey.set(line.key, { key: line.key, from: line.key, take, status: 'stale' });
    claimed.add(line.key);
  }

  const renames = current.flatMap((line) => {
    const match = byKey.get(line.key);
    return match?.status === 'moved' ? [{ from: match.from, to: line.key }] : [];
  });
  return { byKey, renames, unclaimed: candidates.filter((key) => !claimed.has(key)) };
}

/**
 * Apply {@link LineTakeMatches.renames} to a `takes.lines` object, all at once.
 *
 * @param lines - The accepted line takes.
 * @param renames - From {@link matchLineTakes}.
 * @returns A new object: each renamed take under its new key, everything else unchanged. The input isn't modified.
 */
export function applyLineRenames(lines: Readonly<Record<string, Take>>, renames: ReadonlyArray<{ from: string; to: string }>): Record<string, Take> {
  const moving = new Set(renames.map((rename) => rename.from));
  const next: Record<string, Take> = Object.fromEntries(Object.entries(lines).filter(([key]) => !moving.has(key)));
  for (const { from, to } of renames) next[to] = lines[from];
  return next;
}
