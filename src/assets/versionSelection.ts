/**
 * Which version of an entity a scene shows (ADR-0012).
 *
 * An entity manifest's `versions` are the entity's persistent baseline over
 * story-time: Lucien gets a scar in Season 2, so version 2 starts there and
 * every later scene shows it, while earlier scenes keep version 1. Each
 * version can say where it starts:
 *
 * - `from: "2x01"`: the first scene of the script with that Production Code;
 *   `from: "2x01/4"`: that script's scene 4 (scenes counted from 1 in script
 *   order, the shot map's `scene`).
 * - `event: "<timeline event id>"`: the first scene of the script that
 *   depicts the event, its `production_code`.
 * - neither: the baseline, in effect from the start.
 *
 * A scene shows the version with the latest start at or before it; versions
 * that start at the same place resolve to the higher number, so a manifest
 * with no starts at all keeps the old behavior (the highest version). A
 * `VERSION: CHARACTER n` line in the script (a flashback, say) overrides this
 * for the rest of its scene.
 *
 * Production Codes are ordered naturally (`1x9` < `1x10` < `2x01`), which is
 * the order LoreFountain's `SxEE` codes are written in.
 *
 * Exports {@link compareProductionCodes}, {@link parseVersionStart},
 * {@link selectVersion}, {@link versionsInEffect} and {@link findVersionIssues}.
 * Pure: everything comes in from the caller.
 */

import type { ShotMapEntry } from '../shots/shotMap';
import type { AssetVersionEntry } from './entityManifest';

/** Where a scene is in the story: its script's Production Code and its scene number. */
export interface StoryPosition {
  productionCode: string;
  /** 1-based scene number in the script; 0 for content before the first heading. */
  scene: number;
}

/** Where a version starts. */
export interface VersionStart {
  productionCode: string;
  /** The scene it starts in; absent for the script's start. */
  scene?: number;
}

/** What {@link selectVersion} needs besides the versions. */
export interface VersionContext {
  /** Each Timeline event's `production_code`, by event id (an event with none maps to `undefined`). */
  events?: ReadonlyMap<string, string | undefined>;
  /** A version number from a `VERSION:` line in effect for this scene. */
  override?: number;
}

/** The version chosen for a scene and why. */
export interface SelectedVersion<T extends AssetVersionEntry> {
  entry: T;
  /** `override` from a `VERSION:` line, `start` from a `from`/`event`, `baseline` when no version has started yet by then. */
  reason: 'override' | 'start' | 'baseline';
}

/**
 * Compare two Production Codes in story order, numbers compared as numbers.
 *
 * @param a - One code, e.g. `1x10`.
 * @param b - Another, e.g. `2x01`.
 * @returns Negative when `a` comes first, positive when `b` does, 0 when equal.
 */
export function compareProductionCodes(a: string, b: string): number {
  return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
}

/**
 * Read a version's start.
 *
 * @param entry - A version entry.
 * @param events - Each Timeline event's `production_code`, by id.
 * @returns The start; `undefined` for a baseline version or a start that can't be resolved (reported by {@link findVersionIssues}).
 */
export function parseVersionStart(entry: AssetVersionEntry, events?: ReadonlyMap<string, string | undefined>): VersionStart | undefined {
  if (entry.from !== undefined) {
    const match = /^\s*([^/\s]+)\s*(?:\/\s*(\d+)\s*)?$/.exec(entry.from);
    if (!match) return undefined;
    return { productionCode: match[1], ...(match[2] !== undefined ? { scene: Number(match[2]) } : {}) };
  }
  if (entry.event !== undefined) {
    const code = events?.get(entry.event);
    return code ? { productionCode: code } : undefined;
  }
  return undefined;
}

/** Whether a start is at or before a position. */
function startedBy(start: VersionStart, at: StoryPosition): boolean {
  const order = compareProductionCodes(start.productionCode, at.productionCode);
  if (order !== 0) return order < 0;
  return (start.scene ?? 0) <= at.scene;
}

/** Compare two starts: negative when `a` is earlier. */
function compareStarts(a: VersionStart, b: VersionStart): number {
  return compareProductionCodes(a.productionCode, b.productionCode) || (a.scene ?? 0) - (b.scene ?? 0);
}

/**
 * Choose the version a scene shows.
 *
 * @param versions - The entity's versions from its manifest entry.
 * @param at - The scene.
 * @param context - Timeline events and any `VERSION:` override.
 * @returns The version and why; `undefined` only when `versions` is empty.
 */
export function selectVersion<T extends AssetVersionEntry>(versions: readonly T[], at: StoryPosition, context: VersionContext = {}): SelectedVersion<T> | undefined {
  if (versions.length === 0) return undefined;
  if (context.override !== undefined) {
    const chosen = versions.find((entry) => entry.version === context.override);
    if (chosen) return { entry: chosen, reason: 'override' };
  }

  let best: { entry: T; start?: VersionStart } | undefined;
  for (const entry of versions) {
    const declared = entry.from !== undefined || entry.event !== undefined;
    const start = parseVersionStart(entry, context.events);
    // A start that can't be resolved is skipped (and reported), never treated as the baseline.
    if (declared && !start) continue;
    if (start && !startedBy(start, at)) continue;
    if (!best) {
      best = { entry, ...(start ? { start } : {}) };
      continue;
    }
    const order = start && best.start ? compareStarts(start, best.start) : start ? 1 : best.start ? -1 : 0;
    if (order > 0 || (order === 0 && entry.version > best.entry.version)) best = { entry, ...(start ? { start } : {}) };
  }
  if (best) return { entry: best.entry, reason: best.start ? 'start' : 'baseline' };

  // Every version starts later than this scene (or can't be resolved): show the earliest-numbered one.
  const earliest = versions.reduce((low, entry) => (entry.version < low.version ? entry : low));
  return { entry: earliest, reason: 'baseline' };
}

