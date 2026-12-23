import {
  addDays,
  type Due,
  dateOf,
  daysBetween,
  isoDate,
  isRealDate,
  logicalDay,
  type Wall,
  wall,
  weekday,
} from './time.ts';

export interface DateContext {
  now: Wall;
  /** 24/12 instead of 12/24. */
  dayFirst?: boolean;
  /** On a list of missing work, "Friday" is the Friday that has passed. */
  past?: boolean;
  /** A list made by Classroom, which writes "Today" for today, so "Friday" on a Friday is next week. */
  feed?: boolean;
}

export interface FoundDate {
  due: Due;
  start: number;
  end: number;
  /** True when the words only make sense on the day they were written: "tomorrow", "Friday". */
  relative: boolean;
  /** 03/04 could be two dates. */
  unsure: boolean;
}

const MONTH = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
const MONTH_WORD = `(${MONTH})(?:uary|ruary|ch|il|e|y|ust|t|tember|ober|ember)?\\.?`;
const DAY_FULL = 'sunday|monday|tuesday|wednesday|thursday|friday|saturday';
const DAY_SHORT = 'sun|mon|tues?|weds?|thurs?|thu|fri|sat';
/** Things that are numbered: "worksheet 2/3" is the second of three, not the third of February. */
const NUMBERED =
  /(?:part|worksheet|ws|page|pg|p|chapter|ch|section|sec|exercise|ex|lesson|unit|problem|no|#|step|day|set|lab|version|level|group|round)\.?\s*$/i;
const LEAD = '(?:\\b(?:due|by|on|for|until|before)\\b[: ]*)?';
const WEEKDAY_LEAD = `(?:(?:${DAY_FULL}|${DAY_SHORT})\\.?,? +)?`;

const TIME =
  /\s*(?:,\s*)?(?:(?:at|by)\b|@)?\s*(?:\b(\d{1,2})(?::([0-5]\d))?\s*([ap])\.?m\b\.?|\b([01]?\d|2[0-3]):([0-5]\d)\b|\b(noon|midnight)\b)/iy;
const BARE_TIME =
  /\bdue\b[: ]*(?:at\s*|by\s*)?(?=\d{1,2}(?::[0-5]\d)?\s*[ap]\.?m\b|(?:[01]?\d|2[0-3]):[0-5]\d\b|noon\b|midnight\b)/i;

function readTime(text: string, from: number): { time: string; end: number } | null {
  TIME.lastIndex = from;
  const m = TIME.exec(text);
  if (!m) return null;
  let h: number;
  let min: number;
  if (m[6]) {
    // "Midnight" on homework means the end of that day.
    [h, min] = m[6].toLowerCase() === 'noon' ? [12, 0] : [23, 59];
  } else if (m[3]) {
    h = Number(m[1]);
    min = Number(m[2] ?? 0);
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0);
  } else {
    h = Number(m[4]);
    min = Number(m[5]);
    // Nobody collects homework at 3:00 at night, and "11:59" is the last minute of the day.
    const plain = !m[4]?.startsWith('0');
    if (plain && ((h >= 1 && h <= 6) || (h === 11 && min === 59))) h += 12;
  }
  return {
    time: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
    end: TIME.lastIndex,
  };
}

/** Without a year, homework is near: at most about two months ago, otherwise ahead. */
function guessYear(month: number, day: number, ctx: DateContext): string | null {
  const today = dateOf(ctx.now);
  const y = Number(today.slice(0, 4));
  const options = [y - 1, y, y + 1]
    .filter((yy) => isRealDate(yy, month, day))
    .map((yy) => isoDate(yy, month, day));
  const fits = options.filter((d) => {
    const n = daysBetween(today, d);
    return ctx.past ? n <= 0 && n > -366 : n >= -60 && n <= 306;
  });
  return (ctx.past ? fits.at(-1) : fits[0]) ?? null;
}

const fullYear = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));

type Hit = Omit<FoundDate, 'due'> & { date: string };

