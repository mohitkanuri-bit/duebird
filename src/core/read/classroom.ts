/**
 * Google Classroom, from the text a person sees. Works on pasted text and on what the Duebird button
 * reads, because both are lines of visible text. Never depends on page code, which changes often.
 */
import { type DateContext, findDate, withoutDate } from '../dates.ts';
import type { Sighting, Status } from '../model.ts';
import { type Page, page, type ReadContext } from './page.ts';

const SECTIONS = [
  'No due date',
  'This week',
  'Next week',
  'Later',
  'Last week',
  'Earlier',
  'Done early',
];
const sectionOf = (l: string) => SECTIONS.find((s) => s.toLowerCase() === l.toLowerCase());
/** Names of drawn icons, which come along as words: "assignment", "expand_more". */
const ICON =
  /^(?:[a-z]+_[a-z_]+|assignment|quiz|book|help|menu|apps|add|check|close|done|folder|home|inbox|person|search|settings|today|event|attachment|drive)$/;
const CHROME =
  /^(?:view all|view more|view less|show more|collapse|expand|all classes|to-?do|assigned|not accepting work|more options|main menu|google classroom|classroom|google apps|skip to main content|new|\d+ (?:class )?comments?|add class comment|calendar|enrolled|archived classes|settings)$/i;
const STATUS: [RegExp, Status][] = [
  // Whole lines only: "Graded discussion 3" and "Missing pages worksheet" are titles.
  [/^(?:turned in|turned in late|done late|completed|handed in|submitted)$/i, 'turned-in'],
  [/^(?:graded|returned)$/i, 'graded'],
  [/^\d+(?:\.\d+)?\s*\/\s*\d+$/, 'graded'],
  [/^excused$/i, 'excused'],
  [/^missing$/i, 'missing'],
  [/^(?:assigned|not turned in)$/i, 'open'],
];
const LABEL = /^(?:(completed)\s+)?(assignment|quiz assignment|question|material)$/i;
const EMPTY =
  /\b(?:no work due|nothing due|no missing work|no assignments|all caught up|no work here|woohoo)\b/i;

const statusOf = (l: string) => STATUS.find(([re]) => re.test(l))?.[1];

