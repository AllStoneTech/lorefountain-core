/**
 * The published on-disk formats of LoreFountain's generated sidecars,
 * `<script>.shots.json` and `<script>.cues.json`, and tolerant readers for
 * them (Producer spec, "Version contract").
 *
 * Exports {@link SIDECAR_VERSION}, the Zod schemas
 * ({@link shotSidecarSchema}, {@link cueSidecarSchema} and their parts), the
 * inferred types, {@link parseShotSidecar}, {@link parseCueSidecar},
 * {@link readShotSidecar} and {@link readCueSidecar}.
 *
 * Gotchas:
 * - The extension writes these files from the script on every save, so a
 *   consumer that has the script should rebuild them in memory with its own
 *   Core (`shots/shotMap`, `cues/parseCues`) rather than trust the disk. These
 *   readers are for consumers that only have the files, and for telling a
 *   creator that a project's files are newer than the consumer supports.
 * - A newer `schema_version` is reported as `newer-version` without parsing
 *   the rest, since its shape may have changed.
 * - Objects are loose: a field added in a later Core release within the same
 *   schema version is kept, not rejected, so an older reader still works.
 */

import * as fsp from 'node:fs/promises';
import { z } from 'zod';
import type { CueType, MusicRole, MusicTiming } from '../cues/parseCues';
import type { IntExt } from '../shots/sceneHeading';

const CUE_TYPES = ['sfx', 'music', 'amb'] as const satisfies readonly CueType[];
const MUSIC_ROLES = ['BED', 'STING', 'BRIDGE', 'SOURCE BED'] as const satisfies readonly MusicRole[];
const MUSIC_TIMINGS = ['IN', 'OUT'] as const satisfies readonly MusicTiming[];
const INT_EXT = ['INT', 'EXT', 'INT/EXT'] as const satisfies readonly IntExt[];

/** The `schema_version` both sidecars are written with, and the newest these readers support. */
export const SIDECAR_VERSION = 1;

const line = z.number().int().nonnegative();

/** A spoken entry in a shot: a dialogue line, a direction, a pause or a lyric. */
export const spokenEntrySchema = z.union([
  z.looseObject({ speaker: z.string(), speakerEntity: z.string().optional(), extensions: z.array(z.string()), text: z.string(), simultaneous: z.literal(true).optional(), caption: z.literal(true).optional(), line }),
  z.looseObject({ pause: z.literal('speaker'), direction: z.string(), speaker: z.string(), speakerEntity: z.string().optional(), line }),
  z.looseObject({ pause: z.literal('scene'), durationText: z.string().optional(), durationSeconds: z.number().optional(), line }),
  z.looseObject({ direction: z.string(), speaker: z.string(), speakerEntity: z.string().optional(), line }),
  z.looseObject({ lyric: z.string(), line }),
]);

/** One shot in `.shots.json` (`ShotMapEntry` in `shots/shotMap`). */
export const shotEntrySchema = z.looseObject({
  scene: z.number().int().nonnegative(),
  shot: z.number().int().nonnegative(),
  tag: z.string().optional(),
  sceneHeading: z.string().optional(),
  sceneNumber: z.string().optional(),
  intExt: z.enum(INT_EXT).optional(),
  timeOfDay: z.string().optional(),
  setting: z.array(z.string()),
  locations: z.array(z.string()),
  description: z.string().optional(),
  pose: z.string().optional(),
  light: z.string().optional(),
  durationText: z.string().optional(),
  durationSeconds: z.number().optional(),
  lines: z.looseObject({ start: line, end: line }),
  spoken: z.array(spokenEntrySchema),
  action: z.array(z.looseObject({ text: z.string(), line })),
  onScreen: z.array(z.looseObject({ kind: z.enum(['super', 'titleCard', 'chyron', 'centered']), tag: z.string().optional(), text: z.string(), line })),
  looks: z.array(z.looseObject({ character: z.string(), characterEntity: z.string(), look: z.string(), line })).optional(),
  activeLooks: z.array(z.looseObject({ characterEntity: z.string(), look: z.string() })).optional(),
  versions: z.array(z.looseObject({ character: z.string(), characterEntity: z.string(), version: z.number().int().positive(), line })).optional(),
  activeVersions: z.array(z.looseObject({ characterEntity: z.string(), version: z.number().int().positive() })).optional(),
  transition: z.string().optional(),
  entities: z.array(z.string()),
  cues: z.array(line),
  page: z.number().optional(),
  pageLabel: z.string().optional(),
  panel: z.number().optional(),
  motion: z.string().optional(),
  pageTurn: z.literal(true).optional(),
});
export type ShotEntryOnDisk = z.infer<typeof shotEntrySchema>;

