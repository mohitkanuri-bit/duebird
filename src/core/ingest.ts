import { alike, findClass, normal, pairKey, sure, words } from './match.ts';
import {
  type Check,
  FEEDS,
  type Item,
  isDone,
  isSettled,
  type Klass,
  type Sighting,
  type State,
} from './model.ts';
import { dateOf, daysBetween, type Wall } from './time.ts';

export interface IngestResult {
  state: State;
  added: string[];
  /** Items another system already had. */
  joined: string[];
  /** Items whose date changed since last time. */
  moved: string[];
  updated: number;
}

/** Ids only need to be unique on this device, and stable in tests. */
function nextId(prefix: string, used: Set<string>): string {
  let n = used.size + 1;
  while (used.has(`${prefix}${n}`)) n++;
  used.add(`${prefix}${n}`);
  return `${prefix}${n}`;
}

export const NO_CLASS = 'No class yet';

/**
 * Finished work may only absorb other work, or be absorbed, when title and date are the same.
 * Anything less would let an old "turned in" hide something that is still to do.
 */
const mayJoin = (i: Item, s: Sighting) =>
  isSettled(i) || isDone(s) ? i.sightings.some((x) => sure(x, s)) : true;

/** Adds what a page said to the list. Never removes work and never changes what the student did. */
export function ingest(
  state: State,
  sightings: Sighting[],
  now: Wall,
  checks: Check[] = [],
): IngestResult {
  const next: State = structuredClone(state);
  const ids = new Set(next.items.map((i) => i.id));
  const classIds = new Set(next.classes.map((c) => c.id));
  const res: IngestResult = { state: next, added: [], joined: [], moved: [], updated: 0 };
  const touched = new Set<string>();

  const classFor = (s: Sighting): Klass => {
    const name = s.className.trim() || NO_CLASS;
    const found = findClass(next.classes, name, s.source);
    if (found) return found;
    const made: Klass = { id: nextId('c', classIds), name, aliases: [] };
    next.classes.push(made);
    return made;
  };

  for (const s of sightings) {
    // The student may have moved it to another class. The same post is still the same post.
    const moved = next.items.find((i) =>
      i.sightings.some(
        (x) =>
          x.source === s.source &&
          FEEDS.includes(s.source) &&
          x.className === s.className &&
          x.key === s.key &&
          x.due?.date === s.due?.date &&
          normal(x.title) === normal(s.title),
      ),
    );
    const klass = next.classes.find((c) => c.id === moved?.classId) ?? classFor(s);
    const mine = next.items.filter(
      (i) => i.classId === klass.id && !touched.has(`${i.id}:${s.source}`),
    );
    const own = findOwn(mine, s, now);
    if (own) {
      const old =
        own.sightings.find((x) => x.source === s.source && x.key === s.key) ??
        own.sightings.find((x) => x.source === s.source);
      if (old) {
        if (old.due && s.due && old.due.date !== s.due.date) res.moved.push(own.id);
        if (s.due && (old.due?.date !== s.due.date || old.due.time !== s.due.time)) {
          // The teacher changed it, so what the student set for the old date no longer holds.
          delete own.edits.due;
          delete own.noDate;
          if (s.due.date >= dateOf(now)) delete own.letGo;
        }
        // A list page carries no instructions; keep the ones a detail page gave earlier.
        Object.assign(old, { ...old, ...s, ...(s.text ? {} : old.text ? { text: old.text } : {}) });
        touched.add(`${own.id}:${s.source}`);
        res.updated++;
        continue;
      }
    }
    const free = mine.filter(
      (i) => !i.sightings.some((x) => x.source === s.source && s.source !== 'hand'),
    );
    const matches = free
      .map((i) => ({
        i,
        l: i.sightings.map((x) => alike(x, s)).toSorted((a, b) => b.score - a.score)[0],
      }))
      .filter((m) => m.l?.verdict === 'same' && mayJoin(m.i, s))
      .toSorted((a, b) => (b.l?.score ?? 0) - (a.l?.score ?? 0));
    const [best, second] = matches;
    // Two equally good homes means we do not know.
    const clear = best && (!second || (best.l?.score ?? 0) - (second.l?.score ?? 0) > 0.05);
    if (best && clear) {
      best.i.sightings.push({ ...s });
      const set = best.i.edits.due;
      if (set && s.due && s.due.date < set.date) delete best.i.edits.due;
      touched.add(`${best.i.id}:${s.source}`);
      res.joined.push(best.i.id);
      continue;
    }
    const item: Item = {
      id: nextId('i', ids),
      classId: klass.id,
      sightings: [{ ...s }],
      added: now,
      marks: {},
      edits: {},
      notes: [],
    };
    // New work in a class the student dropped means the class is not over.
    if (klass.retired && !isDone(s) && s.due && s.due.date >= dateOf(now)) delete klass.retired;
    next.items.push(item);
    touched.add(`${item.id}:${s.source}`);
    res.added.push(item.id);
  }

  for (const c of checks) recordCheck(next, c, now);
  return res;
}

