import type { Kind, UnitKind } from './fineprint.ts';
import type { State, View } from './model.ts';
import { readsInOrder, scout } from './three.ts';

/** Minutes for each unit before anything is known about the student. Guesses, replaced by real times. */
const PER_UNIT: Record<UnitKind, number> = {
  problem: 3,
  question: 2,
  page: 2.5,
  chapter: 25,
  term: 1,
  slide: 8,
  step: 10,
};
/** Work with nothing to count still takes time. Never zero. */
const PER_KIND: Record<Kind, number> = {
  quiz: 25,
  write: 60,
  project: 60,
  read: 25,
  problems: 30,
  watch: 20,
  other: 25,
};
const PER_WORD = 0.08;
const PER_WRITTEN_PAGE = 30;
/** Weight of the starting guess: worth two real measurements. */
const PRIOR = 2;
/** Covers about four in five jobs. */
const COVER = 0.84;
export const HAND_IN = 5;
const LEAST = 10;

export interface Estimate {
  /** Minutes for the whole job and for what is left, with room for error. */
  total: number;
  left: number;
  /** Middle and spread of what is left. */
  mean: number;
  spread: number;
  /** 0 to 1. */
  done: number;
  how: 'measured' | 'your-pace' | 'guess' | 'teacher' | 'yours' | 'hand-in';
}

export const paceKey = (classId: string, kind: UnitKind) => `${classId}:${kind}`;

export function unitPace(
  state: State,
  classId: string,
  kind: UnitKind,
): { minutes: number; known: boolean } {
  const seen = state.pace[paceKey(classId, kind)] ?? { n: 0, sum: 0 };
  return { minutes: (PRIOR * PER_UNIT[kind] + seen.sum) / (PRIOR + seen.n), known: seen.n > 0 };
}

export function progress(view: View): number {
  if (!view.units.length) return Math.min(1, Math.max(0, view.item.fraction ?? 0));
  const done = view.units.filter((u) => view.item.marks[u]?.state === 'done').length;
  return done / view.units.length;
}

export function estimate(view: View, state: State): Estimate {
  let done = progress(view);
  const p = view.print;
  const writing = p.words ? p.words * PER_WORD : (p.writtenPages ?? 0) * PER_WRITTEN_PAGE;
  // Ticked pages are the reading. The essay about them is still to be written.
  const extra = view.units.length && !view.item.edits.minutes ? writing : 0;
  if (done >= 1 && !extra) {
    return { total: LEAST, left: HAND_IN, mean: HAND_IN, spread: 0, done, how: 'hand-in' };
  }
  let mean: number;
  let spread: number;
  let how: Estimate['how'];
  const kind = view.units.length ? (view.print.unitKind ?? 'step') : undefined;
  if (view.item.edits.minutes) {
    mean = view.item.edits.minutes * (1 - done);
    spread = 0.2 * mean;
    how = 'yours';
  } else if (kind) {
    const pace = unitPace(state, view.classId, kind);
    const s = scout(view.units, view.item.marks, pace.minutes, readsInOrder(kind));
    if (s.left && done < 1) {
      ({ mean, spread } = s.left);
      how = 'measured';
    } else {
      mean = pace.minutes * view.units.length * (1 - done);
      spread = 0.35 * mean;
      how = pace.known ? 'your-pace' : 'guess';
    }
    // Answers that were timed include their own writing. Numbered steps describe the essay itself.
    if (kind === 'step') mean = Math.max(mean, extra * (1 - done));
    else if (extra && !(how === 'measured' && (kind === 'question' || kind === 'problem'))) {
      const units = pace.minutes * view.units.length;
      mean += extra;
      spread += 0.5 * extra;
      done = (units * done) / (units + extra);
    }
  } else {
    const whole = writing || (p.givenMinutes ?? PER_KIND[p.kind]);
    mean = whole * (1 - done);
    spread = (p.givenMinutes && !p.words ? 0.1 : 0.5) * mean;
    how = p.givenMinutes && !p.words ? 'teacher' : 'guess';
  }
  const need = mean + COVER * spread;
  const left = Math.max(LEAST, need);
  // One small problem left of twenty does not make the whole sheet long, so no minimum here.
  const total = Math.max(left, need / Math.max(0.01, 1 - done));
  return { total, left, mean: Math.max(mean, 1), spread, done, how };
}
