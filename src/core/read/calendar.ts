/** Calendar files (.ics) from Canvas, Moodle, Schoology, ManageBac, Brightspace and others. */
import type { Sighting } from '../model.ts';
import { dateOf, daysBetween, instantToDue, isRealDate } from '../time.ts';
import { type Page, page, type ReadContext } from './page.ts';

const plain = (v: string) =>
  v.replace(/\\([nN,;\\])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c)).trim();

function dueOf(value: string, timeZone?: string): Sighting['due'] | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const [, y = '', mo = '', d = '', h, mi, s, z] = m;
  if (!isRealDate(Number(y), Number(mo), Number(d))) return null;
  if (!h || !mi) return { date: `${y}-${mo}-${d}` };
  if (z) return instantToDue(`${y}-${mo}-${d}T${h}:${mi}:${s ?? '00'}Z`, timeZone);
  return { date: `${y}-${mo}-${d}`, time: `${h}:${mi}` };
}

export function readCalendar(text: string, ctx: ReadContext): Page | null {
  if (!/BEGIN:VCALENDAR/i.test(text)) return null;
  const out = page('calendar', 'School calendar', { covers: 'all' });
  const lines = text
    .replace(/\r\n?/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');
  const today = dateOf(ctx.now);
  let ev: Record<string, string> | null = null;
  let nested = 0;
  let events = 0;
  for (const line of lines) {
    if (/^BEGIN:VEVENT/i.test(line)) {
      ev = {};
      nested = 0;
      events++;
      continue;
    }
    if (!ev) continue;
    if (/^BEGIN:/i.test(line)) nested++;
    else if (/^END:VEVENT/i.test(line)) {
      add(ev);
      ev = null;
    } else if (/^END:/i.test(line)) nested--;
    else if (nested === 0) {
      const i = line.indexOf(':');
      const name = line.slice(0, i).split(';')[0]?.toUpperCase() ?? '';
      if (i > 0 && !(name in ev)) ev[name] = line.slice(i + 1);
    }
  }
  if (events === 0) out.saysEmpty = true;

  function add(e: Record<string, string>) {
    const uid = e.UID ?? '';
    let title = plain(e.SUMMARY ?? '');
    if (!title) return;
    // Canvas mixes class events with work; only "event-assignment" is work.
    if (/^event-calendar-event/i.test(uid)) {
      out.skipped++;
      return;
    }
    let className = plain(e.CATEGORIES ?? '');
    const canvas = /^(.*)\s\[([^\]]+)\]$/s.exec(title);
    if (canvas) [title, className] = [canvas[1] ?? title, canvas[2] ?? className];
    title = title.replace(/\s+is due$/i, '').trim();
    const due = dueOf(e.DTSTART ?? e.DUE ?? '', ctx.timeZone);
    if (due && daysBetween(due.date, today) > 7) {
      out.skipped++;
      return;
    }
    const s: Sighting = {
      source: 'calendar',
      title,
      className,
      status: 'unknown',
      seenAt: ctx.now,
    };
    if (due) s.due = due;
    else out.unread.push(title);
    if (uid) s.key = uid;
    const about = plain(e.DESCRIPTION ?? '').replace(/<[^>]+>/g, ' ');
    if (about) s.text = about.slice(0, 6000);
    const url = e.URL ?? /https:\/\/\S+/.exec(about)?.[0];
    if (url && /^https:\/\//i.test(url)) s.url = url.trim();
    out.sightings.push(s);
  }
  return out;
}
