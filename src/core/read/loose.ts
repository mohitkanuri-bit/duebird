/** Any other text: a message from a friend, a teacher's website, one typed line. */
import { findDate, withoutDate } from '../dates.ts';
import { finePrint } from '../fineprint.ts';
import { findClass } from '../match.ts';
import type { Klass, Sighting, SourceId } from '../model.ts';
import { type Page, page, type ReadContext } from './page.ts';

const SUBJECT =
  /^(?:ap |ib |honou?rs |h )?(?:bio(?:logy)?|chem(?:istry)?|phys(?:ics)?|math(?:s|ematics)?|alg(?:ebra)?(?: [12i]+)?|geo(?:metry|graphy)?|pre-?calc(?:ulus)?|calc(?:ulus)?(?: [abc]+)?|stat(?:s|istics)?|eng(?:lish)?(?: \d+)?|lit(?:erature)?|lang|hist(?:ory)?|apush|us history|world history|gov(?:ernment)?|econ(?:omics)?|psych(?:ology)?|spanish|french|german|latin|mandarin|chinese|japanese|hindi|art|music|band|choir|drama|pe|health|cs|cs[ap]|comp ?sci|computer science|apes|apwh|aphug|science|sci|civics|religion|pt)\b/i;
const WORK =
  /\b(read|write|finish|complete|do|study|essay|worksheet|ws|hw|homework|lab|project|quiz|test|exam|problems?|questions?|sheet|packet|notes|journal|presentation|bring|sign(?:ed)?|due|annotate|review)\b/i;
const HEAD =
  /^(?:homework|hw|assignments?|to-?do|due|(?:this|next|last) week|later|for tomorrow)\s*:?$/i;
const LEAD =
  /^(?:[-•*▪◦☐]|\d{1,2}[.)])\s*|^(?:also|and|oh|btw|then|plus|ok so|so|we have|theres|there's|dont forget|don't forget)\b[,: ]*/i;

/** Starts with a subject but is no class. */
const EVENT =
  /^(?:science fair|lit(?:erature)? circles?|history day|math (?:league|counts|olympiad)|spirit)\b/i;
/** "No homework!" is good news, not work. */
const NO_WORK =
  /^(?:no (?:[a-z]+ ){0,2}?(?:homework|hw)(?: (?:today|tonight|tomorrow|this week|this weekend))?|(?:homework|hw)\s*[:=-]?\s*(?:none|no|n\/a|nothing)|none|nothing|n\/a)\s*[.!]*$/i;

export function splitClass(line: string, classes: string[]): { className: string; rest: string } {
  const colon = /^([^:]{2,40}?)\s*(?::|\s[-–—]\s)\s*(.+)$/.exec(line);
  const known: Klass[] = classes.map((name, i) => ({ id: String(i), name, aliases: [] }));
  const isClass = (s: string) => {
    const f = findClass(known, s, 'hand');
    return f?.name ?? (SUBJECT.exec(s)?.[0].length === s.trim().length ? s.trim() : null);
  };
  if (colon) {
    const c = isClass(colon[1] ?? '');
    if (c) return { className: c, rest: colon[2] ?? '' };
  }
  const s = EVENT.test(line) ? undefined : SUBJECT.exec(line)?.[0];
  if (s) {
    const rest = line.slice(s.length).trim();
    // "Bio lab due Friday" is biology. "History of jazz" is not a class followed by work.
    if (/[a-z\d]/i.test(rest) && !/^of\b/i.test(rest)) return { className: isClass(s) ?? s, rest };
  }
  return { className: '', rest: line };
}

/** "Essay due Friday, quiz Wed" is two jobs. Split only when every part has work and a date of its own. */
function jobsIn(line: string, ctx: ReadContext): string[] {
  const dates = { now: ctx.now, dayFirst: ctx.dayFirst };
  const bits = line.split(/(\s*[,;]\s+|\.\s+|\s+and\s+)/i);
  const jobs: string[] = [];
  let open = '';
  for (const bit of bits) {
    open += bit;
    if (/[a-z\d]/i.test(bit) && !/^\s*and\s*$/i.test(bit) && findDate(open, dates)) {
      jobs.push(open);
      open = '';
    }
  }
  if (jobs.length < 2) return [line];
  jobs[jobs.length - 1] += open;
  const tidy = jobs.map((j) => j.replace(/^(?:\s*[,;.]\s*|\s*and\s+)+/i, '').trim());
  const real = tidy.every((j) => {
    const f = findDate(j, dates);
    return f && /[a-z]{3}/i.test(withoutDate(j, f));
  });
  return real ? tidy : [line];
}

const MAX_LINE = 1500;

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function readLoose(text: string, ctx: ReadContext, source: SourceId = 'text'): Page {
  const out = page(source, source === 'hand' ? 'What you typed' : 'Pasted text');
  let className = '';
  let waiting: { title: string; className: string; text?: string } | null = null;
  const add = (title: string, cls: string, due?: Sighting['due']) => {
    out.sightings.push({
      source,
      title: capital(title),
      className: cls ? capital(cls) : '',
      status: 'open',
      seenAt: ctx.now,
      ...(due ? { due } : {}),
    });
  };
  const flush = () => {
    if (waiting) add(waiting.title, waiting.className);
    waiting = null;
  };
  for (const raw of text.split(/\r?\n/)) {
    let line = raw
      .slice(0, MAX_LINE)
      .replace(/\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D/gu, ' ')
      .trim()
      .replace(/\s+/g, ' ');
    if (!line || HEAD.test(line)) continue;
    for (let i = 0; i < 3 && LEAD.test(line); i++) line = line.replace(LEAD, '').trim();
    if (!line) continue;
    const good = splitClass(line, ctx.classes ?? []);
    if (NO_WORK.test(line) || NO_WORK.test(good.rest)) continue;
    const bare = line.replace(/:$/, '');
    const own = good;
    if (
      !own.className &&
      (SUBJECT.exec(bare)?.[0].length === bare.length || (ctx.classes ?? []).includes(bare))
    ) {
      flush();
      className = bare;
      continue;
    }
    const jobs = jobsIn(own.rest, ctx);
    if (jobs.length > 1) {
      flush();
      for (const job of jobs) {
        const part = splitClass(job, ctx.classes ?? []);
        const f = findDate(part.rest, { now: ctx.now, dayFirst: ctx.dayFirst });
        if (f) add(withoutDate(part.rest, f), part.className || own.className || className, f.due);
      }
      continue;
    }
    const found = findDate(own.rest, { now: ctx.now, dayFirst: ctx.dayFirst });
    if (found) {
      const title = withoutDate(own.rest, found).replace(/^(?:is |its |it's )/i, '');
      if (!title && own.className) {
        // "Math due today": all it says is the class, and that something is due.
        flush();
        add('Homework', own.className, found.due);
        continue;
      }
      if (!title) {
        if (waiting) add(waiting.title, waiting.className, found.due);
        else out.unread.push(line);
        waiting = null;
        continue;
      }
      flush();
      add(title, own.className || className, found.due);
      continue;
    }
    flush();
    const p = finePrint(own.rest);
    const isWork = WORK.test(own.rest) || p.units.length > 0;
    if (source === 'hand' || (isWork && !/\?$/.test(line) && line.length < 160)) {
      waiting = { title: own.rest, className: own.className || className };
    } else out.unread.push(line);
  }
  flush();
  return out;
}
