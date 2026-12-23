import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Quote } from '../core/model.ts';
import { SOURCE_NAME } from '../core/model.ts';
import { undo } from './db.ts';

interface Toast {
  text: string;
  undo: boolean;
}
/** The preview runs inside another app, where links with data and downloads do not work. */
export const PREVIEW = import.meta.env.MODE === 'preview';

let show: ((t: Toast) => void) | null = null;
export const toast = (text: string, canUndo = false) => show?.({ text, undo: canUndo });

export function Toasts() {
  const [t, set] = useState<Toast | null>(null);
  show = set;
  useEffect(() => {
    if (!t) return;
    const id = setTimeout(() => set(null), t.undo ? 8000 : 4500);
    return () => clearTimeout(id);
  }, [t]);
  return (
    <div class="toasts" role="status">
      {t && (
        <div class="toast">
          <span>{t.text}</span>
          {t.undo && (
            <button
              type="button"
              onClick={() => {
                undo();
                set(null);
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
