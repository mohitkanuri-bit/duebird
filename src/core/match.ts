import {
  FEEDS,
  type Item,
  isSettled,
  type Klass,
  type Sighting,
  type SourceId,
  type State,
} from './model.ts';
import { remember } from './remember.ts';
import { daysBetween } from './time.ts';

const SHORT: Record<string, string> = {
  homework: 'hw',
  chapter: 'ch',
  chapters: 'ch',
  chap: 'ch',
  worksheet: 'ws',
  problems: 'prob',
  problem: 'prob',
  questions: 'q',
  question: 'q',
  assignment: 'hw',
  reading: 'read',
  pages: 'p',
  page: 'p',
  pp: 'p',
  pg: 'p',
  biology: 'bio',
  chemistry: 'chem',
  physics: 'phys',
  calculus: 'calc',
  literature: 'lit',
  english: 'eng',
  history: 'hist',
  algebra: 'alg',
  geometry: 'geo',
  mathematics: 'math',
  maths: 'math',
  honors: 'h',
  honours: 'h',
  composition: 'comp',
  psychology: 'psych',
  sci: 'science',
  statistics: 'stats',
  government: 'gov',
  economics: 'econ',
  environmental: 'env',
  language: 'lang',
  ii: '2',
  iii: '3',
  iv: '4',
};
const FILLER = new Set(['the', 'an', 'of', 'and', 'for', 'to', 'in', 'on', 'your']);

const tokens = remember((text): readonly string[] => {
  const raw = text
    .toLowerCase()
    .replace(/u\.s\.?/g, 'us')
    .replace(/\bcomp(?:uter|\.)? sci(?:ence)?\b/g, 'cs')
    .replace(/[^\p{L}\p{N}.]+/gu, ' ')
    .split(' ')
    .map((w) => w.replace(/^\.+|\.+$/g, ''))
    .filter(Boolean);
  // "Part A" and "Part B" are as different as 1 and 2, so the letter is marked like a number.
  return raw.map((w, i) =>
    /^[a-z]$/.test(w) &&
    /^(?:part|section|worksheet|ws|lab|version|day|set|form|unit|group)$/.test(raw[i - 1] ?? '')
      ? `~${w}`
      : w,
  );
});

export const words = remember((text): readonly string[] =>
  tokens(text)
    .map((w) => SHORT[w] ?? w)
    .filter((w) => !FILLER.has(w)),
);

/** For "is this the very same post": here Homework 3 and Assignment 3 are two different things. */
export const normal = remember((text) =>
  tokens(text)
    .map((w) => (w === 'assignment' ? w : (SHORT[w] ?? w)))
    .join(' '),
);
const numbersIn = (w: readonly string[]) => w.filter((x) => /\d|~/.test(x));

type Named = Pick<Sighting, 'title' | 'due'>;

/** Infinite Campus cuts titles copied from Classroom at 50 characters. */
function isCut(a: string, b: string): 'sure' | 'maybe' | false {
  const [short, long] = [a.trim().toLowerCase(), b.trim().toLowerCase()].toSorted(
    (x, y) => x.length - y.length,
  ) as [string, string];
  const head = short.replace(/(\.\.\.|…)$/, '');
  if (short.length < 45 || !long.startsWith(head)) return false;
  // What was cut away may be the "part 2" that tells two posts apart.
  return /\d|\bpart\b|\b[a-z]\b/.test(long.slice(head.length)) ? 'maybe' : 'sure';
}

/** Certain enough to let one system's "finished" speak for the other: same title, same date. */
export const sure = (a: Named, b: Named) =>
  Boolean(a.due && b.due && a.due.date === b.due.date) &&
  (normal(a.title) === normal(b.title) || isCut(a.title, b.title) === 'sure');

export interface Likeness {
  score: number;
  verdict: 'same' | 'ask' | 'different';
}

