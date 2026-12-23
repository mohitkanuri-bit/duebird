/** Calendar files (.ics) from Canvas, Moodle, Schoology, ManageBac, Brightspace and others. */
import type { Sighting } from '../model.ts';
import { dateOf, daysBetween, instantToDue, isRealDate } from '../time.ts';
import { type Page, page, type ReadContext } from './page.ts';

const plain = (v: string) =>
  v.replace(/\\([nN,;\\])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c)).trim();

/** Wall time in a named zone as an instant. Null when the zone is not one the browser knows. */
function instantIn(zone: string, date: string, time: string): string | null {
  const guess = Date.parse(`${date}T${time}:00Z`);
  let shown: Sighting['due'] | null;
  try {
    shown = instantToDue(new Date(guess).toISOString(), zone);
  } catch (e) {
    // Outlook writes names such as "Pacific Standard Time". Its times are then read as local.
    if (e instanceof RangeError) return null;
    throw e;
  }
  if (!shown?.time) return null;
  return new Date(2 * guess - Date.parse(`${shown.date}T${shown.time}:00Z`)).toISOString();
}

function dueOf(value: string, timeZone?: string, zone?: string): Sighting['due'] | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const [, y = '', mo = '', d = '', h, mi, s, z] = m;
  if (!isRealDate(Number(y), Number(mo), Number(d))) return null;
  if (!h || !mi) return { date: `${y}-${mo}-${d}` };
  if (z) return instantToDue(`${y}-${mo}-${d}T${h}:${mi}:${s ?? '00'}Z`, timeZone);
  const at = zone ? instantIn(zone, `${y}-${mo}-${d}`, `${h}:${mi}`) : null;
  return at ? instantToDue(at, timeZone) : { date: `${y}-${mo}-${d}`, time: `${h}:${mi}` };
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
  let repeats = 0;
  for (const line of lines) {
    if (/^BEGIN:V(?:EVENT|TODO)/i.test(line)) {
      ev = {};
      nested = 0;
      events++;
      continue;
    }
    if (!ev) continue;
    if (/^BEGIN:/i.test(line)) nested++;
    else if (/^END:V(?:EVENT|TODO)/i.test(line)) {
      add(ev);
      ev = null;
    } else if (/^END:/i.test(line)) nested--;
    else if (nested === 0) {
      const i = line.indexOf(':');
      const name = line.slice(0, i).split(';')[0]?.toUpperCase() ?? '';
      if (i > 0 && !Object.hasOwn(ev, name)) {
        ev[name] = line.slice(i + 1);
        const zone = /;TZID="?([^;:"]+)/i.exec(line.slice(0, i))?.[1];
        if (zone) ev[`${name}-ZONE`] = zone;
      }
    }
  }
  if (events === 0) out.saysEmpty = true;
  if (repeats) {
    out.covers = null;
    out.warning = `${repeats} repeating ${repeats === 1 ? 'entry was' : 'entries were'} read only once. Check those yourself.`;
  }

  function add(e: Record<string, string>) {
    const uid = e.UID ?? '';
    let title = plain(e.SUMMARY ?? '');
    if (!title) return;
    if (e.RRULE && !/^event-calendar-event/i.test(uid)) repeats++;
    // Canvas mixes class events with work; only "event-assignment" is work.
    if (/^event-calendar-event/i.test(uid)) {
      out.skipped++;
      return;
    }
    let className = plain(e.CATEGORIES ?? '');
    const canvas = /^(.*)\s\[([^\]]+)\]$/s.exec(title);
    if (canvas) [title, className] = [canvas[1] ?? title, canvas[2] ?? className];
    title = title.replace(/\s+is due$/i, '').trim();
    const due = dueOf(
      e.DUE ?? e.DTSTART ?? '',
      ctx.timeZone,
      e.DUE ? e['DUE-ZONE'] : e['DTSTART-ZONE'],
    );
    if (due && daysBetween(due.date, today) > 7) {
      out.skipped++;
      return;
    }
    const s: Sighting = {
      source: 'calendar',
      title,
      className,
      status: /^COMPLETED$/i.test(e.STATUS?.trim() ?? '') ? 'turned-in' : 'unknown',
      seenAt: ctx.now,
    };
    if (due) s.due = due;
    else out.unread.push(title);
    if (uid) s.key = uid;
    const about = plain((e.DESCRIPTION ?? '').slice(0, 20_000)).replace(/<[^<>]{1,500}>/g, ' ');
    if (about) s.text = about.slice(0, 6000);
    const url = e.URL ?? /https:\/\/\S+/.exec(about)?.[0];
    if (url && /^https:\/\//i.test(url)) s.url = url.trim();
    out.sightings.push(s);
  }
  return out;
}
