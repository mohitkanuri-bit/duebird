/**
 * Reads what a homework post really asks for: how many problems, pages or words, and the traps in it
 * (a quiz dressed as a reading, a signature, something to bring). Rules only, no AI.
 * Every finding points at the teacher's own words.
 */
import { remember } from './remember.ts';

export type UnitKind = 'problem' | 'question' | 'page' | 'chapter' | 'term' | 'slide' | 'step';
export type Flag = 'quiz' | 'person' | 'bring' | 'paper' | 'in-class' | 'optional';
export type Kind = 'quiz' | 'write' | 'read' | 'problems' | 'project' | 'watch' | 'other';

export interface Evidence {
  start: number;
  end: number;
  what: 'units' | 'words' | 'minutes' | Flag;
}

export interface FinePrint {
  kind: Kind;
  unitKind?: UnitKind;
  /** Labels in the order they are done: "5", "p. 43", "Ch. 2". */
  units: string[];
  /** Words to write. */
  words?: number;
  /** Written pages to produce. */
  writtenPages?: number;
  /** Minutes the teacher named: "read for 20 minutes". */
  givenMinutes?: number;
  flags: Flag[];
  evidence: Evidence[];
  /** The number a hurried reader would assume, when it differs: "#1-29 odd" looks like 29. */
  looksLike?: number;
}

export const MAX_UNITS = 400;
/** Longer than any homework post. Keeps a pasted book from freezing the page. */
const MAX_READ = 6000;

const DASH = '[-\\u2010-\\u2015]';
/** "200 words each" after a list is a length, not question 200. */
const NOT_A_LABEL =
  '(?!\\s*(?:words?|min|mins|minutes?|hours?|hrs?|points?|pts|sentences?|paragraphs?)\\b)';
const N = `\\d{1,4}(?:\\.\\d{1,3})?[a-z]?(?![a-z\\d%])${NOT_A_LABEL}`;
const MARK = '(?:#|q(?=\\d))?';
const RANGE = `${N}(?:\\s*(?:${DASH}|to|through|thru)\\s*${MARK}(?:${N}|[a-z]\\b))?`;
const EVERY =
  '(?:odds?|evens?|odd only|even only|all\\b|every other (?:odd|even)|every (?:other|2nd|second|3rd|third|4th|fourth|5th|fifth)|eoo|mult(?:iples|s)?\\.? of \\d{1,2})';
const ONE = `${MARK}\\s*${RANGE}(?:\\s*\\(?,?\\s*(?:the\\s+)?${EVERY}\\)?)?`;
const LIST = `${ONE}(?:\\s*(?:,|;|&|\\band\\b|\\+)\\s*(?:and\\s+)?${ONE})*`;
const SKIP = `(?:\\s*[,;(]?\\s*(?:skip|except|omit|not|but not|excluding|minus)(?:\\s+for)?\\s*(${LIST})\\)?)?`;

const NUM_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
};
const COUNT = `(\\d{1,4}|${Object.keys(NUM_WORDS).join('|')})`;
const toCount = (s: string | undefined) => NUM_WORDS[(s ?? '').toLowerCase()] ?? Number(s);

interface Part {
  labels: string[];
  isRange: boolean;
  stepped: boolean;
}

function step(word: string): (n: number, first: number) => boolean {
  const w = word.toLowerCase();
  if (w === 'all') return () => true;
  const alternate = /every other (odd|even)/.exec(w)?.[1];
  if (alternate) {
    const parity = alternate === 'odd' ? 1 : 0;
    return (n, first) =>
      n % 2 === parity && (n - (first % 2 === parity ? first : first + 1)) % 4 === 0;
  }
  if (w.startsWith('odd')) return (n) => n % 2 === 1;
  if (w.startsWith('even')) return (n) => n % 2 === 0;
  const multiple = /mult\w*\.? of (\d+)/.exec(w);
  if (multiple) return (n) => n % Math.max(1, Number(multiple[1])) === 0;
  if (w === 'eoo') return (n, first) => (n - first) % 4 === 0;
  const by = /third|3rd/.test(w) ? 3 : /fourth|4th/.test(w) ? 4 : /fifth|5th/.test(w) ? 5 : 2;
  return (n, first) => (n - first) % by === 0;
}

