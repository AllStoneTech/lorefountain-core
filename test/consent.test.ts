/**
 * Tests for `producer/consent.ts`: the consent file's format, its tolerant
 * reader, and checking a character's consent on a day.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { consentFor, emptyConsent, parseConsentText, readConsent, type ConsentFile } from '../src/producer/consent';

const FILE: ConsentFile = {
  schema_version: 1,
  characters: {
    'ada-okafor': {
      likeness: { givenBy: 'Ada Okafor', use: 'This series, all episodes, including promotion', givenAt: '2026-11-01', evidence: 'consent/ada-likeness.pdf' },
      voice: { givenBy: 'Ada Okafor', use: 'Season 1 only', givenAt: '2026-11-01', expires: '2026-12-31' },
    },
  },
};

describe('consent records', () => {
  it('reads a valid file, and finds consent given, expired or missing', () => {
    const read = parseConsentText(JSON.stringify(FILE));
    expect(read).toMatchObject({ ok: true, found: true });
    if (!read.ok) return;
    expect(consentFor(read.value, 'ada-okafor', 'likeness', '2027-06-01')).toMatchObject({ status: 'given' });
    expect(consentFor(read.value, 'ada-okafor', 'voice', '2026-12-31')).toMatchObject({ status: 'given' });
    expect(consentFor(read.value, 'ada-okafor', 'voice', '2027-01-01')).toMatchObject({ status: 'expired' });
    expect(consentFor(read.value, 'mara', 'voice', '2026-12-05')).toEqual({ status: 'missing' });
  });

  it('rejects a record without who, what or when, and an unknown kind', () => {
    const missing = parseConsentText(JSON.stringify({ schema_version: 1, characters: { a: { voice: { givenBy: 'A', use: 'x' } } } }));
    expect(missing).toMatchObject({ ok: false, reason: 'invalid-schema' });
    const kind = parseConsentText(JSON.stringify({ schema_version: 1, characters: { a: { face: FILE.characters['ada-okafor'].likeness } } }));
    expect(kind).toMatchObject({ ok: false, reason: 'invalid-schema' });
    expect(parseConsentText(JSON.stringify({ schema_version: 1, characters: { a: { voice: { ...FILE.characters['ada-okafor'].voice, givenAt: 'last week' } } } }))).toMatchObject({ ok: false });
  });

  it('reports a newer version without parsing it', () => {
    expect(parseConsentText(JSON.stringify({ schema_version: 2, people: [] }))).toMatchObject({ ok: false, reason: 'newer-version' });
  });

  describe('on disk', () => {
    let root: string;
    beforeEach(() => {
      root = mkdtempSync(join(tmpdir(), 'lf-consent-'));
    });
    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('reads a missing file as empty, and a present one', async () => {
      expect(await readConsent(root)).toEqual({ ok: true, found: false, value: emptyConsent() });
      mkdirSync(join(root, 'producer'));
      writeFileSync(join(root, 'producer', 'consent.lfp.json'), JSON.stringify(FILE));
      expect(await readConsent(root)).toMatchObject({ ok: true, found: true, value: FILE });
    });
  });
});
