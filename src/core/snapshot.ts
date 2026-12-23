/** What the student's own AI app may see, and what it may ask for. */
import { sayUnits } from './fineprint.ts';
import type { State, View } from './model.ts';
import { viewAll } from './model.ts';
import { codeOf } from './ticket.ts';
import { sayDay, sayDue, type Wall } from './time.ts';
import { type Plan, planTonight } from './tonight.ts';

export interface SnapshotWork {
  code: string;
  title: string;
  class: string;
  due: string;
  minutes: number;
  when: 'tonight' | 'late' | 'can wait';
  until?: string;
  instructions?: string;
  parts?: string;
  left?: string[];
  stuck?: string[];
  mixups?: string[];
}

export interface Snapshot {
  verdict: Plan['verdict'];
  freeMinutes: number;
  unsettled: number;
  work: SnapshotWork[];
}

/** A request from the AI. Nothing happens until the student says yes. */
export interface Proposal {
  id: string;
  code: string;
  done: string[];
  note: string;
}

const about = (
  v: View,
  minutes: number,
  when: SnapshotWork['when'],
  today: string,
): SnapshotWork => {
  const left = v.units.filter((u) => v.item.marks[u]?.state !== 'done');
  const stuck = v.units.filter((u) => v.item.marks[u]?.state === 'stuck');
  return {
    code: codeOf(v.item),
    title: v.title,
    class: v.className,
    due: v.due ? sayDue(v.due, today) : 'no date',
    minutes: Math.round(minutes),
    when,
    ...(v.text ? { instructions: v.text.slice(0, 3000) } : {}),
    ...(v.units.length && v.print.unitKind
      ? { parts: sayUnits(v.units.length, v.print.unitKind), left: left.slice(0, 100) }
      : {}),
    ...(stuck.length ? { stuck } : {}),
    ...(v.item.notes.length ? { mixups: v.item.notes } : {}),
  };
};

/** Work and plan only: no grades, no finished work, nothing about where it came from. */
export function snapshotOf(state: State, now: Wall): Snapshot {
  const p = planTonight(state, now);
  return {
    verdict: p.verdict,
    freeMinutes: p.free,
    unsettled: p.reasons.length,
    work: [
      ...p.tonight.map((j) => about(j.view, j.minutes, 'tonight', p.day)),
      ...p.late.map((j) => about(j.view, j.minutes, 'late', p.day)),
      ...p.waiting.map((w) => ({
        ...about(w.view, w.est.left, 'can wait', p.day),
        until: sayDay(w.until, p.day),
      })),
    ].slice(0, 60),
  };
}

const line = (x: unknown, max: number) =>
  typeof x === 'string'
    ? [...x]
        .map((c) => (c < ' ' ? ' ' : c))
        .join('')
        .trim()
        .slice(0, max)
    : '';

/** Trusts nothing that comes back: unknown work and unknown parts are dropped. */
export function readProposals(
  raw: unknown,
  state: State,
  now: Wall,
): (Proposal & { view: View })[] {
  if (!Array.isArray(raw)) return [];
  const views = viewAll(state, now).filter((v) => !v.finished);
  return raw.slice(0, 20).flatMap((r: unknown) => {
    if (typeof r !== 'object' || r === null) return [];
    const p = r as Record<string, unknown>;
    const view = views.find((v) => codeOf(v.item) === p.code);
    const id = line(p.id, 40);
    if (!view || !id) return [];
    const asked = Array.isArray(p.done) ? p.done.map((u) => line(u, 200).replace(/^#/, '')) : [];
    const done = view.units.filter(
      (u) => asked.includes(u) && view.item.marks[u]?.state !== 'done',
    );
    const note = line(p.note, 140);
    return done.length || note ? [{ id, code: String(p.code), done, note, view }] : [];
  });
}
