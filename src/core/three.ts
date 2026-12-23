/**
 * Three First. Try three problems spread over the sheet and two things become known: how long the rest
 * takes, and which part you cannot do yet. People guess their own homework time badly; three tries do not.
 */
import type { UnitKind } from './fineprint.ts';
import type { Mark } from './model.ts';

export interface Block {
  /** Positions in the unit list. */
  from: number;
  to: number;
  /** The one to try. */
  pick: number;
}

/** Spread of a student's pace inside one block. A starting guess, to be tuned on real use. */
const C = 0.4;

export function blocksOf(n: number): Block[] {
  if (n < 3) return [];
  const cut = (k: number) => Math.round((k * n) / 3);
  return [0, 1, 2].map((k) => {
    const from = cut(k);
    const to = cut(k + 1) - 1;
    return { from, to, pick: Math.floor((from + to) / 2) };
  });
}

export interface BlockState extends Block {
  left: number;
  /** Minutes for each unit, once one here has been timed. */
  pace?: number;
  /** Stopped at a unit that would not go, with nothing after it done yet. */
  stuckAt?: number;
}

export interface Scout {
  blocks: BlockState[];
  /** The next of the three to try, or null once all three were tried. */
  next: number | null;
  tried: number;
  /** Minutes left and their spread, once at least one block has a pace. */
  left?: { mean: number; spread: number };
  /** The part that can be done now, and the part behind the sticking point. */
  ready: { units: number; minutes: number };
  stuck: { units: string[]; at: string }[];
}

/**
 * `inOrder` is for reading and slides: nobody reads page 50 before page 40, so the first ones are
 * timed instead of three spread out.
 */
export function scout(
  units: string[],
  marks: Record<string, Mark>,
  fallbackPace: number,
  inOrder = false,
): Scout {
  const firstOpen = units.findIndex((u) => marks[u]?.state !== 'done');
  const plan = inOrder
    ? [{ from: 0, to: units.length - 1, pick: Math.max(0, firstOpen) }]
    : blocksOf(units.length);
  const blocks: BlockState[] = plan.map((b) => {
    const inside = units.slice(b.from, b.to + 1).map((u, i) => ({ i: b.from + i, m: marks[u] }));
    const timed = inside.flatMap(({ m }) => (m?.state === 'done' && m.minutes ? [m.minutes] : []));
    const lastStuck = inside.findLast(({ m }) => m?.state === 'stuck')?.i;
    const doneAfter = inside.some(
      ({ i, m }) => m?.state === 'done' && lastStuck !== undefined && i > lastStuck,
    );
    return {
      ...b,
      left: inside.filter(({ m }) => m?.state !== 'done').length,
      ...(timed.length ? { pace: timed.reduce((x, y) => x + y, 0) / timed.length } : {}),
      ...(lastStuck !== undefined && !doneAfter ? { stuckAt: lastStuck } : {}),
    };
  });
  const paces = blocks.flatMap((b) => (b.pace ? [b.pace] : []));
  const slowest = Math.max(fallbackPace, ...paces);
  const middle = paces.length ? paces.reduce((x, y) => x + y, 0) / paces.length : fallbackPace;
  let mean = 0;
  let variance = 0;
  const ready = { units: 0, minutes: 0 };
  for (const b of blocks) {
    // A stuck block still costs time, at the slowest pace seen: never zero.
    const t = b.pace ?? (b.stuckAt === undefined ? middle : slowest);
    mean += b.left * t;
    variance += t * t * (b.left + b.left * b.left);
    if (b.stuckAt === undefined) {
      ready.units += b.left;
      ready.minutes += b.left * t;
    }
  }
  const tried = blocks.filter((b) => b.pace !== undefined || b.stuckAt !== undefined).length;
  const next = blocks.find((b) => b.pace === undefined && b.stuckAt === undefined && b.left > 0);
  return {
    blocks,
    next: next?.pick ?? null,
    tried,
    ...(paces.length ? { left: { mean, spread: C * Math.sqrt(variance) } } : {}),
    ready,
    stuck: blocks.flatMap((b) =>
      b.stuckAt === undefined
        ? []
        : [
            {
              at: units[b.stuckAt] ?? '',
              units: units.slice(b.from, b.to + 1).filter((u) => marks[u]?.state !== 'done'),
            },
          ],
    ),
  };
}

export const readsInOrder = (kind: UnitKind | undefined) =>
  kind === 'page' || kind === 'chapter' || kind === 'slide' || kind === 'step';
