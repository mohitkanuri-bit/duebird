/**
 * What must be done tonight, what can wait and until when, and whether it is honest to say "you're clear".
 * The rule leans one way on purpose: a wrong "clear" costs a student far more than a wrong "not yet".
 */
import { type Estimate, estimate } from './estimate.ts';
import { classQuestions, openQuestions } from './match.ts';
import {
  type Check,
  FEEDS,
  type Item,
  type Klass,
  notTurnedIn,
  type Settings,
  type SourceId,
  type State,
  type View,
  viewAll,
} from './model.ts';
import { addDays, DAY, dateOf, logicalDay, minutesOf, type Wall, wall, weekday } from './time.ts';

const FUTURE_SHARE = 0.75;
const PART = 45;
const BIG = 60;
const PACE_DEBT = 20;
const CRUMB = 5;
const HORIZON = 120;

export interface Job {
  view: View;
  est: Estimate;
  /** Minutes of it that belong to tonight. */
  minutes: number;
  why: 'due' | 'no-room' | 'pace';
}

export interface Waiting {
  view: View;
  est: Estimate;
  /** The day it has to be picked up again. */
  until: string;
}

export type Reason =
  | { kind: 'nothing-read' }
  | { kind: 'hours' }
  | { kind: 'stale'; source: SourceId; at: Wall | null; classIds: string[] }
  | { kind: 'gaps'; source: SourceId; scope: string; gaps: string[] }
  | { kind: 'your-word'; classIds: string[] }
  | { kind: 'undated'; views: View[] }
  | { kind: 'unsaid'; views: View[] }
  | { kind: 'conflict'; view: View }
  | { kind: 'same'; a: Item; b: Item }
  | { kind: 'same-class'; a: Klass; b: Klass };

export interface Plan {
  verdict: 'tonight' | 'almost' | 'clear';
  day: string;
  tonight: Job[];
  late: Job[];
  waiting: Waiting[];
  reasons: Reason[];
  /** Minutes still free tonight, and minutes needed. */
  free: number;
  need: number;
  /** Minutes that do not fit. */
  over: number;
  window: { start: Wall; end: Wall };
}

export const isSchoolDay = (date: string, s: Settings) =>
  s.schoolDays.includes(weekday(date)) && !s.daysOff.includes(date);

export function windowOf(date: string, s: Settings): { start: Wall; end: Wall } {
  const h = isSchoolDay(date, s) ? s.free.school : s.free.off;
  const start = wall(date, h.start);
  let end = wall(date, h.end);
  // "until 1 am" runs past midnight
  if (end <= start) end = minutesOf(h.end) <= 4 * 60 ? end + DAY : start;
  return { start, end };
}

export function lastSchoolEnd(now: Wall, s: Settings): Wall {
  for (let i = 0; i < 400; i++) {
    const date = addDays(dateOf(now), -i);
    const end = wall(date, s.school.end);
    if (end <= now && isSchoolDay(date, s)) return end;
  }
  return now - DAY;
}

/** Read since school last ended, and within the last day. */
export const isFresh = (c: Check, now: Wall, s: Settings) =>
  c.at >= lastSchoolEnd(now, s) && now - c.at <= DAY && c.at <= now + 5;

function checkReasons(state: State, views: View[], now: Wall): Reason[] {
  const s = state.settings;
  const out: Reason[] = [];
  const fresh = state.checks.filter((c) => isFresh(c, now, s));
  if (!state.checks.length) return [{ kind: 'nothing-read' }];

  const live = state.classes.filter((c) => !c.retired);
  const seenIn = new Map<string, Set<SourceId>>(live.map((c) => [c.id, new Set()]));
  for (const v of views)
    for (const src of v.sources) if (FEEDS.includes(src)) seenIn.get(v.classId)?.add(src);
  for (const c of state.checks)
    if (c.scope !== 'all' && FEEDS.includes(c.source)) seenIn.get(c.scope)?.add(c.source);

  const everything = fresh.some((c) => c.source === 'hand' && c.scope === 'all');
  if (!everything) {
    for (const source of FEEDS) {
      const ofSource = state.checks.filter((c) => c.source === source);
      const users = live.filter((c) => seenIn.get(c.id)?.has(source)).map((c) => c.id);
      if (!ofSource.length && !users.length) continue;
      if (fresh.some((c) => c.source === source && c.scope === 'all')) continue;
      const open = users.filter((id) => !fresh.some((c) => c.source === source && c.scope === id));
      const hadAll = ofSource.some((c) => c.scope === 'all');
      if (open.length || hadAll) {
        const last = ofSource.reduce<Wall | null>(
          (a, c) => (a === null || c.at > a ? c.at : a),
          null,
        );
        out.push({ kind: 'stale', source, at: last, classIds: open });
      }
    }
    const alone = live.filter(
      (c) => !seenIn.get(c.id)?.size && !fresh.some((x) => x.source === 'hand' && x.scope === c.id),
    );
    if (alone.length) out.push({ kind: 'your-word', classIds: alone.map((c) => c.id) });
    for (const c of fresh)
      if (c.gaps.length) out.push({ kind: 'gaps', source: c.source, scope: c.scope, gaps: c.gaps });
  }
  return out;
}

