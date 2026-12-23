/** A calendar file with one alarm for each deadline. The phone's own calendar does the reminding, so it works with Duebird closed. */
import type { View } from './model.ts';
import { dateOf, sayDue, timeOf, type Wall } from './time.ts';

const esc = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/([,;])/g, '\\$1');

/** Lines are at most 75 bytes, and a character is never cut in half. */
function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  let size = 0;
  for (const c of line) {
    const n = enc.encode(c).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      size = 0;
    }
    cur += c;
    size += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const stamp = (w: Wall) => `${dateOf(w).replaceAll('-', '')}T${timeOf(w).replace(':', '')}00`;

export function calendarFile(views: View[], minutesBefore: number, now: Wall): string {
  const events = views
    .filter((v) => !v.finished && !v.item.letGo && v.deadline !== undefined && v.deadline > now)
    .flatMap((v) => {
      const at = v.deadline ?? now;
      const lines = [
        'BEGIN:VEVENT',
        `UID:${v.id}-${v.item.added}@duebird`,
        `DTSTAMP:${stamp(now)}Z`,
        // No time zone on purpose: homework is due by the clock on the wall.
        `DTSTART:${stamp(at)}`,
        `DTEND:${stamp(at)}`,
        // A marker, not an appointment: it must not block the student's time.
        'TRANSP:TRANSPARENT',
        `SUMMARY:${esc(`Due: ${v.title}`)}`,
        `DESCRIPTION:${esc([v.className, v.due ? `Due ${sayDue(v.due, dateOf(now))}` : '', v.url ?? ''].filter(Boolean).join('\n'))}`,
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${esc(`Due soon: ${v.title}`)}`,
        `TRIGGER:-PT${Math.max(5, Math.round(minutesBefore))}M`,
        'END:VALARM',
        'END:VEVENT',
      ];
      return lines;
    });
  return `${['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Duebird//Homework//EN', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'].map(fold).join('\r\n')}\r\n`;
}