/** The item this same system listed before: by its id, then by title and date, then by title alone. */
function findOwn(items: Item[], s: Sighting, now: Wall): Item | undefined {
  const has = (test: (x: Sighting) => boolean) =>
    items.filter((i) => i.sightings.some((x) => x.source === s.source && test(x)));
  if (s.key) {
    const byKey = has((x) => x.key === s.key)[0];
    if (byKey) return byKey;
  }
  const open = (x: Sighting) => !(x.key && s.key);
  const sameTitle = has((x) => open(x) && normal(x.title) === normal(s.title));
  const sameDate = sameTitle.filter((i) =>
    i.sightings.some((x) => x.source === s.source && x.due?.date === s.due?.date),
  );
  // Typing a finished thing again means there is more of it.
  if (s.source === 'hand') return sameDate.find((i) => !isSettled(i));
  if (sameDate[0]) return sameDate[0];
  // "Warm-up" comes back every week. A new date only means "moved" when the old one is still ahead,
  // close by, and the title says more than one word. Otherwise it is new work, which is the safe mistake.
  const only = sameTitle.length === 1 ? sameTitle[0] : undefined;
  const x = only?.sightings.find((y) => y.source === s.source);
  if (!only || !x || isSettled(only)) return undefined;
  if (!x.due || !s.due) return only;
  // Another system still has the old date. So this is next week's post under last week's title.
  const { date } = s.due;
  const elsewhere = only.sightings.some((y) => y !== x && y.due && y.due.date !== date);
  if (elsewhere && FEEDS.includes(s.source)) return undefined;
  const gap = Math.abs(daysBetween(x.due.date, s.due.date));
  const ahead = x.due.date > dateOf(now);
  return ahead && gap <= 7 && words(s.title).length >= 2 ? only : undefined;
}

export function recordCheck(state: State, check: Check, now: Wall): void {
  if (!FEEDS.includes(check.source) && check.by !== 'student') return;
  const i = state.checks.findIndex((c) => c.source === check.source && c.scope === check.scope);
  const old = state.checks[i];
  if (!old) {
    state.checks.push(check);
    return;
  }
  // A page loaded long before the last check knows less than that check.
  // Unless that check lies in the future: then the clock was wrong, or the student flew west.
  const future = old.at > now + 5;
  if (check.at < old.at - 30 && !future) return;
  // Classroom closes one section when another opens, so two reads close together add up.
  const recent = check.by === 'page' && old.by === 'page' && check.at - old.at <= 30;
  const gaps = recent ? check.gaps.filter((g) => old.gaps.includes(g)) : check.gaps;
  state.checks[i] = { ...check, at: future ? check.at : Math.max(check.at, old.at), gaps };
}

const lastDay = (i: Item) =>
  i.edits.due?.date ?? i.sightings.reduce((d, s) => (s.due && s.due.date > d ? s.due.date : d), '');

