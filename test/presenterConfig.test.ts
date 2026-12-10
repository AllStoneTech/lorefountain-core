/** Tests for the Presenter Band's settings in `producer.lfp.json`. */

import { describe, expect, it } from 'vitest';
import { producerConfigSchema } from '../src/producer/config';

/** Parse a config with the given sections. */
function parse(sections: Record<string, unknown>): boolean {
  return producerConfigSchema.safeParse({ schema_version: 1, ...sections }).success;
}

describe('presenter settings', () => {
  it('accepts a project block with scene overrides and a shot with mid-shot changes', () => {
    expect(
      parse({
        presenter: {
          enabled: true,
          source: 'clip',
          clips: { '1x01': 'assets/presenter/1x01.mp4', '1x01/3': 'assets/presenter/three.mp4' },
          layout: 'band',
          bandHeight: 0.3,
          headSide: 'left',
          headMove: 'cut',
          slideSeconds: 0.4,
          bandText: 'captions',
          scrollDirection: 'up',
          showOnCards: true,
          idleLoop: 'blink',
          scenes: { '1x01/4': { headSide: 'right', scrollDirection: 'left' } },
        },
        shots: { '1x01-dock': { presenter: { changes: [{ line: 2, word: 'noon', headSide: 'right', headMove: 'slide' }, { seconds: 3, bandText: 'none' }] } } },
        textStyles: { captions: { highlight: 'yellow' } },
      }),
    ).toBe(true);
  });

  it.each([
    ['an unknown direction', { presenter: { scrollDirection: 'sideways' } }],
    ['a band taller than half the frame', { presenter: { bandHeight: 0.8 } }],
    ['a scene key without an episode', { presenter: { scenes: { '3': { enabled: false } } } }],
    ['a source set on a scene', { presenter: { scenes: { '1x01/3': { source: 'clip' } } } }],
    ['a change with no time', { shots: { a: { presenter: { changes: [{ headSide: 'right' }] } } } }],
    ['a change with two times', { shots: { a: { presenter: { changes: [{ line: 1, seconds: 1 }] } } } }],
    ['a word without a line', { shots: { a: { presenter: { changes: [{ seconds: 1, word: 'noon' }] } } } }],
    ['a change that resizes the picture', { shots: { a: { presenter: { changes: [{ line: 1, bandHeight: 0.2 }] } } } }],
  ])('rejects %s', (_name, sections) => {
    expect(parse(sections)).toBe(false);
  });
});
