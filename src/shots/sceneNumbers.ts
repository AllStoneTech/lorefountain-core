/**
 * Locked scene numbers (Fountain `#n#` after a scene heading): reading them,
 * and planning lock, unlock and renumber (Producer spec, "What the Producer
 * needs from LoreFountain"). Pure: it plans whole-line replacements; the
 * extension applies them, and writes the renumber map to the rename map
 * (`renames/renameMap`).
 *
 * Exports {@link readSceneNumbers}, {@link planLockSceneNumbers},
 * {@link planUnlockSceneNumbers}, {@link planRenumberScenes},
 * {@link SceneNumberEdit} and {@link SceneNumberPlan}.
 *
 * Gotchas:
 * - Locking keeps every number already written and numbers only the scenes
 *   without one, the way a shooting script does: a scene after `4` becomes
 *   `4A` (then `4B`), and a scene before the first numbered one becomes `A1`.
 *   With no number written anywhere, scenes are numbered 1, 2, 3.
 * - Renumbering replaces every number with 1, 2, 3 and reports each changed
 *   one as `{ from, to }`; scenes that had no number aren't in the map.
 * - Only the trailing `#…#` changes. The rest of the heading line is kept as
 *   written, including a forced `.` heading.
 */

import { scanScript } from './scanScript';

/** One scene heading and its number. */
export interface SceneNumberEntry {
  /** 0-based line of the heading. */
  line: number;
  /** The heading text, without its number. */
  heading: string;
  /** The written number, e.g. `4A`, when there is one. */
  number?: string;
}

/** A whole-line replacement. */
export interface SceneNumberEdit {
  /** 0-based line. */
  line: number;
  /** The line's new text. */
  text: string;
}

/** Result of a planner: the edits, and each scene's number afterwards. */
export interface SceneNumberPlan {
  edits: SceneNumberEdit[];
  /** Every heading in order with the number it has after the edits (none after unlocking). */
  scenes: SceneNumberEntry[];
  /** Numbers that changed from one value to another (renumbering only). */
  renamed: Array<{ from: string; to: string }>;
}

/** A trailing Fountain scene number and the space before it. */
const TRAILING_NUMBER = /\s*#[^#\n]*#\s*$/;

/**
 * Every scene heading in a script, with its number.
 *
 * @param scriptText - The `.fountain` text.
 * @returns The headings in order.
 */
export function readSceneNumbers(scriptText: string): SceneNumberEntry[] {
  return scanScript(scriptText).flatMap((item) =>
    item.kind === 'heading' ? [{ line: item.line, heading: item.text, ...(item.sceneNumber !== undefined ? { number: item.sceneNumber } : {}) }] : [],
  );
}

/**
 * Number every scene that has no number, keeping the numbers already written.
 *
 * @param scriptText - The `.fountain` text.
 * @returns The edits (none when every scene is numbered) and each scene's number.
 */
export function planLockSceneNumbers(scriptText: string): SceneNumberPlan {
  const scenes = readSceneNumbers(scriptText);
  const used = new Set(scenes.flatMap((scene) => (scene.number !== undefined ? [scene.number.toUpperCase()] : [])));
  const lines = scriptText.split(/\r\n|\r|\n/);
  const result: SceneNumberEntry[] = [];
  const edits: SceneNumberEdit[] = [];

  if (used.size === 0) {
    scenes.forEach((scene, index) => {
      const number = String(index + 1);
      result.push({ ...scene, number });
      edits.push({ line: scene.line, text: withNumber(lines[scene.line], number) });
    });
    return { edits, scenes: result, renamed: [] };
  }

  let previous: string | undefined;
  const firstNumbered = scenes.find((scene) => scene.number !== undefined)?.number as string;
  for (const scene of scenes) {
    if (scene.number !== undefined) {
      previous = scene.number;
      result.push(scene);
      continue;
    }
    // Before the first numbered scene, every new number is a prefixed one (A1, B1); after it, a suffixed one (4A, 4B).
    const number = previous === undefined || !result.some((done) => done.number === firstNumbered) ? nextPrefixed(firstNumbered, used) : nextSuffixed(previous, used);
    used.add(number.toUpperCase());
    previous = number;
    result.push({ ...scene, number });
    edits.push({ line: scene.line, text: withNumber(lines[scene.line], number) });
  }
  return { edits, scenes: result, renamed: [] };
}

/**
 * Remove every scene number.
 *
 * @param scriptText - The `.fountain` text.
 * @returns The edits (none when no scene is numbered) and the headings.
 */
export function planUnlockSceneNumbers(scriptText: string): SceneNumberPlan {
  const lines = scriptText.split(/\r\n|\r|\n/);
  const scenes = readSceneNumbers(scriptText);
  return {
    edits: scenes.filter((scene) => scene.number !== undefined).map((scene) => ({ line: scene.line, text: lines[scene.line].replace(TRAILING_NUMBER, '') })),
    scenes: scenes.map(({ line, heading }) => ({ line, heading })),
    renamed: [],
  };
}

/**
 * Number every scene 1, 2, 3 in order, replacing any written numbers.
 *
 * @param scriptText - The `.fountain` text.
 * @returns The edits, each scene's new number, and the old-to-new map for numbers that changed.
 */
export function planRenumberScenes(scriptText: string): SceneNumberPlan {
  const lines = scriptText.split(/\r\n|\r|\n/);
  const scenes = readSceneNumbers(scriptText);
  const edits: SceneNumberEdit[] = [];
  const renamed: Array<{ from: string; to: string }> = [];
  const result = scenes.map((scene, index) => {
    const number = String(index + 1);
    if (scene.number !== number) edits.push({ line: scene.line, text: withNumber(lines[scene.line], number) });
    if (scene.number !== undefined && scene.number !== number) renamed.push({ from: scene.number, to: number });
    return { ...scene, number };
  });
  return { edits, scenes: result, renamed };
}

/** A heading line with its trailing number replaced (or added). */
function withNumber(lineText: string, number: string): string {
  return `${lineText.replace(TRAILING_NUMBER, '').replace(/\s+$/, '')} #${number}#`;
}

/** The first unused `4A`, `4B`, … after `previous` (a lettered number continues its letters: after `4A` comes `4B`). */
function nextSuffixed(previous: string, used: ReadonlySet<string>): string {
  const match = /^(.*?\d+)([A-Z]*)$/i.exec(previous);
  const base = match ? match[1] : previous;
  let letters = match ? match[2].toUpperCase() : '';
  do {
    letters = nextLetters(letters);
  } while (used.has(`${base}${letters}`.toUpperCase()));
  return `${base}${letters}`;
}

/** The first unused `A1`, `B1`, … before the first numbered scene. */
function nextPrefixed(first: string, used: ReadonlySet<string>): string {
  const base = first.replace(/^[A-Z]+(?=\d)/i, '');
  let letters = '';
  do {
    letters = nextLetters(letters);
  } while (used.has(`${letters}${base}`.toUpperCase()));
  return `${letters}${base}`;
}

/** `''` → `A`, `A` → `B`, `Z` → `AA`, `AZ` → `BA`. */
function nextLetters(letters: string): string {
  if (letters === '') return 'A';
  const last = letters[letters.length - 1];
  if (last !== 'Z') return `${letters.slice(0, -1)}${String.fromCharCode(last.charCodeAt(0) + 1)}`;
  return `${nextLetters(letters.slice(0, -1))}A`;
}