function expandOne(a: string, b: string | undefined): string[] | null {
  const [, an = '', al = ''] = /^(\d+(?:\.\d+)?)([a-z]?)$/i.exec(a) ?? [];
  if (!an) return null;
  if (!b) return [a];
  if (/^[a-z]$/i.test(b) && al) {
    // 3a-d
    const from = al.toLowerCase().charCodeAt(0);
    const to = b.toLowerCase().charCodeAt(0);
    if (to < from) return null;
    return Array.from({ length: to - from + 1 }, (_, i) => an + String.fromCharCode(from + i));
  }
  const bn = /^(\d+(?:\.\d+)?)/.exec(b)?.[1];
  if (!bn) return null;
  if (an.includes('.') || bn.includes('.')) {
    // 3.1-3.4
    const [ai, af = '0'] = an.split('.');
    const [bi, bf = '0'] = bn.split('.');
    if (ai !== bi || Number(bf) < Number(af)) return null;
    return Array.from(
      { length: Math.min(MAX_UNITS, Number(bf) - Number(af) + 1) },
      (_, i) => `${ai}.${Number(af) + i}`,
    );
  }
  let to = Number(bn);
  const from = Number(an);
  // "214-18" means 214 to 218.
  if (to < from && bn.length < an.length) to = Number(an.slice(0, -bn.length) + bn);
  if (to < from) return null;
  return Array.from({ length: Math.min(MAX_UNITS, to - from + 1) }, (_, i) => String(from + i));
}

/** "1-29 odd, 31, 40-44" to its members. Null when any part makes no sense. */
export function expandList(list: string): { labels: string[]; full: number } | null {
  const one = new RegExp(
    `${MARK}\\s*(${N})(?:\\s*(?:${DASH}|to|through|thru)\\s*${MARK}(${N}|[a-z]\\b))?(?:\\s*\\(?,?\\s*(?:the\\s+)?(${EVERY})\\)?)?`,
    'gi',
  );
  const parts: Part[] = [];
  let full = 0;
  for (const m of list.matchAll(one)) {
    const labels = expandOne(m[1] ?? '', m[2]);
    if (!labels) return null;
    full += labels.length;
    const part: Part = { labels, isRange: labels.length > 1, stepped: false };
    parts.push(part);
    if (m[3]) {
      const keep = step(m[3]);
      // "1-9, 11-29 odd": the word covers the ranges before it too.
      for (const p of parts) {
        if (p.stepped || !p.isRange) continue;
        const first = Number.parseInt(p.labels[0] ?? '0', 10);
        p.labels = p.labels.filter((l) => keep(Number.parseInt(l, 10), first));
        p.stepped = true;
      }
    }
  }
  const labels = [...new Set(parts.flatMap((p) => p.labels))].slice(0, MAX_UNITS);
  return labels.length ? { labels, full } : null;
}

interface Counted {
  unitKind: UnitKind;
  units: string[];
  looksLike?: number;
  start: number;
  end: number;
}

const MENTION =
  /\b(?:until|till|after|before|since|past|from|starting(?: at| with)?|like|see|example|hint|for|on|in|of|with|at|than|unless|beyond|through|not)(?:\s+(?:problem|question|number|no\.?|page|p\.?))?\s*$/i;