export function looksLikeClassroom(lines: string[], url = ''): 'list' | 'class' | 'item' | null {
  if (/classroom\.google\.com/.test(url)) {
    if (/\/a\/(?:not-turned-in|missing|turned-in|all)/.test(url)) return 'list';
    if (/\/(?:a|mc|sa|m|p)\/[^/]+\/details/.test(url)) return 'item';
    if (/\/w\//.test(url)) return 'class';
  }
  const has = (w: string) => lines.some((l) => l.toLowerCase() === w);
  if (has('your work') && lines.some((l) => /^due |points?$|^no due date$/i.test(l))) return 'item';
  if (has('stream') && has('people') && lines.some((l) => LABEL.test(l))) return 'class';
  // A teacher's own page can say "This week" and "Next week" too, so ask for a sign of Classroom:
  // its tabs, its class filter, or the number it writes under each section.
  const sections = lines.filter(sectionOf).length;
  const tabs = has('missing') && (has('assigned') || has('done'));
  const counted = lines.filter((l, i) => sectionOf(l) && /^\d{1,3}$/.test(lines[i + 1] ?? ''));
  if ((sections >= 1 && tabs) || (sections >= 2 && (has('all classes') || counted.length >= 2)))
    return 'list';
  return null;
}

/** The date when a whole line is a date and nothing else. */
function dateLine(line: string, ctx: DateContext) {
  const f = findDate(line, ctx);
  return f &&
    withoutDate(line, f)
      .replace(/\b(?:due|at)\b/gi, '')
      .trim() === ''
    ? f.due
    : null;
}

export function readClassroom(
  kind: 'list' | 'class' | 'item',
  lines: string[],
  ctx: ReadContext,
): Page {
  return kind === 'list'
    ? readList(lines, ctx)
    : kind === 'class'
      ? readClass(lines, ctx)
      : readItem(lines, ctx);
}

function readList(lines: string[], ctx: ReadContext): Page {
  const url = ctx.url ?? '';
  const names = new Set(lines.map(sectionOf).filter(Boolean));
  const ahead = names.has('Next week') || names.has('Later');
  const behind = names.has('Last week') || names.has('Earlier');
  const mode = /\/a\/missing/.test(url)
    ? 'missing'
    : /\/a\/turned-in/.test(url)
      ? 'done'
      : /\/a\/not-turned-in/.test(url) || ahead
        ? 'open'
        : names.has('Done early') || (behind && names.has('No due date'))
          ? 'done'
          : behind
            ? 'missing'
            : 'open';
  const out = page(
    'classroom',
    mode === 'missing'
      ? 'Classroom missing list'
      : mode === 'done'
        ? 'Classroom done list'
        : 'Classroom to-do list',
  );
  // Only the to-do list shows what is coming, so only it counts as a check.
  if (mode === 'open') out.covers = 'all';
  const dates: DateContext = {
    now: ctx.now,
    dayFirst: ctx.dayFirst,
    past: mode !== 'open',
    feed: true,
  };
  const base: Status = mode === 'missing' ? 'missing' : mode === 'done' ? 'turned-in' : 'open';

  let section = '';
  let count: number | null = null;
  let rows = 0;
  let buffer: string[] = [];
  let last: Sighting | null = null;

  const push = (due?: Sighting['due']) => {
    const [title = '', className = ''] = buffer.slice(-2);
    if (buffer.length < 2) {
      if (title) out.unread.push(title);
      buffer = [];
      return;
    }
    out.unread.push(...buffer.slice(0, -2));
    last = {
      source: 'classroom',
      title,
      className,
      status: base,
      seenAt: ctx.now,
      ...(due ? { due } : {}),
    };
    out.sightings.push(last);
    rows++;
    buffer = [];
  };
  const endSection = () => {
    // The "No due date" rows of some layouts have no closing line.
    while (buffer.length >= 2) {
      const rest = buffer.slice(2);
      buffer = buffer.slice(0, 2);
      push();
      buffer = rest;
    }
    if (buffer.length) out.unread.push(...buffer);
    buffer = [];
    if (!section) return;
    if (count === null ? rows === 0 : rows < count) out.gaps.push(section);
  };

  for (const line of lines) {
    const s = sectionOf(line);
    // "No due date" is also what a row says, in place of a date.
    if (s && !(s === 'No due date' && buffer.length >= 2)) {
      endSection();
      [section, count, rows, last] = [s, null, 0, null];
      continue;
    }
    if (!section) {
      if (EMPTY.test(line)) out.saysEmpty = true;
      continue;
    }
    if (count === null && rows === 0 && !buffer.length && /^\d{1,3}$/.test(line)) {
      count = Number(line);
      continue;
    }
    if (ICON.test(line) || CHROME.test(line) || /^[•|]$/.test(line)) continue;
    const st = statusOf(line);
    if (st && !buffer.length) {
      if (last) (last as Sighting).status = st;
      continue;
    }
    if (EMPTY.test(line)) {
      out.saysEmpty = true;
      continue;
    }
    if (/^posted\b/i.test(line) || /^no due date$/i.test(line)) {
      push();
      continue;
    }
    const due = buffer.length >= 2 ? dateLine(line, dates) : null;
    if (due) push(due);
    else buffer.push(line);
  }
  endSection();
  return out;
}

/** The class name on a class page is the line before the tabs. */
function classNameOf(lines: string[]): string {
  const i = lines.findIndex((l) => /^stream$/i.test(l));
  const before = lines.slice(0, Math.max(0, i)).filter((l) => !ICON.test(l) && !CHROME.test(l));
  return before.at(-1) ?? '';
}

function readClass(lines: string[], ctx: ReadContext): Page {
  const className = classNameOf(lines);
  const out = page(
    'classroom',
    className ? `Classwork page for ${className}` : 'Classroom classwork page',
  );
  const dates: DateContext = { now: ctx.now, dayFirst: ctx.dayFirst, feed: true };
  if (lines.some((l) => EMPTY.test(l))) out.saysEmpty = true;
  for (let i = 0; i < lines.length; i++) {
    const m = LABEL.exec(lines[i] ?? '');
    if (!m) continue;
    let j = i + 1;
    while (j < lines.length && ICON.test(lines[j] ?? '')) j++;
    const title = lines[j] ?? '';
    if (!title || LABEL.test(title)) continue;
    let due: Sighting['due'];
    let closed = false;
    for (let k = j + 1; k < Math.min(lines.length, j + 6); k++) {
      const line = lines[k] ?? '';
      if (LABEL.test(line)) break;
      if (/^no due date$/i.test(line) || /^posted\b/i.test(line) || /^edited\b/i.test(line)) {
        closed = true;
        break;
      }
      const d = dateLine(line, dates);
      if (d) {
        due = d;
        closed = true;
        break;
      }
    }
    i = j;
    if (/material/i.test(m[2] ?? '')) continue;
    if (!closed) out.unread.push(title);
    out.sightings.push({
      source: 'classroom',
      title,
      className,
      seenAt: ctx.now,
      status: m[1] ? 'turned-in' : 'open',
      ...(due ? { due } : {}),
    });
  }
  if (lines.some((l) => /^view more$/i.test(l))) out.gaps.push('View more');
  if (className) out.covers = { className };
  return out;
}

const idFrom = (url: string) => /\/(?:a|mc|sa)\/([\w-]+)\/details/.exec(url)?.[1];

function readItem(lines: string[], ctx: ReadContext): Page {
  const out = page('classroom', 'Classroom assignment');
  const dates: DateContext = { now: ctx.now, dayFirst: ctx.dayFirst, feed: true };
  const clean = lines.filter((l) => !ICON.test(l));
  const work = clean.findIndex((l) => /^your work$/i.test(l));
  const head = work < 0 ? clean : clean.slice(0, work);
  const more = head.findIndex((l) => /^more options$/i.test(l));
  const dot = head.findIndex((l) => l === '•' || /^.{2,60}\s•\s/.test(l));
  // class, title, "More options", teacher, dot, date posted
  const t = more > 0 ? more - 1 : dot >= 2 ? (head[dot] === '•' ? dot - 2 : dot - 1) : -1;
  const title = head[t] ?? '';
  const crumb =
    head
      .slice(0, Math.max(0, t))
      .filter((l) => !CHROME.test(l))
      .at(-1) ?? '';
  let due: Sighting['due'];
  let points: number | undefined;
  let from = t + 1;
  for (const [i, line] of head.entries()) {
    if (i <= t) continue;
    const p =
      /^(\d+(?:\.\d+)?) points?\b(?! out)/i.exec(line) ?? /out of (?:possible )?(\d+)/i.exec(line);
    if (p) {
      points = Number(p[1]);
      from = Math.max(from, i + 1);
    }
    if (/^due\b/i.test(line)) {
      due = findDate(line, dates)?.due;
      from = i + 1;
      break;
    }
    if (/^no due date$/i.test(line)) {
      from = i + 1;
      break;
    }
  }
  if (!title) {
    out.unread.push('The title of this assignment');
    return out;
  }
  const end = head.findIndex(
    (l, i) =>
      i >= from && /^(?:class comments?|private comments?|add (?:a )?class comment)/i.test(l),
  );
  const text = head
    .slice(from, end < 0 ? undefined : end)
    .filter((l) => !CHROME.test(l) && l !== '•')
    .join('\n')
    .slice(0, 6000);
  const status =
    clean
      .slice(work + 1, work + 4)
      .map(statusOf)
      .find(Boolean) ?? 'open';
  const key = idFrom(ctx.url ?? '');
  out.sightings.push({
    source: 'classroom',
    title,
    className: crumb,
    status,
    seenAt: ctx.now,
    ...(due ? { due } : {}),
    ...(points === undefined ? {} : { points }),
    ...(text ? { text } : {}),
    ...(key && ctx.url ? { key, url: ctx.url } : {}),
  });
  return out;
}
