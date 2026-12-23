/** Turns saved text back into a list, and refuses anything it does not fully understand. */
import { emptyState, type State } from './model.ts';

export class SaveError extends Error {}

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const isTime = (x: unknown) => typeof x === 'string' && /^\d\d:\d\d$/.test(x);
const isHours = (x: unknown) => isObj(x) && isTime(x.start) && isTime(x.end);

export function parseState(json: string): State {
  let d: unknown;
  try {
    d = JSON.parse(json);
  } catch {
    throw new SaveError('This file is not a Duebird backup, or it is damaged.');
  }
  if (!isObj(d) || typeof d.v !== 'number')
    throw new SaveError('This file is not a Duebird backup.');
  if (d.v !== 1)
    throw new SaveError('This was saved by a newer Duebird. Open the newest version to read it.');
  const base = emptyState();
  const s = isObj(d.settings) ? { ...base.settings, ...d.settings } : null;
  const good =
    s &&
    isHours(s.school) &&
    isObj(s.free) &&
    isHours(s.free.school) &&
    isHours(s.free.off) &&
    Array.isArray(s.daysOff) &&
    Array.isArray(s.schoolDays) &&
    Array.isArray(d.classes) &&
    d.classes.every(
      (c) =>
        isObj(c) &&
        typeof c.id === 'string' &&
        typeof c.name === 'string' &&
        Array.isArray(c.aliases),
    ) &&
    Array.isArray(d.items) &&
    d.items.every(
      (i) =>
        isObj(i) &&
        typeof i.id === 'string' &&
        typeof i.classId === 'string' &&
        typeof i.added === 'number' &&
        isObj(i.marks) &&
        isObj(i.edits) &&
        Array.isArray(i.notes) &&
        Array.isArray(i.sightings) &&
        i.sightings.length > 0 &&
        i.sightings.every(
          (x) =>
            isObj(x) &&
            typeof x.title === 'string' &&
            typeof x.source === 'string' &&
            typeof x.status === 'string' &&
            (x.url === undefined || /^https:\/\//i.test(String(x.url))) &&
            (x.due === undefined || (isObj(x.due) && /^\d{4}-\d\d-\d\d$/.test(String(x.due.date)))),
        ),
    ) &&
    Array.isArray(d.checks) &&
    d.checks.every((c) => isObj(c) && typeof c.at === 'number' && Array.isArray(c.gaps));
  if (!good) throw new SaveError('This backup is damaged, so nothing was changed.');
  return { ...base, ...(d as unknown as State), settings: s as State['settings'] };
}
