import type { Item, Klass, Sighting, SourceId, State } from './model.ts';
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
  computer: 'cs',
  psychology: 'psych',
  statistics: 'stats',
  government: 'gov',
  economics: 'econ',
  environmental: 'env',
  language: 'lang',
  ii: '2',
  iii: '3',
  iv: '4',
};
const FILLER = new Set([
  'the',
  'a',
  'an',
  'of',
  'and',
  'for',
  'to',
  'in',
  'on',
  'your',
  'science',
  'class',
]);
/** Words that make two halves of one job: "Lab 3 prelab" and "Lab 3 report" are different work. */
const TELLING =
  /^(prelab|pre|report|draft|final|quiz|test|exam|practice|review|corrections?|retake|part|peer|outline|notes|project|presentation|makeup)$/;

export function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/u\.s\.?/g, 'us')
    .replace(/[^\p{L}\p{N}.]+/gu, ' ')
    .split(' ')
    .map((w) => w.replace(/^\.+|\.+$/g, ''))
    .map((w) => SHORT[w] ?? w)
    .filter((w) => w && !FILLER.has(w));
}

export const normal = (text: string) => words(text).join(' ');
const numbersIn = (w: string[]) => w.filter((x) => /\d/.test(x));

export interface Likeness {
  score: number;
  verdict: 'same' | 'ask' | 'different';
}

/** How sure we are that two systems are talking about the same work. */
export function alike(
  a: Pick<Sighting, 'title' | 'due'>,
  b: Pick<Sighting, 'title' | 'due'>,
): Likeness {
  const wa = [...new Set(words(a.title))];
  const wb = [...new Set(words(b.title))];
  const shared = wa.filter((w) => wb.includes(w));
  const all = new Set([...wa, ...wb]);
  const [short, long] = [a.title.trim().toLowerCase(), b.title.trim().toLowerCase()].toSorted(
    (x, y) => x.length - y.length,
  ) as [string, string];
  // Infinite Campus cuts copied titles at 50 characters.
  const cut = short.length >= 45 && long.startsWith(short.replace(/(\.\.\.|…)$/, ''));
  const overlap = cut ? 1 : all.size ? shared.length / all.size : 0;
  const near =
    a.due && b.due ? Math.max(0, 1 - Math.abs(daysBetween(a.due.date, b.due.date)) / 3) : 0;
  const na = numbersIn(wa);
  const nb = numbersIn(wb);
  const equal = na.length > 0 && na.length === nb.length && na.every((n) => nb.includes(n));
  const clash = !cut && na.some((n) => !nb.includes(n)) && nb.some((n) => !na.includes(n));
  const score = 0.5 * overlap + 0.3 * near + (equal ? 0.2 : 0);
  if (clash) return { score, verdict: 'different' };
  const telling = [...all].some((w) => TELLING.test(w) && wa.includes(w) !== wb.includes(w));
  const exact = overlap === 1 && near === 1;
  if (exact || (score >= 0.6 && overlap >= 0.5))
    return { score, verdict: telling && !cut ? 'ask' : 'same' };
  return { score, verdict: score >= 0.4 ? 'ask' : 'different' };
}

const PERIOD =
  /\b(?:period|per|pd|section|sec|block|hour|room|rm)\.?\s*[a-z]?\d*[a-z]?\b|\bp\d\b|\b20\d\d(?:\s*[-–/]\s*\d{2,4})?\b|\([^)]*\)/gi;
const classWords = (n: string) => [...new Set(words(n.replace(PERIOD, ' ')))];

export function classLikeness(a: string, b: string): number {
  const wa = classWords(a);
  const wb = classWords(b);
  if (!wa.length || !wb.length) return 0;
  const num = (w: string[]) => numbersIn(w).toSorted().join();
  if (num(wa) !== num(wb) && num(wa) && num(wb)) return 0;
  // AP Biology and Biology are different classes.
  for (const level of ['ap', 'h', 'ib']) if (wa.includes(level) !== wb.includes(level)) return 0.3;
  const shared = wa.filter((w) => wb.includes(w)).length;
  return shared / new Set([...wa, ...wb]).size;
}

/** The class a name belongs to. Short typed names ("bio") may join the only class that fits. */
export function findClass(classes: Klass[], name: string, source: SourceId): Klass | null {
  const n = classWords(name).join(' ');
  const exact = classes.find((c) =>
    [c.name, ...c.aliases].some((x) => classWords(x).join(' ') === n),
  );
  if (exact) return exact;
  const best = classes
    .map((c) => ({ c, s: Math.max(...[c.name, ...c.aliases].map((x) => classLikeness(x, name))) }))
    .toSorted((a, b) => b.s - a.s)[0];
  if (best && best.s >= 0.6) return best.c;
  if (source === 'hand' || source === 'text' || source === 'friend') {
    const w = classWords(name);
    const fits = classes.filter(
      (c) => w.length > 0 && w.every((x) => classWords(c.name).includes(x)),
    );
    if (fits.length === 1) return fits[0] ?? null;
  }
  return null;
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

/** Pairs in one class that could be the same work. The student decides. */
export function openQuestions(state: State): [Item, Item][] {
  const out: [Item, Item][] = [];
  const items = state.items.filter((i) => !i.letGo);
  for (const [i, a] of items.entries()) {
    for (const b of items.slice(i + 1)) {
      if (a.classId !== b.classId || state.pairs[pairKey(a.id, b.id)]) continue;
      const l = itemsAlike(a, b);
      if (l && l.verdict !== 'different') out.push([a, b]);
    }
  }
  return out;
}
