/**
 * One class's list in a link. The data sits after "#", which browsers do not send to the web host.
 * The chat app that carries the link does see it, so the student sees exactly what is inside first.
 */
import type { Sighting, State, View } from './model.ts';
import { isRealDate, type Wall } from './time.ts';

const MAX_ITEMS = 100;
const MAX_BYTES = 64 * 1024;

interface Wire {
  v: 1;
  c: string;
  i: { t: string; d?: string; h?: string; p?: number; x?: string }[];
}

const toBase64Url = (b: Uint8Array) => {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromBase64Url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function squeeze(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Unpacks at most MAX_BYTES, so a tiny hostile link cannot fill the memory. */
async function unsqueeze(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error('This link holds more than a class list should.');
    }
    parts.push(value);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(await new Blob(parts).arrayBuffer());
}

/** Work worth sharing: still ahead, and from this class. */
export const shareable = (views: View[], classId: string, now: Wall) =>
  views
    .filter(
      (v) =>
        v.classId === classId && !v.item.letGo && (v.deadline === undefined || v.deadline >= now),
    )
    .slice(0, MAX_ITEMS);

export async function packClass(
  className: string,
  views: View[],
  withText = false,
): Promise<string> {
  const wire: Wire = {
    v: 1,
    c: className.slice(0, 80),
    i: views.slice(0, MAX_ITEMS).map((v) => ({
      t: v.title.slice(0, 200),
      ...(v.due ? { d: v.due.date } : {}),
      ...(v.due?.time ? { h: v.due.time } : {}),
      ...(v.points === undefined ? {} : { p: v.points }),
      ...(withText && v.text ? { x: v.text.slice(0, 400) } : {}),
    })),
  };
  return toBase64Url(
    await squeeze(new TextEncoder().encode(JSON.stringify(wire)) as Uint8Array<ArrayBuffer>),
  );
}

const text = (x: unknown, max: number) =>
  typeof x === 'string'
    ? [...x]
        .filter((c) => c === '\n' || c >= ' ')
        .join('')
        .trim()
        .slice(0, max)
    : '';

export async function unpackClass(
  packed: string,
  now: Wall,
): Promise<{ className: string; sightings: Sighting[] }> {
  if (!/^[\w-]{4,60000}$/.test(packed))
    throw new Error('This link is not complete. Ask for it again.');
  let data: unknown;
  try {
    data = JSON.parse(await unsqueeze(fromBase64Url(packed)));
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('This link holds')) throw e;
    throw new Error('This link is damaged. Ask for it again.');
  }
  const w = data as Partial<Wire> | null;
  if (typeof w !== 'object' || w === null || w.v !== 1 || !Array.isArray(w.i)) {
    throw new Error('This link was made by a different version of Duebird.');
  }
  const className = text(w.c, 80);
  const sightings: Sighting[] = [];
  for (const raw of w.i.slice(0, MAX_ITEMS) as unknown[]) {
    if (typeof raw !== 'object' || raw === null) continue;
    const r = raw as Record<string, unknown>;
    const title = text(r.t, 200);
    if (!title) continue;
    const [y = 0, m = 0, d = 0] = /^\d{4}-\d\d-\d\d$/.test(String(r.d))
      ? String(r.d).split('-').map(Number)
      : [];
    const s: Sighting = { source: 'friend', title, className, status: 'open', seenAt: now };
    if (isRealDate(y, m, d) && y > 2000) {
      s.due = {
        date: String(r.d),
        ...(/^([01]\d|2[0-3]):[0-5]\d$/.test(String(r.h)) ? { time: String(r.h) } : {}),
      };
    }
    if (typeof r.p === 'number' && r.p >= 0 && r.p < 10000) s.points = r.p;
    const about = text(r.x, 400);
    if (about) s.text = about;
    sightings.push(s);
  }
  return { className, sightings };
}

/** What a friend's list has that yours does not. */
export function newFrom(before: State, after: State, added: string[]): string[] {
  const had = new Set(before.items.map((i) => i.id));
  return added.filter((id) => !had.has(id) && after.items.some((i) => i.id === id));
}