/** How sure we are that two systems are talking about the same work. Any extra word means asking. */
export function alike(a: Named, b: Named): Likeness {
  const wa = [...new Set(words(a.title))];
  const wb = [...new Set(words(b.title))];
  const shared = wa.filter((w) => wb.includes(w));
  const all = new Set([...wa, ...wb]);
  const cutoff = isCut(a.title, b.title);
  const cut = cutoff === 'sure';
  const overlap = cut ? 1 : all.size ? shared.length / all.size : 0;
  const apart = a.due && b.due ? Math.abs(daysBetween(a.due.date, b.due.date)) : undefined;
  const near = apart === undefined ? 0 : Math.max(0, 1 - apart / 3);
  const na = numbersIn(wa);
  const nb = numbersIn(wb);
  const equal = na.length > 0 && na.length === nb.length && na.every((n) => nb.includes(n));
  const score = 0.5 * overlap + 0.3 * near + (equal ? 0.2 : 0);
  if (!cut && na.some((n) => !nb.includes(n)) && nb.some((n) => !na.includes(n)))
    return { score, verdict: 'different' };
  // "Reading log" on two dates is two logs. "Read Ch. 1-5" a day apart is one reading.
  const sameDay = apart === 0;
  const closeBy = equal && !cut && (apart === undefined || apart <= 2);
  if (overlap === 1 && (sameDay || closeBy)) return { score, verdict: 'same' };
  return { score, verdict: score >= 0.4 || cutoff ? 'ask' : 'different' };
}

const PERIOD =
  /\b(?:period|per|pd|section|sec|block|hour|room|rm)\.?\s*[a-z]?\d*[a-z]?\b|\bp\d\b|\b20\d\d(?:\s*[-–/]\s*\d{2,4})?\b|\([^a-z)]*\)/gi;
/** Words one system adds to a class name without meaning another class. */
const HARMLESS = new Set(['comp', 'course', 'class']);
const PERSON = /^(?:mr|mrs|ms|miss|mx|dr|prof)$/;

function classWords(name: string): string[] {
  const w = [...new Set(words(name.replace(PERIOD, ' ')))];
  // "Mr. Lee Period 2" and "Period 3" say nothing but the period, so there it counts.
  if (!w.length || (PERSON.test(w[0] ?? '') && w.length <= 2)) return [...new Set(words(name))];
  const core = w.filter((x) => !HARMLESS.has(x));
  return core.length ? core : w;
}
const within = (a: string[], b: string[]) => a.length > 0 && a.every((x) => b.includes(x));

/** 1 only when both names say the same. */
export function classLikeness(a: string, b: string): number {
  const wa = classWords(a);
  const wb = classWords(b);
  if (!wa.length || !wb.length) return 0;
  const num = (w: string[]) => numbersIn(w).toSorted().join();
  if (num(wa) !== num(wb) && num(wa) && num(wb)) return 0;
  // AP Biology and Biology are different classes.
  for (const level of ['ap', 'h', 'ib']) if (wa.includes(level) !== wb.includes(level)) return 0.3;
  return wa.filter((w) => wb.includes(w)).length / new Set([...wa, ...wb]).size;
}

const namesOf = (c: Klass) => [c.name, ...c.aliases];

/** The class a name belongs to. Short typed names ("bio") may join the only class that fits. */
export function findClass(classes: Klass[], name: string, source: SourceId): Klass | null {
  const live = classes.filter((c) => !c.retired);
  const raw = name.trim().toLowerCase();
  const literal = (c: Klass) => namesOf(c).some((x) => x.trim().toLowerCase() === raw);
  const exact =
    live.find(literal) ?? live.find((c) => namesOf(c).some((x) => classLikeness(x, name) === 1));
  if (exact) return exact;
  if (source === 'hand' || source === 'text') {
    const w = classWords(name);
    const fits = live.filter((c) => within(w, classWords(c.name)));
    if (fits.length === 1) return fits[0] ?? null;
  }
  // A class the student dropped only comes back under its own full name.
  return classes.find((c) => c.retired && literal(c)) ?? null;
}

export const pairKey = (a: string, b: string) => [a, b].toSorted().join('|');