export function planTonight(state: State, now: Wall): Plan {
  const s = state.settings;
  const day = logicalDay(now);
  const views = viewAll(state, now);
  const win = windowOf(day, s);
  const start = Math.max(now, win.start);
  const free = Math.max(0, win.end - start);
  const nextStart = windowOf(addDays(day, 1), s).start;
  const endOfTonight = Math.max(win.end, now);

  const open = views.filter((v) => !v.finished && !v.item.letGo);
  const unsaid = open.filter((v) => v.unsaid);
  const todo = open.filter((v) => !v.unsaid);
  const dated = todo.flatMap((v) =>
    v.deadline === undefined ? [] : [{ v, deadline: v.deadline }],
  );
  const late: Job[] = [];
  const tonight: Job[] = [];
  const later: { v: View; deadline: Wall; est: Estimate }[] = [];

  for (const { v, deadline } of dated) {
    const est = estimate(v, state);
    if (deadline < now) late.push({ view: v, est, minutes: est.left, why: 'due' });
    else if (deadline <= nextStart) tonight.push({ view: v, est, minutes: est.left, why: 'due' });
    else later.push({ v, deadline, est });
  }

  // Latest deadline first, each on the latest days that still have room.
  // Each day fills from its end backwards; `room` is how far it is still empty.
  const rooms = new Map<string, number>();
  const waiting: Waiting[] = [];
  for (const { v, deadline, est } of later.toSorted((a, b) => b.deadline - a.deadline)) {
    let left = est.left;
    let first: string | undefined;
    let date = dateOf(deadline);
    const far = addDays(day, HORIZON);
    if (date > far) date = far;
    for (; date > day && left > 0; date = addDays(date, -1)) {
      const w = windowOf(date, s);
      const before = FUTURE_SHARE * Math.max(0, Math.min(w.end, deadline) - w.start);
      const room = Math.min(rooms.get(date) ?? Number.POSITIVE_INFINITY, before);
      const put = Math.min(room, left);
      if (put <= 0) continue;
      rooms.set(date, room - put);
      left -= put;
      first = date;
    }
    // Big work is walked towards the deadline, not left for the last safe day.
    const debtAt = (at: Wall) => {
      const share = Math.min(
        1,
        Math.max(0, (at - v.item.added) / Math.max(1, deadline - v.item.added)),
      );
      return (share - est.done) * est.total;
    };
    let minutes = left >= CRUMB ? left : 0;
    let why: Job['why'] = 'no-room';
    if (est.total > BIG) {
      const soon = deadline - now <= 2 * DAY;
      const debt = debtAt(endOfTonight);
      const floor = soon ? 1 : PACE_DEBT;
      if (debt >= floor && minutes < Math.min(PART, debt)) {
        minutes = Math.min(PART, est.left, Math.max(PACE_DEBT, debt));
        why = 'pace';
      }
    }
    if (minutes > 0) {
      tonight.push({ view: v, est, minutes, why });
      continue;
    }
    let until = first ?? dateOf(deadline);
    if (est.total > BIG) {
      for (let d = addDays(day, 1); d < until; d = addDays(d, 1)) {
        if (debtAt(windowOf(d, s).end) >= PACE_DEBT) {
          until = d;
          break;
        }
      }
    }
    waiting.push({ view: v, est, until });
  }

  const byDeadline = (a: { view: View }, b: { view: View }) =>
    (a.view.deadline ?? 0) - (b.view.deadline ?? 0);
  tonight.sort(byDeadline);
  late.sort((a, b) => byDeadline(b, a));
  waiting.sort((a, b) => a.until.localeCompare(b.until) || byDeadline(a, b));

  const reasons: Reason[] = checkReasons(state, views, now);
  const undated = todo.filter((v) => v.deadline === undefined && !v.item.noDate);
  if (undated.length) reasons.push({ kind: 'undated', views: undated });
  if (unsaid.length) reasons.push({ kind: 'unsaid', views: unsaid });
  for (const v of views)
    if (v.conflict && !v.item.letGo) {
      // One tap saves the whole grade, so this comes before anything else.
      const at = notTurnedIn(v) ? 0 : reasons.length;
      reasons.splice(at, 0, { kind: 'conflict', view: v });
    }
  for (const [a, b] of openQuestions(state)) reasons.push({ kind: 'same', a, b });
  for (const [a, b] of classQuestions(state)) reasons.push({ kind: 'same-class', a, b });
  if (!s.hoursConfirmed) reasons.push({ kind: 'hours' });

  const need = tonight.reduce((n, j) => n + j.minutes, 0);
  return {
    verdict: tonight.length || late.length ? 'tonight' : reasons.length ? 'almost' : 'clear',
    day,
    tonight,
    late,
    waiting,
    reasons,
    free,
    need,
    over: Math.max(0, need - free),
    window: win,
  };
}
