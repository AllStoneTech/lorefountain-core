/**
 * Tests for `shots/sceneNumbers.ts` and the scene number on headings and
 * shots: lock keeps written numbers and letters new scenes, unlock removes
 * them, renumber reports what changed.
 */

import { describe, expect, it } from 'vitest';
import { planLockSceneNumbers, planRenumberScenes, planUnlockSceneNumbers, readSceneNumbers } from '../src/shots/sceneNumbers';
import { buildShotMap } from '../src/shots/shotMap';

const script = (...headings: string[]): string => headings.map((heading) => `${heading}\n\nMara waits.\n`).join('\n');
const numbers = (plan: { scenes: Array<{ number?: string }> }): Array<string | undefined> => plan.scenes.map((scene) => scene.number);

describe('scene numbers', () => {
  it('reads a written number, and carries it on the shot map', () => {
    const text = script('INT. A - DAY #4A#', 'EXT. B - NIGHT');
    expect(readSceneNumbers(text)).toEqual([{ line: 0, heading: 'INT. A - DAY', number: '4A' }, { line: 4, heading: 'EXT. B - NIGHT' }]);
    const shots = buildShotMap(text, []).shots;
    expect(shots.map((shot) => [shot.sceneHeading, shot.sceneNumber])).toEqual([['INT. A - DAY', '4A'], ['EXT. B - NIGHT', undefined]]);
  });

  it('numbers 1, 2, 3 when nothing is numbered, keeping the heading as written', () => {
    const plan = planLockSceneNumbers(script('INT. A - DAY', '.FLASHBACK', 'EXT. B - NIGHT  '));
    expect(plan.edits.map((edit) => edit.text)).toEqual(['INT. A - DAY #1#', '.FLASHBACK #2#', 'EXT. B - NIGHT #3#']);
  });

  it('keeps written numbers and letters the scenes added since', () => {
    const plan = planLockSceneNumbers(script('INT. NEW - DAY', 'INT. NEWER - DAY', 'INT. A - DAY #1#', 'INT. B - DAY #2#', 'INT. ADDED - DAY', 'INT. ADDED TOO - DAY', 'INT. C - DAY #3#'));
    expect(numbers(plan)).toEqual(['A1', 'B1', '1', '2', '2A', '2B', '3']);
    expect(plan.edits).toHaveLength(4);
  });

  it('continues letters after a lettered number, skipping ones in use', () => {
    expect(numbers(planLockSceneNumbers(script('INT. A #4A#', 'INT. NEW', 'INT. C #4C#', 'INT. NEW')))).toEqual(['4A', '4B', '4C', '4D']);
    expect(numbers(planLockSceneNumbers(script('INT. A #4#', 'INT. NEW', 'INT. B #4A#')))).toEqual(['4', '4B', '4A']);
  });

  it('plans nothing when every scene is numbered', () => {
    expect(planLockSceneNumbers(script('INT. A #1#', 'INT. B #2#')).edits).toEqual([]);
  });

  it('unlocks by removing only the numbers', () => {
    const plan = planUnlockSceneNumbers(script('INT. A - DAY #1#', 'INT. B - DAY', 'INT. C - DAY #2A#'));
    expect(plan.edits).toEqual([{ line: 0, text: 'INT. A - DAY' }, { line: 8, text: 'INT. C - DAY' }]);
  });

  it('renumbers in order and maps every number that changed', () => {
    const plan = planRenumberScenes(script('INT. A #1#', 'INT. NEW #1A#', 'INT. B #2#', 'INT. UNNUMBERED'));
    expect(numbers(plan)).toEqual(['1', '2', '3', '4']);
    expect(plan.renamed).toEqual([{ from: '1A', to: '2' }, { from: '2', to: '3' }]);
    expect(plan.edits.map((edit) => edit.text)).toEqual(['INT. NEW #2#', 'INT. B #3#', 'INT. UNNUMBERED #4#']);
  });
});
