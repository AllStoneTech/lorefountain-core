/**
 * Tests for `sidecars/formats.ts`: every sidecar Core builds parses against
 * its published schema, and the readers report missing, malformed, invalid
 * and newer files without throwing.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildShotMapFromPages } from '../src/comics/panelShots';
import { extractCues } from '../src/cues/parseCues';
import { buildShotMap } from '../src/shots/shotMap';
import { parseCueSidecar, parseShotSidecar, readCueSidecar, readShotSidecar, SIDECAR_VERSION } from '../src/sidecars/formats';

const SCRIPT = [
  'INT. LIGHTHOUSE - NIGHT',
  '',
  'AMB: Wind against the glass.',
  '',
  'SHOT: [lamp-wide] WIDE, the lamp room',
  'POSE: Mara at the rail',
  'LIGHT: Lamp only',
  'DURATION: 4s',
  '',
  'LOOK: MARA storm coat',
  '',
  'Mara climbs.',
  '',
  'SUPER: [place] Night one',
  '',
  'MARA (V.O.)',
  '(quietly)',
  'Light it.',
  '(beat)',
  'Now.',
  '',
  'PAUSE: 2s',
  '',
  '~Sing me home',
  '',
  'MUSIC: STING IN - a low horn.',
  '',
  '> DISSOLVE TO:',
].join('\n');

const ENTITIES = [{ id: 'mara', type: 'character', names: ['Mara', 'MARA'] }];

const sidecar = (shots: unknown): string => JSON.stringify({ schema_version: SIDECAR_VERSION, script: '1x01.fountain', generated_by: 'LoreFountain', shots });

describe('sidecar formats', () => {
  it('accepts every shot Core builds, round-tripped through JSON', () => {
    const { shots } = buildShotMap(SCRIPT, ENTITIES);
    const result = parseShotSidecar(sidecar(shots));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value?.shots).toEqual(JSON.parse(JSON.stringify(shots)));
  });

  it('accepts shots derived from comic panels', () => {
    const comic = 'PAGE: 1\n\nPANEL: [p1] The lamp.\nMOVE: slow zoom in\n\nCAPTION: Night one.\n\nMARA\nLight it.\n';
    const { shots } = buildShotMapFromPages(comic, ENTITIES, { tagPrefix: '1x01' });
    expect(shots.length).toBeGreaterThan(0);
    expect(parseShotSidecar(sidecar(shots)).ok).toBe(true);
  });

  it('accepts every cue Core extracts', () => {
    const cues = extractCues(SCRIPT);
    const result = parseCueSidecar(JSON.stringify({ schema_version: 1, script: 'a.fountain', generated_by: 'x', cues }));
    expect(result).toMatchObject({ ok: true, found: true, value: { cues: JSON.parse(JSON.stringify(cues)) } });
  });

  it('keeps a field added later within the same version', () => {
    const { shots } = buildShotMap(SCRIPT, ENTITIES);
    const result = parseShotSidecar(sidecar([{ ...shots[1], someLaterField: 3 }]));
    expect(result.ok && result.value?.shots[0]).toMatchObject({ someLaterField: 3 });
  });

  it('reports a newer version, malformed JSON and a wrong shape without throwing', () => {
    expect(parseShotSidecar(JSON.stringify({ schema_version: 2, shots: 'anything' }))).toMatchObject({ ok: false, reason: 'newer-version' });
    expect(parseShotSidecar('{')).toMatchObject({ ok: false, reason: 'malformed-json' });
    const wrong = parseCueSidecar(JSON.stringify({ schema_version: 1, script: 'a', generated_by: 'x', cues: [{ type: 'bell', description: '', line: 0 }] }));
    expect(wrong).toMatchObject({ ok: false, reason: 'invalid-schema' });
    if (!wrong.ok) expect(wrong.message).toContain('cues.0.type');
  });

  describe('reading from disk', () => {
    let dir: string;
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'lf-sidecars-'));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('reads a missing file as not found, and a present one as found', async () => {
      expect(await readShotSidecar(join(dir, 'none.shots.json'))).toEqual({ ok: true, found: false });
      const file = join(dir, 'a.cues.json');
      writeFileSync(file, JSON.stringify({ schema_version: 1, script: 'a.fountain', generated_by: 'x', cues: [] }));
      expect(await readCueSidecar(file)).toMatchObject({ ok: true, found: true });
    });
  });
});