function listAfter(
  text: string,
  lead: string,
  unitKind: UnitKind,
  label: (l: string) => string,
): Counted | null {
  const re = new RegExp(`${lead}(${LIST})${SKIP}`, 'gi');
  let out: Counted | null = null;
  const sections: string[] = [];
  for (const m of text.matchAll(re)) {
    if (unitKind === 'page' && /\b(?:odds?|evens?)\b/i.test(m[1] ?? '')) continue;
    const got = expandList(m[1] ?? '');
    if (!got) continue;
    // "no calculator until #20", "see #4": a mention, not more work.
    const before = text.slice(Math.max(0, m.index - 80), m.index);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 30);
    if (got.full === 1) {
      if (MENTION.test(before)) continue;
      // "Exercise 4A Q1-10": the exercise only says where the questions are. "Problems: 3 pages" counts pages.
      if (/^\s*[,:]?\s*(?:q\s*\d|(?:questions?|problems?|nos?\.?|qs)\b\s*#?\d|#)/i.test(after))
        continue;
      if (/:/.test(m[0])) continue;
    }
    let labels = got.labels;
    // "odd problems 1-29"
    const ahead = /\b(odd|even)(?:[- ]numbered)?\s*$/i.exec(before);
    if (ahead?.[1] && got.full > 1) {
      const keep = step(ahead[1]);
      labels = labels.filter((l) => keep(Number.parseInt(l, 10), 0));
    }
    if (m[2]) {
      const drop = new Set(expandList(m[2])?.labels ?? []);
      labels = labels.filter((l) => !drop.has(l));
    }
    if (!labels.length) continue;
    const units = labels.map(label);
    // Teachers repeat the title in the instructions. The same list from the same page counts once.
    const page = /\bp(?:p|gs?|ages?)?\b\.?\s*(\d+)[^\d]*$/i.exec(before)?.[1] ?? '';
    const section = units.join();
    if (
      sections.includes(`${page}|${section}`) ||
      (!page && sections.some((x) => x.endsWith(`|${section}`)))
    ) {
      continue;
    }
    sections.push(`${page}|${section}`);
    const end = m.index + m[0].trimEnd().length;
    if (!out) {
      out = { unitKind, units, start: m.index, end, looksLike: got.full };
    } else {
      // Two sections ("p. 20 #1-5, p. 24 #1-8"): keep repeated numbers apart.
      const seen = new Set(out.units);
      out.units.push(...units.map((u) => (seen.has(u) ? `${u}′` : u)));
      out.units = out.units.slice(0, MAX_UNITS);
      out.looksLike = (out.looksLike ?? 0) + got.full;
      out.end = end;
    }
  }
  return out;
}

const PLACE =
  /(?:\b(?:chapters?|ch|chap|units?|sections?|sec|lessons?|modules?|weeks?|parts?|acts?|scenes?|topics?|periods?|grade|level|book|vol|volume|p|pg|page|day|set|packet|worksheet|ws|hw|homework|quiz|test|lab)\b\.?\s*|[\d.]|[-–]\s*)$/i;

function countOf(
  text: string,
  nouns: string,
  unitKind: UnitKind,
  label: (n: number) => string,
): Counted | null {
  const m =
    // "terms (25)"
    new RegExp(`\\b(?:${nouns})\\s*\\((\\d{1,3})\\)`, 'i').exec(text) ??
    // "20 practice problems", but in "ch 7 terms" and "unit 3 FRQ" the number says where, not how many
    [
      ...text.matchAll(new RegExp(`\\b${COUNT}\\s+(?:[a-z-]+\\s+){0,2}?(?:${nouns})\\b`, 'gi')),
    ].find((x) => !PLACE.test(text.slice(0, x.index)));
  const n = m ? toCount(m[1]) : 0;
  if (!m || !(n >= 1)) return null;
  return {
    unitKind,
    units: Array.from({ length: Math.min(n, MAX_UNITS) }, (_, i) => label(i + 1)),
    start: m.index,
    end: m.index + m[0].length,
  };
}

const PROBLEM_WORD = 'problems?|probs?|exercises?|exs?|numbers|nos?|nums?|questions?|qs?';
const PROBLEM_LEAD =
  // "problems: 1-5", "#s 2, 4", "Q1-10"
  `(?:\\b(?:${PROBLEM_WORD})\\b\\.?\\s*:?\\s*#?|#s?|\\bq(?=\\d)` +
  // "1-5 on page 30 and 6-9 on page 31"
  `|\\bon\\s+p(?:g|age)?\\.?\\s*\\d{1,4}\\s*(?:,|;|and\\b|&)\\s*(?:and\\s+)?(?=\\d+\\s*(?:${DASH}\\s*\\d+\\s*)?on\\s+p))\\s*`;

function problems(text: string): Counted | null {
  const asQuestion = (c: Counted | null): Counted | null =>
    c && /\b(?:questions?|qs?)\b|\bq\d/i.test(text.slice(c.start, c.end))
      ? { ...c, unitKind: 'question' }
      : c;
  return (
    sequence(text) ??
    asQuestion(listAfter(text, PROBLEM_LEAD, 'problem', (l) => l)) ??
    // "p. 214 1-29 odd" and "1-29 odd" on its own
    listAfter(text, `\\b(?:p|pg|page)\\.?\\s*\\d{1,4}\\s*[:,]?\\s+(?=\\d)`, 'problem', (l) => l) ??
    bareStepped(text) ??
    countOf(text, 'problems|probs|exercises|equations|sums', 'problem', String) ??
    countOf(text, 'questions|mcqs?|frqs?|prompts', 'question', String)
  );
}

/** "5, 7, 9, ..., 25" */
function sequence(text: string): Counted | null {
  const m =
    /(?<![\d.])(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(?:(\d{1,3})\s*,\s*)?(?:\.{2,}|…)\s*,?\s*(\d{1,3})(?![\d.])/.exec(
      text,
    );
  if (!m) return null;
  const [a, b, last] = [Number(m[1]), Number(m[2]), Number(m[4])];
  const by = b - a;
  if (by < 1 || last <= b || (m[3] && Number(m[3]) !== b + by)) return null;
  const units: string[] = [];
  for (let n = a; n <= last; n += by) units.push(String(n));
  return { unitKind: 'problem', units, start: m.index, end: m.index + m[0].length };
}

const PAGES_BEFORE = /\b(?:pp|pgs?|pages?|p)\b\.?\s*$/i;

function bareStepped(text: string): Counted | null {
  for (const m of text.matchAll(new RegExp(`(?<![\\d.])${LIST}`, 'gi'))) {
    // "1-29 odd" can only be problems. A bare "1-29" could be anything.
    if (!new RegExp(`${DASH}|\\bto\\b`).test(m[0])) continue;
    if (!/\b(?:odds?|evens?|every|eoo|multiples)\b/i.test(m[0])) continue;
    // "pg 45-46 evens" is the even problems on two pages. Nobody can tell how many that is.
    if (PAGES_BEFORE.test(text.slice(0, m.index))) continue;
    const got = expandList(m[0]);
    if (!got) continue;
    return {
      unitKind: 'problem',
      units: got.labels,
      looksLike: got.full,
      start: m.index,
      end: m.index + m[0].trimEnd().length,
    };
  }
  return null;
}

const PAGE_LEAD = '\\b(?:pp|pgs?|pages?|p)\\b\\.?\\s*';
const WRITTEN =
  /\b(essay|paper|report|write|draft|typed|double[- ]spaced|response|story|script)\b/i;

/** "Read Ch. 4" is one chapter to read. "Chapter 4 quiz" only says where the quiz is from. */
function chapters(text: string, reading: boolean): Counted | null {
  const c = listAfter(
    text,
    '\\b(?:chapters?|chaps?|chs?)\\b\\.?\\s*',
    'chapter',
    (l) => `Ch. ${l}`,
  );
  return c && (reading || c.units.length > 1) ? c : null;
}

/** Lines the teacher numbered or bulleted. */
function steps(text: string): Counted | null {
  const found = [...text.matchAll(/^[ \t]*(?:\d{1,2}[.)]|[a-h][.)]|[-•*▪◦☐])[ \t]+(\S.*)$/gim)];
  const first = found[0];
  const last = found.at(-1);
  if (found.length < 2 || !first || !last) return null;
  return {
    unitKind: 'step',
    units: found.slice(0, MAX_UNITS).map((m) => {
      const t = (m[1] ?? '').trim();
      return t.length > 70 ? `${t.slice(0, 67)}...` : t;
    }),
    start: first.index,
    end: last.index + last[0].length,
  };
}

