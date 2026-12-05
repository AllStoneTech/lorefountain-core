/**
 * Structured pronunciation for entities and glossary terms (Producer spec,
 * "What the Producer needs from LoreFountain"). A plain string still works,
 * as a respelling a person reads (`ah-DAH oh-KAH-for`); the structured form
 * adds IPA, which text-to-speech can take as an SSML phoneme and alignment
 * can use as a hint.
 *
 * Exports {@link pronunciationSchema}, {@link Pronunciation},
 * {@link PronunciationParts}, {@link pronunciationParts} and
 * {@link pronunciationLabel}.
 *
 * Gotchas:
 * - The structured form needs at least one of `respelling` and `ipa`.
 * - IPA is stored as written, without slashes or brackets; a pair of
 *   enclosing `/…/` or `[…]` is stripped when read, since people paste it
 *   that way from dictionaries.
 */

import { z } from 'zod';

/** A pronunciation: a respelling string, or `{ respelling, ipa }` with at least one. */
export const pronunciationSchema = z.union([
  z.string().min(1),
  z
    .object({
      /** How to say it, spelled for a person to read, e.g. `ah-DAH oh-KAH-for`. */
      respelling: z.string().min(1).optional(),
      /** The International Phonetic Alphabet form, e.g. `aˈda oˈkafɔ`. */
      ipa: z.string().min(1).optional(),
    })
    .strict()
    .refine((value) => value.respelling !== undefined || value.ipa !== undefined, { message: 'give a respelling, IPA, or both' }),
]);
export type Pronunciation = z.infer<typeof pronunciationSchema>;

/** A pronunciation's parts, whichever form it was written in. */
export interface PronunciationParts {
  respelling?: string;
  ipa?: string;
}

/**
 * Normalize either form to its parts.
 *
 * @param value - A validated pronunciation, or undefined.
 * @returns Its respelling and IPA (IPA without enclosing slashes or brackets), or undefined when there is none.
 */
export function pronunciationParts(value: Pronunciation | undefined): PronunciationParts | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string') return { respelling: value.trim() };
  const ipa = value.ipa?.trim().replace(/^\/(.*)\/$/, '$1').replace(/^\[(.*)\]$/, '$1').trim();
  return {
    ...(value.respelling !== undefined ? { respelling: value.respelling.trim() } : {}),
    ...(ipa ? { ipa } : {}),
  };
}

/**
 * A one-line label for showing a pronunciation to a person.
 *
 * @param value - A validated pronunciation, or undefined.
 * @returns `ah-DAH /aˈda/`, the respelling alone, `/ipa/` alone, or an empty string.
 */
export function pronunciationLabel(value: Pronunciation | undefined): string {
  const parts = pronunciationParts(value);
  if (!parts) return '';
  return [parts.respelling, parts.ipa !== undefined ? `/${parts.ipa}/` : undefined].filter((part) => part !== undefined).join(' ');
}
