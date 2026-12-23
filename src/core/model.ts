import { type Evidence, type FinePrint, type Flag, finePrint } from './fineprint.ts';
import { type Due, type Wall, wall } from './time.ts';

export type SourceId = 'classroom' | 'campus' | 'calendar' | 'text' | 'friend' | 'hand';
export type Status = 'open' | 'missing' | 'turned-in' | 'graded' | 'excused' | 'unknown';

export const SOURCE_NAME: Record<SourceId, string> = {
  classroom: 'Google Classroom',
  campus: 'Infinite Campus',
  calendar: 'your school calendar',
  text: 'pasted text',
  friend: "a friend's list",
  hand: 'you',
};
/** Sources a teacher fills, which can be checked again. */
export const FEEDS: readonly SourceId[] = ['classroom', 'campus', 'calendar'];

/** One system's view of one piece of work. */
export interface Sighting {
  source: SourceId;
  key?: string;
  title: string;
  className: string;
  due?: Due;
  points?: number;
  status: Status;
  text?: string;
  url?: string;
  seenAt: Wall;
}

export interface Mark {
  state: 'done' | 'stuck';
  minutes?: number;
  note?: string;
}

export interface Item {
  id: string;
  classId: string;
  sightings: Sighting[];
  /** When it joined the list. Big work is paced from here. */
  added: Wall;
  marks: Record<string, Mark>;
  /** Progress for work without units, 0 to 1. */
  fraction?: number;
  finishedAt?: Wall;
  letGo?: boolean;
  /** Past due, and the student said it is not handed in yet. */
  stillOpen?: boolean;
  /** Handed in by hand, so an online page that still says "assigned" means nothing. */
  onPaper?: boolean;
  /** The student said there is no date. */
  noDate?: boolean;
  edits: { title?: string; due?: Due; units?: string[]; minutes?: number };
  notes: string[];
}

export interface Klass {
  id: string;
  name: string;
  aliases: string[];
  retired?: boolean;
}

export interface Check {
  source: SourceId;
  /** "all" or a class id. */
  scope: string;
  /** When the page was loaded if known, otherwise when it was read. */
  at: Wall;
  by: 'page' | 'student';
  /** Sections that were closed when the page was read. */
  gaps: string[];
}

export interface Hours {
  start: string;
  end: string;
}

export interface Settings {
  school: Hours;
  free: { school: Hours; off: Hours };
  hoursConfirmed: boolean;
  schoolDays: number[];
  daysOff: string[];
  dayFirst: boolean;
  campusHost?: string;
  reminderMinutes: number;
}

export interface State {
  v: 1;
  rev: number;
  classes: Klass[];
  items: Item[];
  checks: Check[];
  /** "idA|idB" to the student's answer. */
  pairs: Record<string, 'different'>;
  pace: Record<string, { n: number; sum: number }>;
  settings: Settings;
}

export function emptyState(dayFirst = false): State {
  return {
    v: 1,
    rev: 0,
    classes: [],
    items: [],
    checks: [],
    pairs: {},
    pace: {},
    settings: {
      school: { start: '08:00', end: '15:00' },
      free: { school: { start: '17:00', end: '22:00' }, off: { start: '11:00', end: '17:00' } },
      hoursConfirmed: false,
      schoolDays: [1, 2, 3, 4, 5],
      daysOff: [],
      dayFirst,
      reminderMinutes: 60,
    },
  };
}

export interface Quote {
  what: Evidence['what'];
  quote: string;
  before: string;
  after: string;
  source: SourceId;
}

/** An item with its sources folded into one answer. */
export interface View {
  item: Item;
  id: string;
  title: string;
  className: string;
  classId: string;
  due?: Due;
  /** The moment it must really be ready, once traps are taken into account. */
  deadline?: Wall;
  /** Why the deadline is earlier than the date and time shown. */
  deadlineWhy?: 'no-time' | 'default-stamp' | 'brought-to-class';
  points?: number;
  url?: string;
  text: string;
  print: FinePrint;
  flags: Flag[];
  quotes: Quote[];
  units: string[];
  sources: SourceId[];
  finished: boolean;
  /** One system says finished and another says missing, or still open before the deadline. */
  conflict?: { done: Sighting | 'student'; missing: Sighting };
  /** Sources that give different dates. */
  dateClash?: { a: Sighting; b: Sighting };
  /** Past due and nobody says whether it was handed in. */
  unsaid: boolean;
}

const TITLE_ORDER: SourceId[] = ['classroom', 'calendar', 'campus', 'text', 'hand', 'friend'];
const DONE: Status[] = ['turned-in', 'graded', 'excused'];
/** Finished in some system, by the student, or let go. */
export const isSettled = (i: Item) =>
  Boolean(i.finishedAt || i.letGo) || i.sightings.some((s) => DONE.includes(s.status));
export const isDone = (s: Sighting) => DONE.includes(s.status);
/** Infinite Campus stamps 11:59 pm on work that has no time of its own. */
const isDefaultStamp = (s: Sighting) => s.source === 'campus' && s.due?.time === '23:59';

function foldDue(sightings: Sighting[]): {
  due?: Due;
  stamp: boolean;
  clash?: { a: Sighting; b: Sighting };
} {
  const dated = sightings.filter((s) => s.due);
  // A friend's date only counts when no teacher's date is known.
  const mine = dated.filter((s) => s.source !== 'friend');
  const pool = (mine.length ? mine : dated).toSorted((a, b) =>
    (a.due?.date ?? '').localeCompare(b.due?.date ?? ''),
  );
  const first = pool[0];
  if (!first?.due) return { stamp: false };
  const last = pool.at(-1);
  const sameDay = pool.filter((s) => s.due?.date === first.due?.date);
  const times = sameDay
    .filter((s) => s.due?.time && !isDefaultStamp(s))
    .map((s) => s.due?.time ?? '')
    .sort();
  const time = times[0];
  return {
    due: { date: first.due.date, ...(time ? { time } : {}) },
    stamp: !time && sameDay.some(isDefaultStamp),
    ...(last?.due && last.due.date !== first.due.date ? { clash: { a: first, b: last } } : {}),
  };
}

