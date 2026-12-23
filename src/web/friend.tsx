import { useEffect, useState } from 'preact/hooks';
import { ingest } from '../core/ingest.ts';
import type { Sighting, State } from '../core/model.ts';
import { unpackClass } from '../core/share.ts';
import { logicalDay, sayDue, type Wall } from '../core/time.ts';
import { update } from './db.ts';
import { toast } from './ui.tsx';

/** A classmate's link: what they have that you don't. */
export function FriendView({
  packed,
  state,
  now,
  onDone,
}: {
  packed: string;
  state: State;
  now: Wall;
  onDone: () => void;
}) {
  const [got, setGot] = useState<{ className: string; sightings: Sighting[] } | null>(null);
  const [error, setError] = useState('');
  const [off, setOff] = useState<Set<number>>(new Set());
  useEffect(() => {
    unpackClass(packed, now).then(setGot, (e: unknown) =>
      setError(e instanceof Error ? e.message : 'This link could not be read.'),
    );
  }, [packed]);

  if (error) {
    return (
      <main class="paper top">
        <h1>That link did not work</h1>
        <p>{error}</p>
        <button type="button" class="soft" onClick={onDone}>
          Go to my list
        </button>
      </main>
    );
  }
  if (!got) return <main class="paper top" />;

  const trial = ingest(state, got.sightings, now);
  const isNew = (s: Sighting) =>
    trial.added.some((id) =>
      trial.state.items.some(
        (i) =>
          i.id === id &&
          i.sightings.some((x) => x.title === s.title && x.due?.date === s.due?.date),
      ),
    );
  const fresh = got.sightings.map((s, i) => ({ s, i })).filter(({ s }) => isNew(s));
  const same = got.sightings.length - fresh.length;
  const name = got.className || 'your class';
  const n = fresh.length;
  return (
    <main class="paper top">
      <h1>
        {n === 0
          ? `You have everything for ${name}`
          : state.items.length
            ? `${n} for ${name} that you don't have`
            : `${n} for ${name}`}
      </h1>
      <p class="meta">
        From a classmate, not from your teacher.
        {same > 0 ? ` ${same} more ${same === 1 ? 'is' : 'are'} already on your list.` : ''}
      </p>
      <ul class="found">
        {fresh.map(({ s, i }) => (
          <li key={i} class={off.has(i) ? 'off' : ''}>
            <input
              type="checkbox"
              aria-label={`Add ${s.title}`}
              checked={!off.has(i)}
              onChange={() => {
                const next = new Set(off);
                if (!next.delete(i)) next.add(i);
                setOff(next);
              }}
            />
            <div>
              <p class="title">{s.title}</p>
              <p class="meta">{s.due ? `Due ${sayDue(s.due, logicalDay(now))}` : 'No date'}</p>
              {s.text && <p class="meta">{s.text}</p>}
            </div>
          </li>
        ))}
      </ul>
      <div class="actions">
        {n > off.size && (
          <button
            type="button"
            class="main"
            onClick={() => {
              const pick = fresh.filter(({ i }) => !off.has(i)).map(({ s }) => s);
              update((x) => ingest(x, pick, now).state);
              toast(`Added ${pick.length}`, true);
              onDone();
            }}
          >
            Add {n - off.size}
          </button>
        )}
        <button type="button" class="plain" onClick={onDone}>
          {n ? 'No thanks' : 'Go to my list'}
        </button>
      </div>
    </main>
  );
}
