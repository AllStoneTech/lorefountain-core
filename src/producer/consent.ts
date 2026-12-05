/**
 * Likeness and voice consent records, `producer/consent.lfp.json` (Producer
 * spec, "Rights and provenance"). A character based on a real person, or a
 * cloned voice, needs a record of who gave consent, for what use and when;
 * the Producer blocks generating that likeness or voice without one.
 *
 * Exports {@link CONSENT_FILE}, {@link consentFileSchema},
 * {@link consentRecordSchema}, their types, {@link emptyConsent},
 * {@link readConsent}, {@link parseConsentText} and {@link consentFor}.
 *
 * Gotchas:
 * - Keyed by the character's entity id, then by kind (`likeness`, `voice`).
 * - The Producer writes this file; LoreFountain only reads it, tolerantly.
 * - Dates are calendar dates (`YYYY-MM-DD`): consent is given on a day, and
 *   `expires` is the last day it covers.
 * - Whether a character needs consent at all (based on a real person, or a
 *   cloned voice) is the Producer's decision; this module only records it.
 */

import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { z } from 'zod';
import { parseRecordText, type ReadRecordResult } from './records';

/** The `schema_version` this reader supports. */
export const CONSENT_VERSION = 1;

/** Path of the consent file, relative to the project root. */
export const CONSENT_FILE = path.join('producer', 'consent.lfp.json');

const calendarDate = z.iso.date();

/** One consent: who gave it, for what use, and when. */
export const consentRecordSchema = z
  .object({
    /** The person who gave consent, as they want to be named. */
    givenBy: z.string().min(1),
    /** What it covers, in plain words, e.g. `this series, all episodes, including promotion`. */
    use: z.string().min(1),
    /** The day it was given. */
    givenAt: calendarDate,
    /** The last day it covers, when it isn't open-ended. */
    expires: calendarDate.optional(),
    /** Where the signed document or recording is kept: a path relative to the project or media vault, or a description. */
    evidence: z.string().optional(),
    /** Who entered the record: the Git user name, when known. */
    recordedBy: z.string().optional(),
  })
  .strict();
export type ConsentRecord = z.infer<typeof consentRecordSchema>;

/** `producer/consent.lfp.json`. */
export const consentFileSchema = z
  .object({
    schema_version: z.literal(CONSENT_VERSION),
    /** Keyed by character entity id. */
    characters: z.record(z.string(), z.object({ likeness: consentRecordSchema.optional(), voice: consentRecordSchema.optional() }).strict()),
  })
  .strict();
export type ConsentFile = z.infer<typeof consentFileSchema>;

/** The kinds of consent recorded. */
export type ConsentKind = 'likeness' | 'voice';

/** @returns An empty consent file. */
export function emptyConsent(): ConsentFile {
  return { schema_version: CONSENT_VERSION, characters: {} };
}

/**
 * Parse the consent file's text.
 *
 * @param text - The file's contents.
 * @returns The records, or a described failure. Never throws.
 */
export function parseConsentText(text: string): ReadRecordResult<ConsentFile> {
  return parseRecordText(text, consentFileSchema);
}

/**
 * Read `producer/consent.lfp.json`. A missing file reads as empty.
 *
 * @param projectRoot - Absolute path to the project root.
 * @returns The records, or a described failure. Never throws for a bad file.
 */
export async function readConsent(projectRoot: string): Promise<ReadRecordResult<ConsentFile>> {
  let text: string;
  try {
    text = await fsp.readFile(path.join(projectRoot, CONSENT_FILE), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { ok: true, found: false, value: emptyConsent() };
    return { ok: false, reason: 'malformed-json', message: err instanceof Error ? err.message : String(err) };
  }
  return parseConsentText(text);
}

/**
 * Whether a character has consent of a kind on a given day.
 *
 * @param file - The consent records.
 * @param characterId - The character's entity id.
 * @param kind - `likeness` or `voice`.
 * @param today - The day to check, `YYYY-MM-DD`.
 * @returns `given` with the record, `expired` with the record, or `missing`.
 */
export function consentFor(
  file: ConsentFile,
  characterId: string,
  kind: ConsentKind,
  today: string,
): { status: 'given' | 'expired'; record: ConsentRecord } | { status: 'missing' } {
  const record = file.characters[characterId]?.[kind];
  if (!record) return { status: 'missing' };
  // ISO calendar dates compare correctly as strings.
  if (record.expires !== undefined && record.expires < today) return { status: 'expired', record };
  return { status: 'given', record };
}
