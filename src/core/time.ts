/**
 * Homework is due at a time on the wall, not at an instant. Everything here works in "wall minutes":
 * minutes since 1970 on a clock that never changes for summer time. That keeps sums simple and testable.
 */
export type Wall = number;

export interface Due {
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM, 24 hour. Absent when the teacher gave none. */
  time?: string;
}

export const DAY = 1440;
/** 12:30 am still belongs to the evening before. */
export const DAY_START = 4 * 60;

const pad = (n: number) => String(n).padStart(2, '0');

export function minutesOf(time: string): number {
  const [h = '0', m = '0'] = time.split(':');
  return Number(h) * 60 + Number(m);
}

export function wall(date: string, time = '00:00'): Wall {
  const [y = '1970', m = '1', d = '1'] = date.split('-');
  return Date.UTC(Number(y), Number(m) - 1, Number(d)) / 60000 + minutesOf(time);
}

export function wallFromDate(d: Date): Wall {
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()) / 60000;
}

export function dateOf(w: Wall): string {
  const d = new Date(w * 60000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function timeOf(w: Wall): string {
  const m = ((w % DAY) + DAY) % DAY;
  return `${pad(Math.floor(m / 60))}:${pad(Math.floor(m % 60))}`;
}

export const addDays = (date: string, n: number) => dateOf(wall(date) + n * DAY);
export const daysBetween = (a: string, b: string) => Math.round((wall(b) - wall(a)) / DAY);
/** 0 is Sunday. */
export const weekday = (date: string) => new Date(wall(date) * 60000).getUTCDay();
/** The school day an evening belongs to: before 4 am it is still yesterday. */
export const logicalDay = (now: Wall) => dateOf(now - DAY_START);

export function isRealDate(y: number, m: number, d: number): boolean {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** A real day in this century, written YYYY-MM-DD. Date boxes also produce 0002-01-01 and 20266-10-16. */
export function isIsoDate(x: unknown): x is string {
  const m = typeof x === 'string' ? /^(20\d\d)-(\d\d)-(\d\d)$/.exec(x) : null;
  return Boolean(m && isRealDate(Number(m[1]), Number(m[2]), Number(m[3])));
}
export const isClock = (x: unknown): x is string =>
  typeof x === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x);

export const isoDate = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** A UTC instant such as "2026-01-15T04:59:00.000Z" as wall time in the student's zone. */
export function instantToDue(iso: string, timeZone?: string): Due | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    ...(timeZone ? { timeZone } : {}),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
  };
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function sayTime(time: string): string {
  const m = minutesOf(time);
  const h = Math.floor(m / 60);
  const min = m % 60;
  if (m === 720) return 'noon';
  return `${h % 12 === 0 ? 12 : h % 12}${min ? `:${pad(min)}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}

export function sayDay(date: string, today: string): string {
  const n = daysBetween(today, date);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  const name = DAYS[weekday(date)] ?? '';
  if (n > 1 && n < 7) return name;
  const [y = '', m = '1', d = '1'] = date.split('-');
  const short = `${name.slice(0, 3)} ${MONTHS[Number(m) - 1]} ${Number(d)}`;
  return y === today.slice(0, 4) || Math.abs(n) < 180 ? short : `${short}, ${y}`;
}

export function sayDue(due: Due, today: string): string {
  return due.time ? `${sayDay(due.date, today)}, ${sayTime(due.time)}` : sayDay(due.date, today);
}

export function sayMinutes(min: number): string {
  const m = Math.max(5, Math.round(min / 5) * 5);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}
