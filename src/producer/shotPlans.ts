/**
 * Approved shot lists for scenes the writer didn't break into shots (Core
 * ADR-0013): `producer/shotplans.lfp.json`, written by LoreFountain-Producer
 * after the creator approves its Shot Planner's proposal, and read by both
 * products.
 *
 * A scene with no `SHOT:` lines is one shot. A plan splits it: each planned
 * shot starts at a paragraph of the scene and carries what a `SHOT:` line
 * would (`description`, and optionally `pose`, `light` and a duration). The
 * script is never changed by the Producer; it reads the scene as if those
 * `SHOT:` lines were written, and LoreFountain can write them in for real
 * (the same insertions, {@link shotPlanInsertions}).
 *
 * Exports the schemas and types, {@link SHOT_PLANS_FILE}, {@link readShotPlans},
 * {@link emptyShotPlans}, {@link sceneRanges}, {@link sceneSourceText},
 * {@link paragraphStarts}, {@link shotPlanInsertions}, {@link applyInsertions}
 * and {@link plannedShotMap}.
 *
 * Gotchas:
 * - A plan is used only while its scene's text is unchanged (`madeFrom`, the
 *   fingerprint of {@link sceneSourceText}) and the scene still has no
 *   `SHOT:` line. Otherwise it is stale and the scene is one shot again.
 * - `startLine` is 0-based and must be the first line of a paragraph (the line
 *   before it blank, or the scene heading), so a planned `SHOT:` line never
 *   splits a speech or an action block.
 * - Planned tags follow "Tag all shots" (`<code>-<scene>-<shot>`), so writing
 *   the plan into the script later keeps the takes made for it.
 */

import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { z } from 'zod';
import { ASSET_TAG_BODY } from '../fountain/conventions';
import { buildShotMap, type ShotMapEntity, type ShotMapEntry, type ShotMapResult } from '../shots/shotMap';
import { fingerprintText } from './fingerprint';
import { fingerprintSchema, parseRecordText, type ReadRecordResult } from './records';

/** The `schema_version` this reader supports. */
export const SHOT_PLANS_VERSION = 1;

/** The file's path, relative to the project root. */
export const SHOT_PLANS_FILE = path.join('producer', 'shotplans.lfp.json');

/** One planned shot. */
export const plannedShotSchema = z
  .object({
    /** The shot's tag, as "Tag all shots" would write it: `1x01-03-02`. */
    tag: z.string().regex(new RegExp(`^${ASSET_TAG_BODY}$`), 'a tag is lowercase letters, digits and single hyphens'),
    /** 0-based line of the paragraph the shot starts at. */
    startLine: z.number().int().nonnegative(),
    /** What the `SHOT:` line would say: framing and subject, e.g. `CLOSE on the letter`. */
    description: z.string().min(1).max(300),
    pose: z.string().min(1).max(300).optional(),
    light: z.string().min(1).max(300).optional(),
    /** A `DURATION:` in seconds, when the plan gives one. */
    durationSeconds: z.number().positive().max(600).optional(),
  })
  .strict();
export type PlannedShot = z.infer<typeof plannedShotSchema>;

/** One scene's approved plan. */
export const plannedSceneSchema = z
  .object({
    /** Fingerprint of the scene's text when the plan was made ({@link sceneSourceText}). */
    madeFrom: fingerprintSchema,
    /** The scene heading as written, for people reading the file. */
    heading: z.string().optional(),
    shots: z.array(plannedShotSchema).min(1),
    approvedAt: z.iso.datetime({ offset: true }),
    approvedBy: z.string().optional(),
  })
  .strict()
  .refine((scene) => scene.shots.every((shot, index) => index === 0 || shot.startLine > scene.shots[index - 1].startLine), {
    message: 'shots must start at increasing lines',
  });
export type PlannedScene = z.infer<typeof plannedSceneSchema>;

/** `producer/shotplans.lfp.json`: plans by episode (Production Code), then scene number. */
export const shotPlansFileSchema = z
  .object({
    schema_version: z.literal(SHOT_PLANS_VERSION),
    episodes: z.record(z.string(), z.record(z.string().regex(/^\d+$/, 'a scene number'), plannedSceneSchema)),
  })
  .strict();
export type ShotPlansFile = z.infer<typeof shotPlansFileSchema>;

/** @returns An empty plans file. */
export function emptyShotPlans(): ShotPlansFile {
  return { schema_version: SHOT_PLANS_VERSION, episodes: {} };
}

/**
 * Read `producer/shotplans.lfp.json`. A missing file reads as empty.
 *
 * @param projectRoot - Absolute path to the project root.
 * @returns The plans, or a described failure. Never throws for a bad file.
 */