const FLAGS: [Flag, RegExp][] = [
  // Not Quizlet, practice tests or test corrections.
  [
    'quiz',
    /(?<!\bpractice\s)(?<!\bno\s)(?<!\bstudy guide for (?:the )?)\b(?:quiz(?:zes)?|test|exam|midterm|unit test|assessment)\b(?!\s*(?:corrections?|review sheet|prep\b|tubes?|let\b))/i,
  ],
  [
    'person',
    /\b(?:parents?'?s?|guardian'?s?|family)(?:\/\w+)?\s+(?:signature|sign|signed|initials?|permission)\b|\bsigned\b|\bsignature\b|\bget (?:it )?signed\b|\b(?:with|find|pick|your)\s+(?:a |your )?(?:partner|group)\b|\bgroup (?:project|work|presentation)\b|\binterview (?:a|an|your|someone|one|two)\b/i,
  ],
  ['bring', /\bbring\b(?!\s+(?:up|together|about|out|back)\b)/i],
  [
    'paper',
    /\bon paper\b|\bhand ?written\b|\bhandwrite\b|\bhard ?copy\b|\bprint(?:ed)?(?: it| this)? out\b|\bprinted\b|\bon (?:a |separate )?(?:sheet of |lined |graph )?paper\b/i,
  ],
  [
    'in-class',
    /\b(?:due|collected|turn(?:ed)? in|hand(?:ed)? in|checked)\b[^.\n]{0,25}\b(?:in class|beginning of (?:class|the period)|start of (?:class|the period|period)|at the door)\b|\bclass(?:work)? collects?\b/i,
  ],
  ['optional', /\boptional\b|\bextra credit\b|\bnot graded\b|\bungraded\b|\bnot required\b/i],
];

