/** Turns saved text back into a list, and refuses anything it does not fully understand. */
import { emptyState, SOURCE_NAME, type State } from './model.ts';
import { isClock, isIsoDate } from './time.ts';

export class SaveError extends Error {}

type Test = (x: unknown) => boolean;
const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const text: Test = (x) => typeof x === 'string';
const num: Test = (x) => typeof x === 'number' && Number.isFinite(x);
const flag: Test = (x) => typeof x === 'boolean';
const oneOf =
  (...all: string[]): Test =>
  (x) =>
    all.includes(x as string);
const maybe =
  (t: Test): Test =>
  (x) =>
    x === undefined || t(x);
const list =
  (t: Test): Test =>
  (x) =>
    Array.isArray(x) && x.every(t);
const dict =
  (t: Test): Test =>
  (x) =>
    isObj(x) && Object.values(x).every(t);
const shape =
  (fields: Record<string, Test>): Test =>
  (x) =>
    isObj(x) && Object.entries(fields).every(([k, t]) => t(x[k]));

const source = oneOf(...Object.keys(SOURCE_NAME));
const due = shape({ date: isIsoDate, time: maybe(isClock) });
const hours = shape({ start: isClock, end: isClock });

const STATE = shape({
  classes: list(shape({ id: text, name: text, aliases: list(text), retired: maybe(flag) })),
  items: list(
    shape({
      id: text,
      classId: text,
      added: num,
      sightings: (x) =>
        Array.isArray(x) &&
        x.length > 0 &&
        x.every(
          shape({
            source,
            title: text,
            className: text,
            status: oneOf('open', 'missing', 'turned-in', 'graded', 'excused', 'unknown'),
            seenAt: num,
            key: maybe(text),
            due: maybe(due),
            points: maybe(num),
            text: maybe(text),
            url: maybe((u) => /^https:\/\//i.test(String(u))),
          }),
        ),
      marks: dict(shape({ state: oneOf('done', 'stuck'), minutes: maybe(num), note: maybe(text) })),
      fraction: maybe(num),
      finishedAt: maybe(num),
      letGo: maybe(flag),
      noDate: maybe(flag),
      stillOpen: maybe(flag),
      onPaper: maybe(flag),
      edits: shape({
        title: maybe(text),
        due: maybe(due),
        units: maybe(list(text)),
        minutes: maybe(num),
      }),
      notes: list(text),
    }),
  ),
  checks: list(
    shape({ source, scope: text, at: num, by: oneOf('page', 'student'), gaps: list(text) }),
  ),
  pairs: dict(oneOf('different')),
  pace: dict(shape({ n: num, sum: num })),
  settings: shape({
    school: hours,
    free: shape({ school: hours, off: hours }),
    hoursConfirmed: flag,
    schoolDays: list(num),
    daysOff: list(isIsoDate),
    dayFirst: flag,
    campusHost: maybe(text),
    reminderMinutes: num,
  }),
});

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
  const whole = {
    ...base,
    ...d,
    rev: num(d.rev) ? d.rev : 0,
    settings: isObj(d.settings) ? { ...base.settings, ...d.settings } : null,
  };
  if (!STATE(whole)) throw new SaveError('This backup is damaged, so nothing was changed.');
  return whole as unknown as State;
}