/**
 * The `VERSION:` overrides in effect in a shot: the ones set earlier in its
 * scene (carried on the shot map's `activeVersions`) and the ones written in
 * it, with the shot's start state taken from the shot before it in the same
 * scene.
 *
 * @param shot - The shot.
 * @param previous - The shot before it in the script, if any.
 * @returns Version numbers by character entity id. A shot shows the version in effect when it ends, like `activeLooks`.
 */
export function versionsInEffect(shot: ShotMapEntry, previous?: ShotMapEntry): Map<string, number> {
  const result = new Map<string, number>();
  if (previous && previous.scene === shot.scene) for (const active of previous.activeVersions ?? []) result.set(active.characterEntity, active.version);
  for (const active of shot.activeVersions ?? []) result.set(active.characterEntity, active.version);
  return result;
}

/** A problem with version starts or `VERSION:` lines. */
export interface VersionIssue {
  code: 'version-start-format' | 'version-start-unknown-script' | 'version-event-unknown' | 'version-event-no-script' | 'version-two-starts' | 'unknown-version';
  severity: 'warning';
  /** Project-relative file the issue is in: a manifest, or a script for `unknown-version`. */
  file: string;
  /** The manifest key (entity id), for a manifest issue. */
  key?: string;
  /** 0-based line, for a script issue. */
  line?: number;
  message: string;
}

/** What {@link findVersionIssues} checks. */
export interface VersionCheckInput {
  /** Each entity-keyed manifest's entries' `versions`, by project-relative manifest path, then entity id. */
  manifests: ReadonlyArray<{ file: string; entries: Readonly<Record<string, { versions: readonly AssetVersionEntry[] }>> }>;
  /** Every script's Production Code. */
  productionCodes: readonly string[];
  /** Each Timeline event's `production_code`, by event id. */
  events: ReadonlyMap<string, string | undefined>;
  /** Each script's shots, for its `VERSION:` lines, with the characters manifest's entries to check them against. */
  scripts?: ReadonlyArray<{ file: string; shots: readonly ShotMapEntry[] }>;
  /** `characters.json` entries, for checking `VERSION:` numbers. */
  characters?: Readonly<Record<string, { versions: readonly AssetVersionEntry[] }>>;
}

/**
 * Report version starts that can't be resolved, and `VERSION:` lines naming
 * a version the character doesn't have.
 *
 * @param input - The manifests, scripts and Timeline events.
 * @returns Warnings, manifests first, in manifest and key order.
 */
export function findVersionIssues(input: VersionCheckInput): VersionIssue[] {
  const issues: VersionIssue[] = [];
  const codes = new Set(input.productionCodes.map((code) => code.toLowerCase()));
  for (const manifest of input.manifests) {
    for (const [key, entry] of Object.entries(manifest.entries)) {
      for (const version of entry.versions) {
        const at = (code: VersionIssue['code'], message: string): void => {
          issues.push({ code, severity: 'warning', file: manifest.file, key, message: `${key} version ${version.version}: ${message}` });
        };
        if (version.from !== undefined && version.event !== undefined) at('version-two-starts', 'has both "from" and "event"; "from" is used. Keep one.');
        if (version.from !== undefined) {
          const start = parseVersionStart({ ...version, event: undefined });
          if (!start) at('version-start-format', `"from": "${version.from}" isn't a Production Code, or a code and a scene number like "2x01/4", so the version is never used.`);
          else if (!codes.has(start.productionCode.toLowerCase())) {
            at('version-start-unknown-script', `"from": "${version.from}" names no script's Production Code, so the version is never used. Fix the code, or remove "from" to make it the baseline.`);
          }
        } else if (version.event !== undefined) {
          if (!input.events.has(version.event)) at('version-event-unknown', `"event": "${version.event}" is no Timeline event's id, so the version is never used.`);
          else if (!input.events.get(version.event)) {
            at('version-event-no-script', `the Timeline event "${version.event}" has no production_code, so the version can't be placed in the story and is never used. Give the event the Production Code of the script that shows it.`);
          } else if (!codes.has((input.events.get(version.event) ?? '').toLowerCase())) {
            at('version-start-unknown-script', `the Timeline event "${version.event}" names production_code "${input.events.get(version.event)}", which no script has, so the version is never used.`);
          }
        }
      }
    }
  }
  for (const script of input.scripts ?? []) {
    for (const shot of script.shots) {
      for (const written of shot.versions ?? []) {
        const entry = input.characters?.[written.characterEntity];
        if (!entry || entry.versions.some((version) => version.version === written.version)) continue;
        issues.push({
          code: 'unknown-version',
          severity: 'warning',
          file: script.file,
          line: written.line,
          message: `VERSION: ${written.character} ${written.version} (line ${written.line + 1}) isn't one of ${written.character}'s versions in characters.json (${entry.versions.map((version) => version.version).join(', ')}), so the scene keeps its usual version.`,
        });
      }
    }
  }
  return issues;
}
