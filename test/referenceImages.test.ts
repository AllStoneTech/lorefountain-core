/**
 * Tests for several reference images per character version and look
 * (`references` in `characters.json`, `characterReferenceImages`).
 */

import { describe, expect, it } from 'vitest';
import { characterAssetEntrySchema, characterReferenceImages, voiceAssetEntrySchema, type CharacterAssetEntry } from '../src/assets/entityManifest';

const LUCIEN: CharacterAssetEntry = characterAssetEntrySchema.parse({
  versions: [
    { version: 1, file: 'characters/lucien-v1.png', references: [{ file: 'characters/lucien-v1-profile.png', angle: 'profile' }, { file: 'characters/lucien-v1-sheet.png', angle: 'sheet' }] },
    { version: 2, file: 'characters/lucien-v2.png' },
  ],
  looks: [{ label: 'field jacket', file: 'characters/lucien-jacket.png', references: [{ file: 'characters/lucien-jacket-back.png', angle: 'back' }] }],
});

describe('character reference images', () => {
  it('lists a version’s main image first, then its extra angles', () => {
    expect(characterReferenceImages(LUCIEN, 1)).toEqual([
      { file: 'characters/lucien-v1.png' },
      { file: 'characters/lucien-v1-profile.png', angle: 'profile' },
      { file: 'characters/lucien-v1-sheet.png', angle: 'sheet' },
    ]);
    expect(characterReferenceImages(LUCIEN, 2)).toEqual([{ file: 'characters/lucien-v2.png' }]);
  });

  it('puts a look’s images before the version’s, and finds nothing for an unknown version or look', () => {
    expect(characterReferenceImages(LUCIEN, 2, 'field jacket').map((image) => image.file)).toEqual(['characters/lucien-jacket.png', 'characters/lucien-jacket-back.png', 'characters/lucien-v2.png']);
    expect(characterReferenceImages(LUCIEN, 3)).toEqual([]);
    expect(characterReferenceImages(LUCIEN, 1, 'gala suit')).toEqual([]);
  });

  it('accepts any angle label, still rejects stray keys, and gives voices no references', () => {
    expect(characterAssetEntrySchema.safeParse({ versions: [{ version: 1, file: 'a.png', references: [{ file: 'b.png', angle: 'low angle' }] }] }).success).toBe(true);
    expect(characterAssetEntrySchema.safeParse({ versions: [{ version: 1, file: 'a.png', references: [{ file: 'b.png', view: 'front' }] }] }).success).toBe(false);
    expect(voiceAssetEntrySchema.safeParse({ versions: [{ version: 1, file: 'a.wav', references: [] }] }).success).toBe(false);
  });
});
