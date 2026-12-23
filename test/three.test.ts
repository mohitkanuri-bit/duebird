import { describe, expect, it } from 'vitest';
import type { Mark } from '../src/core/model.ts';
import { blocksOf, scout } from '../src/core/three.ts';

const odd = Array.from({ length: 15 }, (_, i) => String(2 * i + 1));
const done = (minutes: number): Mark => ({ state: 'done', minutes });

describe('three first', () => {
  it('picks the middle of each third', () => {
    expect(blocksOf(15).map((b) => odd[b.pick])).toEqual(['5', '15', '25']);
    expect(blocksOf(3).map((b) => b.pick)).toEqual([0, 1, 2]);
    expect(
      blocksOf(4)
        .map((b) => b.to - b.from + 1)
        .reduce((a, b) => a + b),
    ).toBe(4);
    expect(blocksOf(2)).toEqual([]);
  });
  it('asks for them one at a time', () => {
    expect(odd[scout(odd, {}, 3).next ?? -1]).toBe('5');
    expect(odd[scout(odd, { 5: done(2) }, 3).next ?? -1]).toBe('15');
    expect(scout(odd, { 5: done(2), 15: done(4), 25: { state: 'stuck' } }, 3).next).toBeNull();
  });
  it('matches the worked example: 24 minutes can be done now, five wait behind one skill', () => {
    const s = scout(odd, { 5: done(2), 15: done(4), 25: { state: 'stuck' } }, 3);
    expect(s.ready).toEqual({ units: 8, minutes: 24 });
    expect(s.stuck).toEqual([{ at: '25', units: ['21', '23', '25', '27', '29'] }]);
    // The stuck five are not free: they cost the slowest pace seen.
    expect(s.left?.mean).toBe(24 + 5 * 4);
  });
  it('comes unstuck when a later one is solved', () => {
    const s = scout(odd, { 5: done(2), 15: done(4), 25: { state: 'stuck' }, 27: done(6) }, 3);
    expect(s.stuck).toEqual([]);
  });
  it('reaches zero', () => {
    const all = Object.fromEntries(odd.map((u) => [u, done(3)]));
    expect(scout(odd, all, 3).left).toEqual({ mean: 0, spread: 0 });
  });
});