/** Two items are one piece of work after all. The first keeps its id. */
export function joinItems(state: State, keep: string, drop: string): State {
  const next = structuredClone(state);
  const a = next.items.find((i) => i.id === keep);
  const b = next.items.find((i) => i.id === drop);
  if (!a || !b || a === b) return state;
  // "Finished" on yesterday's half says nothing about a half that is due later.
  const [dayA, dayB] = [lastDay(a), lastDay(b)];
  const finishedAt =
    a.finishedAt && b.finishedAt
      ? a.finishedAt
      : a.finishedAt && dayA >= dayB
        ? a.finishedAt
        : b.finishedAt && dayB >= dayA
          ? b.finishedAt
          : undefined;
  a.sightings.push(...b.sightings);
  a.marks = { ...b.marks, ...a.marks };
  a.notes = [...a.notes, ...b.notes];
  a.added = Math.min(a.added, b.added);
  a.edits = { ...b.edits, ...a.edits };
  if (b.fraction && b.fraction > (a.fraction ?? 0)) a.fraction = b.fraction;
  if (finishedAt) a.finishedAt = finishedAt;
  else delete a.finishedAt;
  next.items = next.items.filter((i) => i !== b);
  return next;
}

/** Puts one piece of work in a class, by name. Makes the class when it is new. */
export function moveToClass(state: State, id: string, name: string): State {
  const next = structuredClone(state);
  const item = next.items.find((i) => i.id === id);
  if (!item || !name.trim()) return state;
  let klass = findClass(next.classes, name, 'hand');
  if (!klass) {
    klass = {
      id: nextId('c', new Set(next.classes.map((c) => c.id))),
      name: name.trim(),
      aliases: [],
    };
    next.classes.push(klass);
  }
  item.classId = klass.id;
  delete klass.retired;
  return next;
}

export function renameClass(state: State, id: string, name: string): State {
  return {
    ...state,
    classes: state.classes.map((k) =>
      k.id === id
        ? {
            ...k,
            name,
            // Work without a class is not all from the class this one became.
            aliases: k.name === NO_CLASS ? k.aliases : [...new Set([...k.aliases, k.name])],
          }
        : k,
    ),
  };
}

export function keepApart(state: State, a: string, b: string): State {
  return { ...state, pairs: { ...state.pairs, [pairKey(a, b)]: 'different' } };
}

/** Undo a join: each system's version becomes its own item again. */
export function splitItem(state: State, id: string): State {
  const next = structuredClone(state);
  const item = next.items.find((i) => i.id === id);
  if (!item || item.sightings.length < 2) return state;
  const ids = new Set(next.items.map((i) => i.id));
  const [, ...rest] = item.sightings;
  item.sightings = item.sightings.slice(0, 1);
  const made = rest.map((s) => ({
    id: nextId('i', ids),
    classId: item.classId,
    sightings: [s],
    added: item.added,
    marks: {},
    edits: {},
    notes: [],
  }));
  next.items.push(...made);
  for (const [i, x] of [item, ...made].entries()) {
    for (const y of [item, ...made].slice(i + 1)) next.pairs[pairKey(x.id, y.id)] = 'different';
  }
  return next;
}

export function joinClasses(state: State, keep: string, drop: string): State {
  const next = structuredClone(state);
  const a = next.classes.find((c) => c.id === keep);
  const b = next.classes.find((c) => c.id === drop);
  if (!a || !b || a === b) return state;
  a.aliases = [...new Set([...a.aliases, b.name, ...b.aliases])];
  // Two names, one class, and one of them is still taught.
  if (!a.retired || !b.retired) delete a.retired;
  next.classes = next.classes.filter((c) => c !== b);
  const moving = next.items.filter((i) => i.classId === drop);
  next.items = next.items.filter((i) => i.classId !== drop);
  for (const c of next.checks) if (c.scope === drop) c.scope = keep;
  // Bring each item over, joining the ones that are clearly the same work.
  for (const item of moving) {
    item.classId = keep;
    const twins = next.items.filter(
      (i) =>
        i.classId === keep &&
        !i.sightings.some((x) => item.sightings.some((y) => x.source === y.source)) &&
        i.sightings.some((x) => item.sightings.some((y) => alike(x, y).verdict === 'same')) &&
        item.sightings.some((y) => mayJoin(i, y)) &&
        (!isSettled(item) || i.sightings.some((x) => mayJoin(item, x))),
    );
    next.items.push(item);
    const twin = twins.length === 1 ? twins[0] : undefined;
    if (twin) {
      const merged = joinItems(next, twin.id, item.id);
      next.items = merged.items;
    }
  }
  return next;
}