/** `<script>.shots.json`. */
export const shotSidecarSchema = z.looseObject({
  schema_version: z.literal(SIDECAR_VERSION),
  /** The generating script's file name. */
  script: z.string(),
  generated_by: z.string(),
  shots: z.array(shotEntrySchema),
});
export type ShotSidecarOnDisk = z.infer<typeof shotSidecarSchema>;

/** One cue in `.cues.json` (`CueEntry` in `cues/parseCues`). */
export const cueEntrySchema = z.looseObject({
  type: z.enum(CUE_TYPES),
  tag: z.string().optional(),
  role: z.enum(MUSIC_ROLES).optional(),
  timing: z.enum(MUSIC_TIMINGS).optional(),
  description: z.string(),
  line,
});
export type CueEntryOnDisk = z.infer<typeof cueEntrySchema>;

/** `<script>.cues.json`. */
export const cueSidecarSchema = z.looseObject({
  schema_version: z.literal(SIDECAR_VERSION),
  script: z.string(),
  generated_by: z.string(),
  cues: z.array(cueEntrySchema),
});
export type CueSidecarOnDisk = z.infer<typeof cueSidecarSchema>;

/** Outcome of reading a sidecar. `found: false` means the file doesn't exist (the script has no shots or cues). */
export type ReadSidecarResult<T> =
  | { ok: true; found: boolean; value?: T }
  | { ok: false; reason: 'malformed-json' | 'invalid-schema' | 'newer-version'; message: string };

/**
 * Parse a `.shots.json` file's text.
 *
 * @param text - The file's contents.
 * @returns The sidecar, or a described failure. Never throws.
 */
export function parseShotSidecar(text: string): ReadSidecarResult<ShotSidecarOnDisk> {
  return parseSidecar(text, shotSidecarSchema);
}

/**
 * Parse a `.cues.json` file's text.
 *
 * @param text - The file's contents.
 * @returns The sidecar, or a described failure. Never throws.
 */
export function parseCueSidecar(text: string): ReadSidecarResult<CueSidecarOnDisk> {
  return parseSidecar(text, cueSidecarSchema);
}

/**
 * Read a `.shots.json` file. A missing file is `{ ok: true, found: false }`.
 *
 * @param filePath - Absolute path to the sidecar.
 * @returns The sidecar, or a described failure. Never throws for a bad file.
 */
export async function readShotSidecar(filePath: string): Promise<ReadSidecarResult<ShotSidecarOnDisk>> {
  return readSidecar(filePath, shotSidecarSchema);
}

/**
 * Read a `.cues.json` file. A missing file is `{ ok: true, found: false }`.
 *
 * @param filePath - Absolute path to the sidecar.
 * @returns The sidecar, or a described failure. Never throws for a bad file.
 */
export async function readCueSidecar(filePath: string): Promise<ReadSidecarResult<CueSidecarOnDisk>> {
  return readSidecar(filePath, cueSidecarSchema);
}

async function readSidecar<T>(filePath: string, schema: z.ZodType<T>): Promise<ReadSidecarResult<T>> {
  let text: string;
  try {
    text = await fsp.readFile(filePath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { ok: true, found: false };
    return { ok: false, reason: 'malformed-json', message: err instanceof Error ? err.message : String(err) };
  }
  return parseSidecar(text, schema);
}

function parseSidecar<T>(text: string, schema: z.ZodType<T>): ReadSidecarResult<T> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    return { ok: false, reason: 'malformed-json', message: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
  const version = z.object({ schema_version: z.number() }).safeParse(json);
  if (version.success && version.data.schema_version > SIDECAR_VERSION) {
    return {
      ok: false,
      reason: 'newer-version',
      message: `schema version ${version.data.schema_version} is newer than the supported ${SIDECAR_VERSION}; update to read it.`,
    };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    return { ok: false, reason: 'invalid-schema', message: parsed.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`).join('; ') };
  }
  return { ok: true, found: true, value: parsed.data };
}