const KINDS: [Kind, RegExp][] = [
  ['project', /\b(project|presentation|poster|slideshow|diorama|model|infographic|portfolio)\b/i],
  [
    'write',
    /\b(essay|write|draft|report|paper|paragraphs?|response|reflection|journal|outline|thesis|letter|story|write-?up)\b/i,
  ],
  [
    'problems',
    /\b(problems?|worksheet|ws|exercises|problem set|pset|homework set|hw|homework|practice|equations?|questions|odds|evens|frqs?|mcqs?|corrections)\b/i,
  ],
  ['read', /\b(read|reading|annotate|chapters?|novel)\b/i],
  ['watch', /\b(watch|video|edpuzzle|lecture)\b/i],
];

/** Looks at the title and the instructions together. Positions count in `title + "\n" + text`. */
export const finePrint = (title: string, text = ''): FinePrint =>
  known(`${title.length}|${title}${text ? `\n${text}` : ''}`);

/** The key starts with the length of the title, so a title with a line break cannot pose as another. */
const known = remember((key) => {
  const bar = key.indexOf('|');
  const whole = key.slice(bar + 1);
  return readPrint(whole.slice(0, Number(key.slice(0, bar))), whole.slice(0, MAX_READ));
});

function readPrint(title: string, all: string): FinePrint {
  const out: FinePrint = { kind: 'other', units: [], flags: [], evidence: [] };

  for (const [flag, re] of FLAGS) {
    const m = re.exec(all);
    if (m) {
      out.flags.push(flag);
      out.evidence.push({ start: m.index, end: m.index + m[0].length, what: flag });
    }
  }

  const words = new RegExp(
    `\\b(\\d{2,5}|\\d{1,2},\\d{3})(?:\\s*(?:${DASH}|to)\\s*(\\d{2,5}|\\d{1,2},\\d{3}))?[- ]?\\+?\\s*words?\\b(?!\\s*(?:bank|list|wall|problems?))`,
    'i',
  ).exec(all);
  if (words) {
    const n = [words[1], words[2]].filter(Boolean).map((w) => Number((w ?? '').replace(',', '')));
    out.words = n.reduce((a, b) => a + b, 0) / n.length;
    out.evidence.push({ start: words.index, end: words.index + words[0].length, what: 'words' });
  }
  const written = new RegExp(
    `\\b${COUNT}(?:\\s*(?:${DASH}|to)\\s*(\\d{1,2}))?[- ]pages?\\b`,
    'i',
  ).exec(all);
  const isWritten = Boolean(
    written && WRITTEN.test(all) && !/\bread\b/i.test(all.slice(0, written.index)),
  );
  if (written && isWritten && !out.words) {
    const a = toCount(written[1]);
    out.writtenPages = written[2] ? (a + Number(written[2])) / 2 : a;
    out.evidence.push({
      start: written.index,
      end: written.index + written[0].length,
      what: 'words',
    });
  }
  const mins = /\b(?:for|about|at least|spend|~)?\s*(\d{1,3})\s*[- ]?(?:min(?:ute)?s?)\b/i.exec(
    all,
  );
  const hours =
    /\b(?:for|spend|about|at least|approx(?:imately)?)\s+(an?|half an|one|two|three|[1-5](?:\.5)?)\s*[- ]?(?:hours?|hrs?)\b/i.exec(
      all,
    );
  const minutes = Number(mins?.[1] ?? 0);
  if (mins && minutes >= 5 && minutes <= 300) {
    out.givenMinutes = minutes;
    out.evidence.push({ start: mins.index, end: mins.index + mins[0].length, what: 'minutes' });
  }

  if (hours && !out.givenMinutes) {
    const w = (hours[1] ?? '').toLowerCase();
    out.givenMinutes = 60 * (w === 'half an' ? 0.5 : w.startsWith('a') ? 1 : toCount(w));
    out.evidence.push({ start: hours.index, end: hours.index + hours[0].length, what: 'minutes' });
  }

  const reading = /\b(read|reading|annotate|skim|review|notes?|outline|study|finish)\b/i.test(all);
  const counted =
    problems(all) ??
    listAfter(
      all,
      `(?:${PAGE_LEAD}|\\bread(?:ing)?\\s+(?=\\d+\\s*${DASH}))`,
      'page',
      (l) => `p. ${l}`,
    ) ??
    (isWritten ? null : countOf(all, 'pages', 'page', (n) => `page ${n}`)) ??
    chapters(all, reading) ??
    countOf(all, 'chapters', 'chapter', (n) => `chapter ${n}`) ??
    countOf(all, 'terms|vocab(?:ulary)? words|vocab|flashcards|definitions', 'term', String) ??
    countOf(all, 'slides', 'slide', (n) => `slide ${n}`) ??
    steps(all);
  if (counted) {
    out.units = counted.units;
    out.unitKind = counted.unitKind;
    if (counted.looksLike && counted.looksLike !== counted.units.length)
      out.looksLike = counted.looksLike;
    out.evidence.push({ start: counted.start, end: counted.end, what: 'units' });
  }

  if (
    words &&
    out.words &&
    /^\s*(?:each|per|apiece)\b/i.test(all.slice(words.index + words[0].length))
  ) {
    if (out.unitKind === 'problem' || out.unitKind === 'question') out.words *= out.units.length;
  }

  out.kind = out.flags.includes('quiz')
    ? 'quiz'
    : out.unitKind === 'problem' || out.unitKind === 'question'
      ? 'problems'
      : out.unitKind === 'page' || out.unitKind === 'chapter'
        ? 'read'
        : (KINDS.find(([, re]) => re.test(title))?.[0] ??
          KINDS.find(([, re]) => re.test(all))?.[0] ??
          'other');
  out.evidence.sort((a, b) => a.start - b.start);
  return out;
}

const PLURAL: Record<UnitKind, [string, string]> = {
  problem: ['problem', 'problems'],
  question: ['question', 'questions'],
  page: ['page', 'pages'],
  chapter: ['chapter', 'chapters'],
  term: ['term', 'terms'],
  slide: ['slide', 'slides'],
  step: ['step', 'steps'],
};
export const sayUnits = (n: number, kind: UnitKind) => `${n} ${PLURAL[kind][n === 1 ? 0 : 1]}`;
