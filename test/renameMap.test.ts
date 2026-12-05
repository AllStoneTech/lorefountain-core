/**
 * Tests for `renames/renameMap.ts`: the rename map's format, appending, and
 * following a shot tag through chained renames.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appendRenames, currentShotTag, emptyRenameMap, parseRenameMapText, readRenameMap, RENAME_MAP_FILE, serializeRenameMap, type RenameEntry } from '../src/renames/renameMap';

const AT = '2026-12-05T12:00:00Z';
const shot = (from: string, to: string): RenameEntry => ({ kind: 'shot', from, to, at: AT });

describe('the rename map', () => {
  it('appends renames, dropping one to itself, and round-trips', () => {
    const map = appendRenames(emptyRenameMap(), [shot('a', 'b'), shot('c', 'c'), { kind: 'scene', script: 'scripts/1x01.fountain', from: '1A', to: '2', at: AT }]);
    expect(map.renames).toHaveLength(2);
    expect(parseRenameMapText(serializeRenameMap(map))).toEqual({ ok: true, found: true, value: map });
  });

  it('follows a tag through chained renames, and stops at a loop', () => {
    const map = appendRenames(emptyRenameMap(), [shot('a', 'b'), shot('x', 'y'), shot('b', 'c')]);
    expect(currentShotTag(map, 'a')).toBe('c');
    expect(currentShotTag(map, 'b')).toBe('c');
    expect(currentShotTag(map, 'z')).toBe('z');
    const looped = appendRenames(emptyRenameMap(), [shot('a', 'b'), shot('b', 'a')]);
    expect(currentShotTag(looped, 'a')).toBe('b');
  });

  it('rejects a scene rename without its script, and reports a newer version', () => {
    expect(parseRenameMapText(JSON.stringify({ schema_version: 1, renames: [{ kind: 'scene', from: '1', to: '2', at: AT }] }))).toMatchObject({ ok: false, reason: 'invalid-schema' });
    expect(parseRenameMapText(JSON.stringify({ schema_version: 3 }))).toMatchObject({ ok: false, reason: 'newer-version' });
  });

  describe('on disk', () => {
    let root: string;
    beforeEach(() => {
      root = mkdtempSync(join(tmpdir(), 'lf-renames-'));
    });
    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('reads a missing map as empty, and a present one', async () => {
      expect(await readRenameMap(root)).toMatchObject({ ok: true, found: false, value: { renames: [] } });
      writeFileSync(join(root, RENAME_MAP_FILE), serializeRenameMap(appendRenames(emptyRenameMap(), [shot('a', 'b')])));
      expect(await readRenameMap(root)).toMatchObject({ ok: true, found: true, value: { renames: [{ from: 'a', to: 'b' }] } });
    });
  });
});
