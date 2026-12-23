import { useEffect, useState } from 'preact/hooks';
import { emptyState, type Item, type State } from '../core/model.ts';
import { parseState, SaveError } from '../core/store.ts';
import { type Wall, wallFromDate } from '../core/time.ts';

const KEY = 'duebird.v1';

let current: State;
/** A sample week lives in memory only and never touches the student's own list. */
let sample: State | null = null;
let undoable: { before: State; rev: number } | null = null;
/** `lost` means the saved copy cannot be read. Otherwise only the last change was not saved. */
let broken: { text: string; lost: boolean } | null = null;
let raw: string | null = null;
const listeners = new Set<() => void>();
const tell = () => {
  for (const l of listeners) l();
};

/** Most of the world writes the day first; ask the device. */
function localeDayFirst(): boolean {
  const parts = new Intl.DateTimeFormat(navigator.language).formatToParts(new Date(2026, 11, 24));
  return parts.findIndex((p) => p.type === 'day') < parts.findIndex((p) => p.type === 'month');
}

/** Some browsers switch storage off, in private windows or inside other apps. Then the list lives in memory. */
const memory = new Map<string, string>();
function works(): boolean {
  try {
    localStorage.setItem('duebird.test', '1');
    localStorage.removeItem('duebird.test');
    return true;
  } catch {
    return false;
  }
}
export const canSave = works();
export const box = {
  get: (k: string) => (canSave ? localStorage.getItem(k) : (memory.get(k) ?? null)),
  set: (k: string, v: string) => {
    if (canSave) localStorage.setItem(k, v);
    else memory.set(k, v);
  },
  remove: (k: string) => {
    if (canSave) localStorage.removeItem(k);
    else memory.delete(k);
  },
};

/** Small things beside the list, such as a running timer. The sample's never mix with the student's. */
const sampleNotes = new Map<string, string>();
export const notes = {
  get: (k: string) => (sample ? (sampleNotes.get(k) ?? null) : box.get(k)),
  set: (k: string, v: string) => {
    if (sample) sampleNotes.set(k, v);
    else box.set(k, v);
  },
  remove: (k: string) => {
    if (sample) sampleNotes.delete(k);
    else box.remove(k);
  },
};

function load(): State {
  raw = box.get(KEY);
  return raw ? parseState(raw) : emptyState(localeDayFirst());
}

try {
  current = load();
} catch (e) {
  // Keep the unreadable copy. Nothing is saved over it until the student decides.
  current = emptyState();
  broken = {
    text: e instanceof SaveError ? 'Your saved list could not be read.' : String(e),
    lost: true,
  };
}

export const now = (): Wall => wallFromDate(new Date());
export const savedText = () => box.get(KEY);
export const isSample = () => sample !== null;
export const problem = () => broken;
export const unreadableCopy = () => (broken?.lost ? raw : null);
/** The last change, to undo exactly that one. */
export const lastChange = () => undoable;

/** Changes the list. Always works on the newest saved copy, so two open tabs cannot erase each other. */
export function update(fn: (s: State) => State): boolean {
  if (sample) {
    const before = sample;
    sample = { ...fn(sample), rev: sample.rev + 1 };
    undoable = { before, rev: sample.rev };
    tell();
    return true;
  }
  if (broken?.lost) return false;
  try {
    const base = load();
    const text = JSON.stringify({ ...fn(base), rev: base.rev + 1 });
    // Read it back first: a list that cannot be opened again must never be saved.
    const next = parseState(text);
    box.set(KEY, text);
    broken = null;
    undoable = { before: base, rev: next.rev };
    current = next;
  } catch (e) {
    undoable = null;
    broken = {
      text:
        e instanceof SaveError
          ? 'That change did not make sense, so it was not saved. Your list is as it was.'
          : 'Your last change could not be saved, because the browser storage is full. Your list is as it was. Save a backup under Me.',
      lost: false,
    };
    tell();
    return false;
  }
  tell();
  return true;
}

/** Takes back one change. False when something else changed since, here or in another tab. */
export function undo(u: ReturnType<typeof lastChange>): boolean {
  if (!u || u !== undoable) return false;
  let same = false;
  update((s) => {
    same = s.rev === u.rev;
    return same ? u.before : s;
  });
  undoable = null;
  return same;
}

export function changeItem(id: string, fn: (i: Item) => Item): boolean {
  return update((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? fn(i) : i)) }));
}

export function startSample(s: State): void {
  sampleNotes.clear();
  sample = s;
  tell();
}
export function endSample(): void {
  sample = null;
  undoable = null;
  tell();
}

/** A restored backup is one change like any other, so it can be undone. */
export function replaceAll(s: State): boolean {
  if (!broken?.lost) return update(() => s);
  box.set(KEY, JSON.stringify(s));
  broken = null;
  current = s;
  tell();
  return true;
}
export function eraseAll(): void {
  for (const k of [KEY, 'duebird.connect', 'duebird.timer']) box.remove(k);
  undoable = null;
  broken = null;
  current = emptyState(localeDayFirst());
  tell();
}

addEventListener('storage', (e) => {
  if (e.key !== KEY && e.key !== null) return;
  try {
    current = load();
    broken = null;
  } catch (err) {
    broken = {
      text: err instanceof SaveError ? 'Your saved list could not be read.' : String(err),
      lost: true,
    };
  }
  tell();
});

/** The list and the clock. Redraws on every change and twice a minute. */
export function useDb(): { state: State; now: Wall } {
  const [, redraw] = useState(0);
  useEffect(() => {
    const go = () => redraw((n) => n + 1);
    listeners.add(go);
    const t = setInterval(go, 30_000);
    document.addEventListener('visibilitychange', go);
    return () => {
      listeners.delete(go);
      clearInterval(t);
      document.removeEventListener('visibilitychange', go);
    };
  }, []);
  return { state: sample ?? current, now: now() };
}
