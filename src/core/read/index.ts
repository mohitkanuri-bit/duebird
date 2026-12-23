import type { Check } from '../model.ts';
import { readCalendar } from './calendar.ts';
import { readCampus } from './campus.ts';
import { looksLikeClassroom, readClassroom } from './classroom.ts';
import { readLoose } from './loose.ts';
import type { Page, ReadContext } from './page.ts';

export type { Page, ReadContext } from './page.ts';

const MAX_TEXT = 2_000_000;

/** Works out what a text is and reads it. */
export function readAnything(text: string, ctx: ReadContext): Page {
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