function find(text: string, ctx: DateContext): Hit | null {
  const today = logicalDay(ctx.now);
  const hits: Hit[] = [];
  const add = (m: RegExpExecArray, date: string | null, relative = false, unsure = false) => {
    if (date) hits.push({ date, start: m.index, end: m.index + m[0].length, relative, unsure });
  };
  const re = (src: string) => new RegExp(LEAD + src, 'i');

  let m =
    re('\\b(today|tonight|tomorrow|tmrw|tmr|yesterday)\\b').exec(text) ??
    // "due tom", but not Tom Sawyer
    /\b(?:due|by|for|until|before)\b[: ]*([Tt]om|TOM)\b(?! [A-Z])|(?<=\s)([Tt]om|TOM)\s*$/.exec(
      text,
    );
  if (m) {
    const w = (m[1] ?? 'tom').toLowerCase();
    const n = w === 'yesterday' ? -1 : w === 'today' || w === 'tonight' ? 0 : 1;
    add(m, addDays(today, n), true);
  }
  // Language teachers write it in their language.
  m = /(?:\b(?:pour|para|f[uü]r)\s+)?(?<![\p{L}])(?:demain|ma[nñ]ana|morgen)(?![\p{L}])/iu.exec(
    text,
  );
  if (m) add(m, addDays(today, 1), true);
  // "due in 3 days", "test in two weeks"
  m = new RegExp(
    `(?:\\bdue\\b[: ]*)?\\bin (\\d{1,2}|an?|${Object.keys(COUNTS).join('|')}) (day|week)s?\\b(?!['’])`,
    'i',
  ).exec(text);
  if (m) {
    const n = COUNTS[(m[1] ?? '').toLowerCase()] ?? Number(m[1]);
    add(m, addDays(today, n * (m[2]?.toLowerCase() === 'week' ? 7 : 1)), true);
  }
  // The school week ends on Friday.
  m = re('(?:the +)?\\bend of (?:the |this )?week\\b').exec(text);
  if (m) add(m, addDays(today, (5 - weekday(today) + 7) % 7), true);
  // "due the 21st", but not "for 3rd period"
  m =
    /\b(?:due|by|on|for|until|before)\b[: ]*(?:the +)?(\d{1,2})(?:st|nd|rd|th)\b(?=\s*(?:$|[,.;!)]|at\b|by\b|@|\d{1,2}(?::\d\d)?\s*[ap]m|in class\b))/i.exec(
      text,
    );
  if (m) add(m, nextDayOfMonth(Number(m[1]), today), true);
  // "due Th", "due F": only after "due" or "by", only in capitals, only at the end
  m = /\b(?:due|Due|DUE|by|By)\b[: ]*(M|Tu|T|W|Th|R|F)\b(?=\s*(?:$|[,.;!)]|at\b|@|\d))/.exec(text);
  if (m) {
    const want = { M: 1, T: 2, Tu: 2, W: 3, Th: 4, R: 4, F: 5 }[m[1] ?? ''] ?? 5;
    add(m, addDays(today, weekdayGap(want, today, ctx)), true);
  }
  m = re('\\b(\\d{4})-(\\d{2})-(\\d{2})\\b').exec(text);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    add(m, isRealDate(y, mo, d) ? isoDate(y, mo, d) : null);
  }
  m = re(
    `${WEEKDAY_LEAD}\\b${MONTH_WORD} +(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?:,? +(\\d{4})\\b)?`,
  ).exec(text);
  if (m) add(m, named(m[1], m[2], m[3], ctx));
  m = re(
    `${WEEKDAY_LEAD}\\b(\\d{1,2})(?:st|nd|rd|th)?\\.? +(?:of +)?${MONTH_WORD}(?![a-z])(?:,? +(\\d{4})\\b)?`,
  ).exec(text);
  if (m) add(m, named(m[2], m[1], m[3], ctx));
  // 5.2. is a date after "due" or a weekday, with a year, or alone. Otherwise it is exercise 5.2.
  m = new RegExp(
    `((?:\\b(?:due|by|on|for|until|before|bis|zum|am)\\b|\\b(?:${DAY_FULL}|${DAY_SHORT})\\b)[:., ]*)?(?<![\\d.])(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4}|\\d{2})?(?![\\d.])`,
    'i',
  ).exec(text);
  if (m && (m[1] || m[4] || m[0].trim() === text.trim())) {
    add(m, numeric(Number(m[3]), Number(m[2]), m[4], ctx));
  }
  // 3/4 is only a date after "due" and friends, after a weekday, or alone at an end of the line.
  m = new RegExp(
    `((?:\\b(?:due|by|on|for|until|before)\\b|\\b(?:${DAY_FULL}|${DAY_SHORT})\\b)[:., ]*|^\\s*|(?<=\\s))(?<![\\d/])(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?(?![\\d/])`,
    'i',
  ).exec(text);
  if (m) {
    const rest = text.slice(m.index + m[0].length).trim();
    const led = /[a-z]/i.test(m[1] ?? '') || Boolean(m[4]);
    const [x, y] = [Number(m[2]), Number(m[3])];
    const before = text.slice(0, m.index + (m[1]?.length ?? 0));
    const ends = rest === '' || /^(,|at\b|by\b|@|\d{1,2}(:\d\d)?\s*[ap]m)/i.test(rest);
    const opens = before.trim() === '' && !/^(?:of|page|cup|problems?|correct)\b/i.test(rest);
    // 1/2, 2/3 and 3/4 are fractions until something says otherwise.
    const fraction = x < y && y <= 4;
    const alone = (ends || opens) && !fraction && !NUMBERED.test(before);
    if (led || alone) {
      const [a, b] = [Number(m[2]), Number(m[3])];
      const dayFirst = a > 12 ? true : b > 12 ? false : Boolean(ctx.dayFirst);
      const date = dayFirst ? numeric(b, a, m[4], ctx) : numeric(a, b, m[4], ctx);
      const away = date ? daysBetween(today, date) : 0;
      if (led || (away >= -30 && away <= 75)) {
        add(m, date, false, a <= 12 && b <= 12 && a !== b);
      }
    }
  }
  if (hits.length === 0) {
    const days = [
      ...text.matchAll(
        new RegExp(
          `${LEAD}\\b(next +|this +)?(${DAY_FULL}|${DAY_SHORT})(?:['’]s|(s))?\\b\\.?`,
          'gi',
        ),
      ),
    ].filter((d) => {
      const led = /^(?:due|by|on|for|until|before|next|this)\b/i.test(d[0]);
      if (led) return !/\bSAT\b/.test(d[0]);
      // "Tuesdays with Morrie" is a book.
      if (d[3]) return false;
      if (new RegExp(`^(?:${DAY_FULL})$`, 'i').test(d[2] ?? '')) return true;
      // "SAT" is a test and "sun" is a star, so short names need "due" before or the end after.
      const rest = text.slice(d.index + d[0].length);
      return !/\bSAT\b/.test(d[0]) && /^\s*(,|at\b|by\b|@|\d{1,2}(:\d\d)?\s*[ap]m|$)/i.test(rest);
    });
    m = days.find((d) => /^(?:due|by|for|until|before)\b/i.test(d[0])) ?? days[0] ?? null;
    // "quiz wed and thurs" is something on both days, so the first of them counts.
    const day = `(?:${DAY_FULL}|${DAY_SHORT})s?\\b\\.?`;
    const chain = new RegExp(
      `${LEAD}\\b${day}(?:\\s*(?:,|/|&|\\band\\b|\\bor\\b|-)\\s*${day})+`,
      'i',
    ).exec(text);
    if (chain && !/\bSAT\b/.test(chain[0])) {
      const all = [...chain[0].matchAll(new RegExp(`\\b(?:${DAY_FULL}|${DAY_SHORT})`, 'gi'))];
      const gaps = all.map((d) => weekdayGap(DAY_SHORT_INDEX(d[0]), today, ctx));
      add(chain, addDays(today, Math.min(...gaps)), true);
    } else if (m) {
      const want = DAY_SHORT_INDEX(m[2] ?? '');
      let n = weekdayGap(want, today, ctx);
      // "Next Friday" is the one in the week after this one. Weeks start on Monday.
      if (/next/i.test(m[1] ?? '') && !ctx.past)
        n = ((want + 6) % 7) - ((weekday(today) + 6) % 7) + 7;
      add(m, addDays(today, n), true);
    }
  }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  return hits[0] ?? null;
}

