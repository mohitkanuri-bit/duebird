import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Quote } from '../core/model.ts';
import { SOURCE_NAME } from '../core/model.ts';
import { isClock, isIsoDate } from '../core/time.ts';
import { lastChange, problem, undo } from './db.ts';

interface Toast {
  text: string;
  /** The change this message is about. */
  change: ReturnType<typeof lastChange>;
}
/** The preview runs inside another app, where links with data and downloads do not work. */
export const PREVIEW = import.meta.env.MODE === 'preview';

let show: ((t: Toast) => void) | null = null;
/** With `canUndo`, the message reports a change to the list, so it stays silent when that was not saved. */
export const toast = (text: string, canUndo = false) => {
  if (canUndo && problem()) return;
  show?.({ text, change: canUndo ? lastChange() : null });
};

/** After the button that had the focus is gone, the headline takes it, not the top of the page. */
export const focusTop = () =>
  requestAnimationFrame(() => {
    if (document.activeElement && document.activeElement !== document.body) return;
    const h = document.querySelector('h1');
    h?.setAttribute('tabindex', '-1');
    h?.focus({ preventScroll: true });
  });

/** Back up to the sky, where a bird is about to leave. */
export const lookUp = () =>
  scrollTo({
    top: 0,
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });

/** A button that has to be pressed twice. */
export function Twice({
  first,
  then,
  onSure,
}: {
  first: string;
  then: string;
  onSure: () => void;
}) {
  const [sure, setSure] = useState(false);
  return (
    <button
      type="button"
      class="plain"
      onBlur={() => setSure(false)}
      onClick={() => {
        if (sure) onSure();
        setSure(!sure);
      }}
    >
      {sure ? then : first}
    </button>
  );
}

/** A date or time box that saves when it is left, not after every key. */
export function Later({
  label,
  type,
  value,
  onSet,
}: {
  label: string;
  type: 'date' | 'time';
  value: string;
  onSet: (v: string) => void;
}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <label>
      {label}
      <input
        type={type}
        value={v}
        {...(type === 'date' ? { min: '2000-01-01', max: '2099-12-31' } : {})}
        onInput={(e) => setV(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={() => {
          if (v === value) return;
          if (v === '' ? type === 'time' : type === 'time' ? isClock(v) : isIsoDate(v)) onSet(v);
          else setV(value);
        }}
      />
    </label>
  );
}

export function Toasts() {
  const [t, set] = useState<Toast | null>(null);
  show = set;
  useEffect(() => {
    if (!t) return;
    const id = setTimeout(() => set(null), t.change ? 8000 : 4500);
    return () => clearTimeout(id);
  }, [t]);
  return (
    <div class="toasts" role="status">
      {t && (
        <div class="toast">
          <span>{t.text}</span>
          {t.change && t.change === lastChange() && (
            <button
              type="button"
              onClick={() => {
                const ok = undo(t.change);
                focusTop();
                set(
                  ok
                    ? null
                    : { text: 'Changed in another tab since, so not undone.', change: null },
                );
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** A finger, not a mouse. Decides which instructions make sense. */
export const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** iPhone and iPad. An iPad calls itself a Mac, but no Mac has a touch screen. */
export const APPLE_TOUCH = TOUCH && /iPhone|iPad|Macintosh/.test(navigator.userAgent);

export async function copy(text: string, said: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    toast(said);
    return true;
  } catch {
    toast('This browser blocked copying. Select the text and copy it yourself.');
    return false;
  }
}

export function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The teacher's own words, with the part that matters marked. */
export function Quoted({ q }: { q: Quote }) {
  return (
    <p class="quoted">
      <q>
        {q.before}
        <mark>{q.quote}</mark>
        {q.after}
      </q>{' '}
      <span class="from">from {SOURCE_NAME[q.source]}</span>
    </p>
  );
}

export function Out({ href, children }: { href: string; children: ComponentChildren }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
