import { useEffect, useState } from 'preact/hooks';
import { emptyState, type Item, type State } from '../core/model.ts';
import { parseState, SaveError } from '../core/store.ts';
import { type Wall, wallFromDate } from '../core/time.ts';

const KEY = 'duebird.v1';

let current: State;
/** A sample week lives in memory only and never touches the student's own list. */
let sample: State | null = null;
let undoable: { before: State; rev: number } | null = null;
let broken: string | null = null;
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

function load(): State {
  raw = box.get(KEY);
  return raw ? parseState(raw) : emptyState(localeDayFirst());
}

try {
  current = load();
} catch (e) {
  // Keep the unreadable copy. Nothing is saved over it until the student decides.
  current = emptyState();
  broken = e instanceof SaveError ? e.message : 'This browser does not let Duebird save anything.';
}

export const now = (): Wall => wallFromDate(new Date());
export const isSample = () => sample !== null;
export const problem = () => broken;
export const unreadableCopy = () => (broken ? raw : null);

/** Changes the list. Always works on the newest saved copy, so two open tabs cannot erase each other. */
export function update(fn: (s: State) => State): void {
  if (sample) {
    const before = sample;
    sample = { ...fn(sample), rev: sample.rev + 1 };
    undoable = { before, rev: sample.rev };
    tell();
    return;
  }
  if (broken) return;
  try {
    const base = load();
    const next = { ...fn(base), rev: base.rev + 1 };
    box.set(KEY, JSON.stringify(next));
    undoable = { before: base, rev: next.rev };
    current = next;
  } catch (e) {
    broken =
      e instanceof SaveError
        ? e.message
        : 'Your last change could not be saved. The browser storage is full or switched off. Download a backup now.';
  }
  tell();
}

export function undo(): void {
  const u = undoable;
  if (!u) return;
  update((s) => (s.rev === u.rev ? u.before : s));
  undoable = null;
}

export function changeItem(id: string, fn: (i: Item) => Item): void {
  update((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? fn(i) : i)) }));
}

export function startSample(s: State): void {
  sample = s;
  tell();
}
export function endSample(): void {
  sample = null;
  undoable = null;
  tell();
}

export function replaceAll(s: State): void {
  broken = null;
  box.set(KEY, JSON.stringify(s));
  current = s;
  tell();
}
export function eraseAll(): void {
  box.remove(KEY);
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
    broken = err instanceof Error ? err.message : 'The saved list could not be read.';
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
