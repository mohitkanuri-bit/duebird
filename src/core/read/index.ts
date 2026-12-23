import type { Check } from '../model.ts';
import { readCalendar } from './calendar.ts';
import { readCampus } from './campus.ts';
import { looksLikeClassroom, readClassroom } from './classroom.ts';
import { readLoose } from './loose.ts';
import type { Page, ReadContext } from './page.ts';

export type { Page, ReadContext } from './page.ts';

const MAX_TEXT = 5_000_000;
/** More than any school year. Keeps a huge calendar from slowing every visit. */
const MAX_ITEMS = 500;

/** Only a real Classroom address may say what a page is, or become a link. */
function classroomUrl(url: string | undefined): string | undefined {
  if (!url || !URL.canParse(url)) return undefined;
  const u = new URL(url);
  return u.protocol === 'https:' && u.host === 'classroom.google.com' ? u.href : undefined;
}

/** Works out what a text is and reads it. */
export function readAnything(text: string, from: ReadContext): Page {
  const { url: address, ...rest } = from;
  const url = classroomUrl(address);
  const p = readText(text, url ? { ...rest, url } : rest);
  if (text.length > MAX_TEXT) {
    p.covers = null;
    p.warning = 'That was too long to read to the end, so some work may be missing.';
  }
  if (p.sightings.length > MAX_ITEMS) {
    // The nearest deadlines matter most. Work without a date comes first, so it is not lost.
    const near = p.sightings.toSorted((a, b) =>
      (a.due?.date ?? '').localeCompare(b.due?.date ?? ''),
    );
    const last = near[MAX_ITEMS - 1]?.due?.date;
    p.skipped += near.length - MAX_ITEMS;
    p.sightings = near.slice(0, MAX_ITEMS);
    p.covers = null;
    p.warning = `That holds more than ${MAX_ITEMS} pieces of work. ${last ? `Everything up to ${last} was read.` : 'Only the first ones were read.'}`;
  }
  return p;
}

function readText(text: string, ctx: ReadContext): Page {
  const t = text
    .slice(0, MAX_TEXT)
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '');
  const structured = readCalendar(t, ctx) ?? readCampus(t, ctx);
  if (structured) return structured;
  const lines = t
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const kind = looksLikeClassroom(lines, ctx.url);
  return kind ? readClassroom(kind, lines, ctx) : readLoose(t, ctx);
}

/**
 * The check a page earns, if any. A page with no work on it only counts when it says so itself:
 * a menu without its list also has no work on it.
 */
export function checkOf(
  p: Page,
  classId: (name: string) => string | undefined,
  at: number,
  fresh: boolean,
): Check | null {
  if (!p.covers || !fresh || (!p.sightings.length && !p.saysEmpty)) return null;
  const scope = p.covers === 'all' ? 'all' : classId(p.covers.className);
  return scope ? { source: p.source, scope, at, by: 'page', gaps: p.gaps } : null;
}
