/**
 * Tests for `model/pronunciation.ts` and the `pronunciation` field on
 * entities and glossary terms: a plain string or `{ respelling, ipa }`.
 */

import { describe, expect, it } from 'vitest';
import { parseEntityFile } from '../src/model/entity';
import { parseGlossaryFile } from '../src/model/glossary';
import { pronunciationLabel, pronunciationParts, pronunciationSchema } from '../src/model/pronunciation';

describe('pronunciation', () => {
  it('accepts a plain string, a respelling, IPA, or both', () => {
    for (const value of ['EH-shoo', { respelling: 'EH-shoo' }, { ipa: 'ɛʃu' }, { respelling: 'EH-shoo', ipa: 'ɛʃu' }]) {
      expect(pronunciationSchema.safeParse(value).success, JSON.stringify(value)).toBe(true);
    }
  });

  it('rejects an empty object, an empty string and unknown keys', () => {
    for (const value of [{}, '', { respelling: 'x', sounds: 'y' }]) {
      expect(pronunciationSchema.safeParse(value).success, JSON.stringify(value)).toBe(false);
    }
  });

  it('normalizes both forms, stripping slashes or brackets around IPA', () => {
    expect(pronunciationParts('EH-shoo')).toEqual({ respelling: 'EH-shoo' });
    expect(pronunciationParts({ ipa: '/ɛʃu/' })).toEqual({ ipa: 'ɛʃu' });
    expect(pronunciationParts({ respelling: 'EH-shoo', ipa: '[ɛʃu]' })).toEqual({ respelling: 'EH-shoo', ipa: 'ɛʃu' });
    expect(pronunciationParts(undefined)).toBeUndefined();
  });

  it('labels it for a person', () => {
    expect(pronunciationLabel({ respelling: 'EH-shoo', ipa: 'ɛʃu' })).toBe('EH-shoo /ɛʃu/');
    expect(pronunciationLabel({ ipa: 'ɛʃu' })).toBe('/ɛʃu/');
    expect(pronunciationLabel('EH-shoo')).toBe('EH-shoo');
    expect(pronunciationLabel(undefined)).toBe('');
  });

  it('is read on entities and glossary terms in either form', () => {
    const entity = parseEntityFile('---\nname: Esu\ntype: character\npronunciation:\n  respelling: EH-shoo\n  ipa: ɛʃu\n---\n', { id: 'esu', filePath: '/w/esu.md' });
    expect(entity.ok && entity.entity.frontmatter.pronunciation).toEqual({ respelling: 'EH-shoo', ipa: 'ɛʃu' });
    const term = parseGlossaryFile('---\nterm: Odù\npronunciation: oh-DOO\n---\n', { id: 'odu', filePath: '/w/glossary/odu.md' });
    expect(term.ok && term.term.frontmatter.pronunciation).toBe('oh-DOO');
    const bad = parseEntityFile('---\nname: Esu\ntype: character\npronunciation: {}\n---\n', { id: 'esu', filePath: '/w/esu.md' });
    expect(bad.ok).toBe(false);
  });
});