const COUNTS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  ten: 10,
};

function nextDayOfMonth(day: number, today: string): string | null {
  const [y = 0, mo = 1] = today.split('-').map(Number);
  for (let i = 0; i < 3; i++) {
    const at = [y + Math.floor((mo - 1 + i) / 12), ((mo - 1 + i) % 12) + 1] as const;
    if (!isRealDate(at[0], at[1], day)) continue;
    const date = isoDate(at[0], at[1], day);
    if (date >= today) return date;
  }
  return null;
}

/** Days from today to a weekday. */
function weekdayGap(want: number, today: string, ctx: DateContext): number {
  const gap = (want - weekday(today) + 7) % 7;
  if (ctx.past) return gap - 7;
  // "Quiz fri" typed on Friday morning is today. After school it is next week.
  const isToday = gap === 0 && !ctx.feed && ctx.now - wall(today) < 15 * 60;
  return gap === 0 && !isToday ? 7 : gap;
}

const DAY_SHORT_INDEX = (w: string) =>
  ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(w.slice(0, 3).toLowerCase());

function named(
  mon: string | undefined,
  day: string | undefined,
  year: string | undefined,
  ctx: DateContext,
) {
  const mo = MONTH.split('|').indexOf((mon ?? '').toLowerCase()) + 1;
  return numeric(mo, Number(day), year, ctx);
}