/** The likeness of two items: their closest pair of titles. Null when one system already lists both. */
export function itemsAlike(a: Item, b: Item): Likeness | null {
  const teacher = (i: Item) =>
    i.sightings.filter((s) => s.source !== 'hand' && s.source !== 'text');
  if (teacher(a).some((x) => teacher(b).some((y) => x.source === y.source))) return null;
  let best: Likeness | null = null;
  for (const x of a.sightings) {
    for (const y of b.sightings) {
      const l = alike(x, y);
      if (!best || l.score > best.score) best = l;
    }
  }
  return best;
}

/**
 * Finished work and open work on other days: "math hw" today is not yesterday's "math hw". Worth a
 * question only when two school systems are involved and the title is not one that keeps coming back.
 */
function isNextOne(a: Item, b: Item, sameTitle: (i: Item) => number): boolean {
  const days = (i: Item) => i.sightings.flatMap((s) => (s.due ? [s.due.date] : []));
  const [da, db] = [days(a), days(b)];
  if (!da.length || !db.length || da.some((d) => db.includes(d))) return false;
  const fed = (i: Item) => i.sightings.some((s) => FEEDS.includes(s.source));
  if (!fed(a) || !fed(b)) return true;
  return sameTitle(a) > 2;
}

/** Pairs in one class that could be the same work. The student decides. */
export function openQuestions(state: State): [Item, Item][] {
  const byClass = new Map<string, Item[]>();
  for (const i of state.items) {
    if (i.letGo) continue;
    const same = byClass.get(i.classId);
    if (same) same.push(i);
    else byClass.set(i.classId, [i]);
  }
  const place = new Map(state.items.map((i, n) => [i, n]));
  const at = (i: Item) => place.get(i) ?? 0;
  const out: [Item, Item][] = [];
  for (const items of byClass.values()) {
    const titles = new Map<string, number>();
    for (const i of items)
      for (const t of new Set(i.sightings.map((s) => normal(s.title))))
        titles.set(t, (titles.get(t) ?? 0) + 1);
    const sameTitle = (i: Item) => titles.get(normal(i.sightings[0]?.title ?? '')) ?? 0;
    // Two finished pieces of work raise no question, and by spring nearly all of them are finished.
    const settled = new Set(items.filter(isSettled));
    for (const one of items) {
      if (settled.has(one)) continue;
      for (const other of items) {
        if (one === other || (!settled.has(other) && at(other) < at(one))) continue;
        const [a, b] = at(one) < at(other) ? [one, other] : [other, one];
        if (state.pairs[pairKey(a.id, b.id)]) continue;
        if (settled.has(other) && isNextOne(a, b, sameTitle)) continue;
        const l = itemsAlike(a, b);
        if (l && l.verdict !== 'different') out.push([a, b]);
      }
    }
  }
  return out.sort((x, y) => at(x[0]) - at(y[0]) || at(x[1]) - at(y[1]));
}

/** Classes from different systems whose names differ by a word: "Calculus BC" and "AP Calculus BC". */
export function classQuestions(state: State): [Klass, Klass][] {
  const live = state.classes.filter((c) => !c.retired);
  const feeds = new Map<string, Set<SourceId>>();
  for (const i of state.items) {
    const set = feeds.get(i.classId) ?? new Set();
    for (const s of i.sightings) if (FEEDS.includes(s.source)) set.add(s.source);
    feeds.set(i.classId, set);
  }
  const out: [Klass, Klass][] = [];
  for (const [i, a] of live.entries()) {
    for (const b of live.slice(i + 1)) {
      const [fa, fb] = [feeds.get(a.id), feeds.get(b.id)];
      if (!fa?.size || !fb?.size || [...fa].some((x) => fb.has(x))) continue;
      if (state.pairs[pairKey(a.id, b.id)]) continue;
      const [wa, wb] = [classWords(a.name), classWords(b.name)];
      if (within(wa, wb) || within(wb, wa)) out.push([a, b]);
    }
  }
  return out;
}