function quotesOf(s: Sighting, p: FinePrint): Quote[] {
  const all = s.text ? `${s.title}\n${s.text}` : s.title;
  return p.evidence.map((e) => ({
    what: e.what,
    quote: all.slice(e.start, e.end).trim(),
    before:
      all
        .slice(Math.max(0, e.start - 40), e.start)
        .split('\n')
        .at(-1) ?? '',
    after: all.slice(e.end, e.end + 40).split('\n')[0] ?? '',
    source: s.source,
  }));
}

/** "Biology - Period 2" is Biology to the student. */
export const shortClass = (name: string) =>
  name.replace(
    /\s*[-–,|]?\s*\(?\b(?:period|per|pd|section|sec|block)\.?\s*[\w-]{1,4}\)?\s*$/i,
    '',
  ) || name;

export function viewItem(item: Item, className: string, settings: Settings, now: Wall): View {
  const sightings = item.sightings.toSorted(
    (a, b) => TITLE_ORDER.indexOf(a.source) - TITLE_ORDER.indexOf(b.source),
  );
  const prints = sightings.map((s) => ({ s, p: finePrint(s.title, s.text) }));
  // Amounts come from the source that says the most; traps from any of them.
  const best = prints.toSorted((a, b) => score(b.p) - score(a.p))[0]?.p ?? finePrint('');
  const flags = [...new Set(prints.flatMap((x) => x.p.flags))];
  const quotes = prints
    .flatMap((x) => quotesOf(x.s, x.p))
    .filter((q, i, all) => all.findIndex((r) => r.what === q.what) === i);
  const print: FinePrint = { ...best, flags, kind: flags.includes('quiz') ? 'quiz' : best.kind };

  const folded = foldDue(sightings);
  const due = item.edits.due ?? folded.due;
  const out: View = {
    item,
    id: item.id,
    title: item.edits.title ?? sightings[0]?.title ?? '',
    className,
    classId: item.classId,
    text: longest(sightings.map((s) => s.text ?? '')),
    print,
    flags,
    quotes,
    units: item.edits.units ?? print.units,
    sources: [...new Set(sightings.map((s) => s.source))],
    finished: false,
    unsaid: false,
  };
  const points = sightings.find((s) => s.points !== undefined)?.points;
  if (points !== undefined) out.points = points;
  const url = sightings.find((s) => s.url)?.url;
  if (url) out.url = url;
  if (folded.clash && !item.edits.due) out.dateClash = folded.clash;

  if (due) {
    out.due = due;
    const handedOver = flags.some(
      (f) => f === 'quiz' || f === 'bring' || f === 'paper' || f === 'in-class',
    );
    const edited = Boolean(item.edits.due?.time);
    if (due.time && (edited || !(due.time === '23:59' && handedOver))) {
      out.deadline = wall(due.date, due.time);
    } else {
      out.deadline = wall(due.date, settings.school.start);
      out.deadlineWhy = due.time ? 'brought-to-class' : folded.stamp ? 'default-stamp' : 'no-time';
    }
  }

  const done = sightings.find((s) => DONE.includes(s.status));
  const missing = sightings.find((s) => s.status === 'missing');
  out.finished = Boolean(item.finishedAt || done);
  if (missing && done) out.conflict = { done, missing };
  // The student handed it in, and a page read after that still says missing.
  else if (missing && item.finishedAt && missing.seenAt > item.finishedAt) {
    out.conflict = { done: 'student', missing };
  } else if (out.finished) {
    // Finished here, still open there, with time left: the most common way to lose a grade is doing the
    // work and never pressing Turn in. After the deadline an "assigned" that nobody closed is normal,
    // because the work was on paper.
    const ahead = (s: Sighting) =>
      s.due ? wall(s.due.date, s.due.time ?? settings.school.start) >= now : false;
    const open = sightings.find((s) => FEEDS.includes(s.source) && s.status === 'open' && ahead(s));
    const onPaper =
      item.onPaper || flags.some((f) => f === 'paper' || f === 'in-class' || f === 'bring');
    if (open && done) out.conflict = { done, missing: open };
    else if (open && item.finishedAt && open.seenAt > item.finishedAt && !onPaper)
      out.conflict = { done: 'student', missing: open };
  }
  const says =
    item.stillOpen || sightings.some((s) => s.status === 'open' || s.status === 'missing');
  out.unsaid = !out.finished && !says && out.deadline !== undefined && out.deadline < now;
  return out;
}

/** Done, but the page still offers Turn in. */
export const notTurnedIn = (v: View) =>
  v.conflict?.done === 'student' && v.conflict.missing.status === 'open';

const score = (p: FinePrint) =>
  (p.units.length ? 4 : 0) +
  (p.words || p.writtenPages ? 2 : 0) +
  (p.givenMinutes ? 1 : 0) +
  (p.kind !== 'other' ? 1 : 0);
const longest = (t: string[]) => t.reduce((a, b) => (b.length > a.length ? b : a), '');

export function viewAll(state: State, now: Wall): View[] {
  const names = new Map(state.classes.map((c) => [c.id, c]));
  return state.items
    .filter((i) => !names.get(i.classId)?.retired)
    .map((i) => viewItem(i, shortClass(names.get(i.classId)?.name ?? ''), state.settings, now));
}