function numeric(mo: number, d: number, year: string | undefined, ctx: DateContext): string | null {
  if (mo < 1 || mo > 12) return null;
  if (!year) return guessYear(mo, d, ctx);
  const y = fullYear(year);
  return isRealDate(y, mo, d) ? isoDate(y, mo, d) : null;
}

const NOT_DUE = /\b(?:posted|assigned|edited|created|updated)\s*:?\s*$/i;

/** The due date in a line of text, or null. Never guesses from a number that is not clearly a date. */
export function findDate(text: string, ctx: DateContext): FoundDate | null {
  // "Posted Oct 3, due Oct 19": what follows "due" wins, and a posting date is never a due date.
  const due = /\bdue\b/i.exec(text)?.index ?? 0;
  const found = due > 0 ? findIn(text.slice(due), ctx) : null;
  if (found) return { ...found, start: found.start + due, end: found.end + due };
  const any = findIn(text, ctx);
  return any && NOT_DUE.test(text.slice(0, any.start)) ? null : any;
}

function findIn(text: string, ctx: DateContext): FoundDate | null {
  const hit = find(text, ctx);
  if (!hit) {
    // Classroom writes "Due 11:59 PM" for work due today.
    const m = BARE_TIME.exec(text);
    const t = m && readTime(text, m.index + m[0].length);
    if (!m || !t) return null;
    const due = { date: logicalDay(ctx.now), time: t.time };
    return { due, start: m.index, end: t.end, relative: true, unsure: false };
  }
  const { date, ...rest } = hit;
  const part = /^\s+(night|evening|morning)\b/i.exec(text.slice(hit.end));
  if (part) {
    const end = hit.end + part[0].length;
    const clock = readTime(text, end);
    if (clock) return { ...rest, end: clock.end, due: { date, time: clock.time } };
    // In the morning is when school starts, which is what no time means already.
    const late = !/morning/i.test(part[1] ?? '');
    return { ...rest, end, due: { date, ...(late ? { time: '23:59' } : {}) } };
  }
  const t = readTime(text, hit.end);
  if (t) return { ...rest, end: t.end, due: { date, time: t.time } };
  // "at 11:40 on Friday"
  const before =
    /(?:\b(?:at|by)\s+)?\b(\d{1,2}(?::[0-5]\d)?\s*[ap]\.?m|(?:[01]?\d|2[0-3]):[0-5]\d|noon|midnight)\b\.?,?\s*$/i.exec(
      text.slice(0, hit.start),
    );
  const bt = before && readTime(text, before.index + before[0].search(/\d|noon|midnight/i));
  if (before && bt) return { ...rest, start: before.index, due: { date, time: bt.time } };
  return { ...rest, due: { date } };
}

/** The line without its date, for use as a title. */
export function withoutDate(text: string, found: FoundDate): string {
  return `${text.slice(0, found.start)} ${text.slice(found.end)}`
    .replace(/\(\s*\)|\[\s*\]/g, ' ')
    .replace(/\b(due|is due|by|on)\s*[:,]?\s*$/i, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:|–—-]+|[\s,;:|!–—-]+$/g, '')
    .trim();
}
