/** Infinite Campus: the assignment data page a signed-in student can open in their own browser. */
import type { Sighting, Status } from '../model.ts';
import { dateOf, daysBetween, instantToDue } from '../time.ts';
import { type Page, page, type ReadContext } from './page.ts';

interface Row {
  assignmentName?: unknown;
  courseName?: unknown;
  dueDate?: unknown;
  objectSectionID?: unknown;
  totalPoints?: unknown;
  score?: unknown;
  missing?: unknown;
  turnedIn?: unknown;
  notGraded?: unknown;
  dropped?: unknown;
  comments?: unknown;
  summary?: unknown;
}

/** Older finished work is history, not homework. */
const KEEP_DAYS = 21;

const isRow = (x: unknown): x is Row =>
  typeof x === 'object' && x !== null && 'assignmentName' in x;

function rowsIn(data: unknown, depth = 0): Row[] {
  if (depth > 8 || typeof data !== 'object' || data === null) return [];
  if (isRow(data)) return [data];
  return Object.values(data).flatMap((v) => rowsIn(v, depth + 1));
}

export function readCampus(text: string, ctx: ReadContext): Page | null {
  const body = text.slice(Math.max(0, text.search(/[[{]/))).trim();
  if (!/^[[{]/.test(body)) return null;
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    // A cut-off copy still says what it is, so tell the student instead of reading it as loose text.
    return /"assignmentName"/.test(body)
      ? page('campus', 'Infinite Campus data, cut off', {
          unread: ['The copied text stops in the middle. Select all and copy it again.'],
        })
      : null;
  }
  // Only a page that is nothing but an empty list. "Read ch 4 [ ]" is a line with a tick box.
  const emptyList = Array.isArray(data) && data.length === 0 && body === text.trim();
  const rows = rowsIn(data);
  if (!rows.length && !emptyList) return null;
  const out = page('campus', 'Infinite Campus assignments', {
    covers: 'all',
    saysEmpty: emptyList,
  });
  const today = dateOf(ctx.now);
  for (const r of rows) {
    const title = String(r.assignmentName ?? '').trim();
    if (!title || r.dropped === true) continue;
    const due = typeof r.dueDate === 'string' ? instantToDue(r.dueDate, ctx.timeZone) : null;
    // A zero or a letter such as "M" often means nothing was handed in, so it proves nothing.
    const mark = String(r.score ?? '').trim();
    const scored = r.notGraded !== true && (Number(mark) > 0 || /^(?:[A-D][+-]?|P)$/.test(mark));
    // "turnedIn: false" appears on graded work too, so it says nothing.
    const status: Status =
      r.missing === true
        ? 'missing'
        : scored
          ? 'graded'
          : r.turnedIn === true
            ? 'turned-in'
            : 'unknown';
    if (status !== 'missing' && due && daysBetween(due.date, today) > KEEP_DAYS) {
      out.skipped++;
      continue;
    }
    const notes = [r.summary, r.comments].filter(
      (x): x is string => typeof x === 'string' && x.trim() !== '',
    );
    const s: Sighting = {
      source: 'campus',
      title,
      className: String(r.courseName ?? '').trim(),
      status,
      seenAt: ctx.now,
    };
    if (due) s.due = due;
    if (r.objectSectionID !== undefined && r.objectSectionID !== null)
      s.key = String(r.objectSectionID);
    if (typeof r.totalPoints === 'number') s.points = r.totalPoints;
    if (notes.length)
      s.text = notes
        .join('\n')
        .slice(0, 20_000)
        .replace(/<[^<>]{1,500}>/g, ' ')
        .slice(0, 6000);
    out.sightings.push(s);
  }
  return out;
}

/** The address of the student's own data page, from any address on their school's Campus site. */
export function campusDataUrl(address: string): string | null {
  const raw = address.trim();
  if (!raw) return null;
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (u.protocol !== 'https:' || !u.hostname.includes('.')) return null;
    return `https://${u.host}/campus/api/portal/assignment/listView`;
  } catch {
    return null;
  }
}