export async function readShotPlans(projectRoot: string): Promise<ReadRecordResult<ShotPlansFile>> {
  let text: string;
  try {
    text = await fsp.readFile(path.join(projectRoot, SHOT_PLANS_FILE), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { ok: true, found: false, value: emptyShotPlans() };
    return { ok: false, reason: 'malformed-json', message: err instanceof Error ? err.message : String(err) };
  }
  return parseRecordText(text, shotPlansFileSchema);
}

/** A scene's lines in a script. */
export interface SceneRange {
  scene: number;
  /** 0-based line of the scene heading. */
  start: number;
  /** 0-based last line of the scene, inclusive. */
  end: number;
  /** True when the writer gave the scene `SHOT:` lines. */
  hasShotLines: boolean;
  heading?: string;
}

/**
 * Each scene's line range, from the shot map.
 *
 * @param shots - The script's shots, from `buildShotMap`.
 * @returns Ranges by scene number, scenes after the first heading only.
 */
export function sceneRanges(shots: readonly ShotMapEntry[]): Map<number, SceneRange> {
  const ranges = new Map<number, SceneRange>();
  for (const shot of shots) {
    if (shot.scene === 0) continue;
    const range = ranges.get(shot.scene);
    if (!range) {
      ranges.set(shot.scene, {
        scene: shot.scene,
        start: shot.lines.start,
        end: shot.lines.end,
        hasShotLines: shot.shot > 0,
        ...(shot.sceneHeading !== undefined ? { heading: shot.sceneHeading } : {}),
      });
      continue;
    }
    range.start = Math.min(range.start, shot.lines.start);
    range.end = Math.max(range.end, shot.lines.end);
    if (shot.shot > 0) range.hasShotLines = true;
  }
  return ranges;
}

/** A script's lines, whatever its line endings. */
function splitLines(text: string): string[] {
  return text.split(/\r\n|\r|\n/);
}

/**
 * A scene's text as a plan's fingerprint sees it: its lines with trailing
 * spaces removed, so only real edits make a plan stale.
 *
 * @param scriptText - The script.
 * @param range - The scene's range.
 * @returns The text.
 */
export function sceneSourceText(scriptText: string, range: Pick<SceneRange, 'start' | 'end'>): string {
  return splitLines(scriptText)
    .slice(range.start, range.end + 1)
    .map((line) => line.replace(/\s+$/, ''))
    .join('\n')
    .trim();
}

/**
 * The lines in a scene where a shot can start: the first line of each
 * paragraph after the heading.
 *
 * @param scriptText - The script.
 * @param range - The scene's range.
 * @returns 0-based lines, in order.
 */
export function paragraphStarts(scriptText: string, range: Pick<SceneRange, 'start' | 'end'>): number[] {
  const lines = splitLines(scriptText);
  const starts: number[] = [];
  for (let line = range.start + 1; line <= range.end && line < lines.length; line += 1) {
    if (lines[line].trim() === '') continue;
    if (line === range.start + 1 || lines[line - 1].trim() === '') starts.push(line);
  }
  return starts;
}

/** Lines to put before one line of a script. */
export interface ShotPlanInsertion {
  /** 0-based line of the original script the lines go before. */
  beforeLine: number;
  lines: string[];
}

/** What {@link shotPlanInsertions} found. */
export interface ShotPlanApplication {
  insertions: ShotPlanInsertion[];
  /** Scenes whose plan is used. */
  applied: number[];
  /** Scenes whose plan isn't used, and why. */
  stale: Array<{ scene: number; reason: 'changed' | 'has-shot-lines' | 'missing' | 'bad-start' }>;
}

/** One line of text with no line breaks, for a prefix line. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * The `SHOT:` lines an episode's plans add, scene by scene: the planned
 * shot's `SHOT: [tag] description`, then its `POSE:`, `LIGHT:` and
 * `DURATION:` lines, then a blank line, before the paragraph it starts at.
 *
 * @param scriptText - The script.
 * @param shots - Its shots, from `buildShotMap`.
 * @param plans - The episode's plans by scene number, if any.
 * @returns The insertions in line order, with the scenes used and skipped.
 */
export function shotPlanInsertions(scriptText: string, shots: readonly ShotMapEntry[], plans: Readonly<Record<string, PlannedScene>> | undefined): ShotPlanApplication {
  const result: ShotPlanApplication = { insertions: [], applied: [], stale: [] };
  if (!plans) return result;
  const ranges = sceneRanges(shots);
  for (const [key, plan] of Object.entries(plans).sort(([a], [b]) => Number(a) - Number(b))) {
    const scene = Number(key);
    const range = ranges.get(scene);
    if (!range) {
      result.stale.push({ scene, reason: 'missing' });
      continue;
    }
    if (range.hasShotLines) {
      result.stale.push({ scene, reason: 'has-shot-lines' });
      continue;
    }
    if (fingerprintText(sceneSourceText(scriptText, range)) !== plan.madeFrom) {
      result.stale.push({ scene, reason: 'changed' });
      continue;
    }
    const starts = new Set(paragraphStarts(scriptText, range));
    if (!plan.shots.every((shot) => starts.has(shot.startLine))) {
      result.stale.push({ scene, reason: 'bad-start' });
      continue;
    }
    for (const shot of plan.shots) {
      result.insertions.push({
        beforeLine: shot.startLine,
        lines: [
          `SHOT: [${shot.tag}] ${oneLine(shot.description)}`,
          ...(shot.pose ? [`POSE: ${oneLine(shot.pose)}`] : []),
          ...(shot.light ? [`LIGHT: ${oneLine(shot.light)}`] : []),
          ...(shot.durationSeconds !== undefined ? [`DURATION: ${Math.round(shot.durationSeconds * 10) / 10}s`] : []),
          '',
        ],
      });
    }
    result.applied.push(scene);
  }
  result.insertions.sort((a, b) => a.beforeLine - b.beforeLine);
  return result;
}

/**
 * Put lines into a script.
 *
 * @param scriptText - The script.
 * @param insertions - What to insert, in any order.
 * @returns The new text (with `\n` line breaks), and a function from a line of the new text to the original line it stands for (an inserted line maps to the line it was put before).
 */
export function applyInsertions(scriptText: string, insertions: readonly ShotPlanInsertion[]): { text: string; toOriginal: (line: number) => number } {
  const lines = splitLines(scriptText);
  const sorted = [...insertions].sort((a, b) => a.beforeLine - b.beforeLine);
  const out: string[] = [];
  const origin: number[] = [];
  let next = 0;
  for (let line = 0; line < lines.length; line += 1) {
    while (next < sorted.length && sorted[next].beforeLine === line) {
      for (const inserted of sorted[next].lines) {
        out.push(inserted);
        origin.push(line);
      }
      next += 1;
    }
    out.push(lines[line]);
    origin.push(line);
  }
  return { text: out.join('\n'), toOriginal: (line) => origin[Math.max(0, Math.min(origin.length - 1, line))] ?? line };
}

/**
 * A script's shot map with its approved plans in it: the shots it would have
 * if the planned `SHOT:` lines were written, with every line number still
 * pointing at the script as written.
 *
 * @param scriptText - The script.
 * @param shotMap - Its shot map, from `buildShotMap`.
 * @param entities - The entities the shot map was built with.
 * @param plans - The episode's plans by scene number, if any.
 * @param options - The same options the shot map was built with.
 * @returns The shot map (the original one when no plan applies; its `issues` are always the original's), and which scenes' plans were used or skipped.
 */
export function plannedShotMap(
  scriptText: string,
  shotMap: ShotMapResult,
  entities: readonly ShotMapEntity[],
  plans: Readonly<Record<string, PlannedScene>> | undefined,
  options: { sfxAsCue?: boolean } = {},
): { shotMap: ShotMapResult; applied: number[]; stale: ShotPlanApplication['stale'] } {
  const found = shotPlanInsertions(scriptText, shotMap.shots, plans);
  if (found.insertions.length === 0) return { shotMap, applied: found.applied, stale: found.stale };
  const { text, toOriginal } = applyInsertions(scriptText, found.insertions);
  const rebuilt = buildShotMap(text, entities, options);
  const shots = rebuilt.shots.map((shot) => remapLines(shot, toOriginal));
  return { shotMap: { ...shotMap, shots, hasExplicitShots: shotMap.hasExplicitShots || rebuilt.hasExplicitShots }, applied: found.applied, stale: found.stale };
}

/** A shot with every line number mapped back to the original script. */
function remapLines(shot: ShotMapEntry, toOriginal: (line: number) => number): ShotMapEntry {
  const withLine = <T extends { line: number }>(item: T): T => ({ ...item, line: toOriginal(item.line) });
  return {
    ...shot,
    lines: { start: toOriginal(shot.lines.start), end: toOriginal(shot.lines.end) },
    spoken: shot.spoken.map((entry) => ('line' in entry && typeof entry.line === 'number' ? withLine(entry) : entry)),
    action: shot.action.map(withLine),
    onScreen: shot.onScreen.map(withLine),
    ...(shot.looks ? { looks: shot.looks.map(withLine) } : {}),
    ...(shot.versions ? { versions: shot.versions.map(withLine) } : {}),
    cues: shot.cues.map(toOriginal),
  };
}
