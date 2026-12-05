/**
 * The rename map, `lorefountain.renames.json` at the project root (Producer
 * spec, "Renames go through a map"). When a shot tag is renamed or scenes
 * are renumbered, LoreFountain appends what changed here; the Producer reads
 * it and updates its own records. Neither side edits the other's files.
 *
 * Exports {@link RENAME_MAP_FILE}, {@link RENAME_MAP_VERSION},
 * {@link renameMapSchema}, {@link renameEntrySchema}, their types,
 * {@link emptyRenameMap}, {@link parseRenameMapText}, {@link readRenameMap},
 * {@link appendRenames}, {@link serializeRenameMap} and
 * {@link currentShotTag}.
 *
 * Gotchas:
 * - Append-only and kept in version control: it's a history, written by
 *   LoreFountain, never regenerated. Applying it twice changes nothing,
 *   so the Producer needs no record of what it already applied.
 * - Renames chain: `a` to `b`, later `b` to `c`, and `a` resolves to `c`.
 *   A chain that loops back stops at the last new tag before the loop.
 * - Scene renames name their script (project-relative, `/` separators),
 *   since scene numbers are per script; shot tags are project-wide.
 */

import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { z } from 'zod';

/** The map's file name, at the project root. */
export const RENAME_MAP_FILE = 'lorefountain.renames.json';

/** The `schema_version` this reader supports. */
export const RENAME_MAP_VERSION = 1;

/** One rename. */
export const renameEntrySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('shot'), from: z.string().min(1), to: z.string().min(1), at: z.iso.datetime({ offset: true }) }).strict(),
  z
    .object({
      kind: z.literal('scene'),
      /** The script, relative to the project root, with `/` separators. */
      script: z.string().min(1),
      from: z.string().min(1),
      to: z.string().min(1),
      at: z.iso.datetime({ offset: true }),
    })
    .strict(),
]);
export type RenameEntry = z.infer<typeof renameEntrySchema>;

/** `lorefountain.renames.json`. */
export const renameMapSchema = z
  .object({
    schema_version: z.literal(RENAME_MAP_VERSION),
    generated_by: z.string().optional(),
    renames: z.array(renameEntrySchema),
  })
  .strict();
export type RenameMap = z.infer<typeof renameMapSchema>;

/** Outcome of reading the map. */
export type ReadRenameMapResult =
  | { ok: true; found: boolean; value: RenameMap }
  | { ok: false; reason: 'malformed-json' | 'invalid-schema' | 'newer-version'; message: string };

const GENERATED_BY = 'LoreFountain: old-to-new shot tags and scene numbers, for LoreFountain-Producer. Appended to, never rewritten.';

/** @returns An empty rename map. */
export function emptyRenameMap(): RenameMap {
  return { schema_version: RENAME_MAP_VERSION, generated_by: GENERATED_BY, renames: [] };
}

/**
 * Parse the map's text.
 *
 * @param text - The file's contents.
 * @returns The map, or a described failure. Never throws.
 */
export function parseRenameMapText(text: string): ReadRenameMapResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    return { ok: false, reason: 'malformed-json', message: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
  const version = z.object({ schema_version: z.number() }).safeParse(json);
  if (version.success && version.data.schema_version > RENAME_MAP_VERSION) {
    return { ok: false, reason: 'newer-version', message: `schema version ${version.data.schema_version} is newer than the supported ${RENAME_MAP_VERSION}; update to read it.` };
  }
  const parsed = renameMapSchema.safeParse(json);
  if (!parsed.success) {
    return { ok: false, reason: 'invalid-schema', message: parsed.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`).join('; ') };
  }
  return { ok: true, found: true, value: parsed.data };
}

/**
 * Read `lorefountain.renames.json`. A missing file reads as empty.
 *
 * @param projectRoot - Absolute path to the project root.
 * @returns The map, or a described failure. Never throws for a bad file.
 */
export async function readRenameMap(projectRoot: string): Promise<ReadRenameMapResult> {
  let text: string;
  try {
    text = await fsp.readFile(path.join(projectRoot, RENAME_MAP_FILE), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { ok: true, found: false, value: emptyRenameMap() };
    return { ok: false, reason: 'malformed-json', message: err instanceof Error ? err.message : String(err) };
  }
  return parseRenameMapText(text);
}

/**
 * Add renames to a map. Entries that rename something to itself are dropped.
 *
 * @param map - The current map.
 * @param entries - The new renames, in the order they happened.
 * @returns A new map with the entries appended. The input isn't modified.
 */
export function appendRenames(map: RenameMap, entries: readonly RenameEntry[]): RenameMap {
  return { ...map, generated_by: map.generated_by ?? GENERATED_BY, renames: [...map.renames, ...entries.filter((entry) => entry.from !== entry.to)] };
}

/**
 * The map as file text: two-space JSON with a trailing newline.
 *
 * @param map - The map to write.
 * @returns The text to write to {@link RENAME_MAP_FILE}.
 */
export function serializeRenameMap(map: RenameMap): string {
  return `${JSON.stringify(map, null, 2)}\n`;
}

/**
 * Follow a shot tag through every later rename.
 *
 * @param map - The rename map.
 * @param tag - A tag as it was once written.
 * @returns The tag it is now (the same tag when it was never renamed).
 */
export function currentShotTag(map: RenameMap, tag: string): string {
  let current = tag;
  const seen = new Set([tag]);
  for (const entry of map.renames) {
    if (entry.kind !== 'shot' || entry.from !== current) continue;
    if (seen.has(entry.to)) break;
    current = entry.to;
    seen.add(current);
  }
  return current;
}
