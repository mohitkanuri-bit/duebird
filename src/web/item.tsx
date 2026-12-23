import { useEffect, useRef, useState } from 'preact/hooks';
import { paceKey, unitPace } from '../core/estimate.ts';
import { findingsOf, noteToTeacher } from '../core/findings.ts';
import { sayUnits } from '../core/fineprint.ts';
import { moveToClass, splitItem } from '../core/ingest.ts';
import { placesFor, topicOf } from '../core/learn.ts';
import { type Mark, SOURCE_NAME, type State, type View } from '../core/model.ts';
import { readsInOrder, scout } from '../core/three.ts';
import { type Ask, codeOf, makeTicket, readAnswer } from '../core/ticket.ts';
import { sayMinutes, type Wall } from '../core/time.ts';
import { changeItem, now as clock, notes, update } from './db.ts';
import { copy, focusTop, Later, Out, Quoted, toast } from './ui.tsx';

const TIMER = 'duebird.timer';
interface Running {
  id: string;
  unit: string;
  since: number;
}
const readTimer = (): Running | null => {
  try {
    return JSON.parse(notes.get(TIMER) ?? 'null') as Running | null;
  } catch {
    return null;
  }
};

/** Times outside this range are a forgotten timer or a mis-tap, not work. */
const plausible = (minutes: number) => minutes >= 0.15 && minutes <= 90;

export function markUnit(view: View, unit: string, mark: Mark | null): void {
  const kind = view.print.unitKind;
  update((s) => {
    const next = structuredClone(s);
    const item = next.items.find((i) => i.id === view.id);
    if (!item) return s;
    if (mark) item.marks[unit] = mark;
    else delete item.marks[unit];
    if (mark?.state === 'done' && mark.minutes && kind) {
      const key = paceKey(view.classId, kind);
      const p = next.pace[key] ?? { n: 0, sum: 0 };
      next.pace[key] = { n: p.n + 1, sum: p.sum + mark.minutes };
    }
    return next;
  });
}

export function finish(view: View): void {
  changeItem(view.id, (i) => ({ ...i, finishedAt: clock() }));
  toast(`Handed in: ${view.title}`, true);
  focusTop();
}

export function ItemSheet({
  view,
  state,
  now,
  editing = false,
}: {
  view: View;
  state: State;
  now: Wall;
  editing?: boolean;
}) {
  const [help, setHelp] = useState(false);
  const [edit, setEdit] = useState(editing);
  const findings = findingsOf(view, state, now);
  return (
    <div class="sheet">
      {findings.map((f) => (
        <div class="finding" key={f.kind + f.text}>
          <p>{f.text}</p>
          {f.quote && <Quoted q={f.quote} />}
          {f.kind === 'conflict' && view.conflict?.missing.status === 'missing' && (
            <button
              type="button"
              class="soft"
              onClick={() =>
                copy(noteToTeacher(view, now), 'Note copied. Check your file before you send it.')
              }
            >
              Copy a note to the teacher
            </button>
          )}
        </div>
      ))}
      {!view.finished &&
        (view.units.length ? <Units view={view} state={state} /> : <Slider view={view} />)}
      {view.text && (
        <details class="teacher">
          <summary>What the teacher wrote</summary>
          <p>{view.text}</p>
        </details>
      )}
      {view.item.notes.length > 0 && (
        <div class="mixups">
          <p>Watch out for:</p>
          <ul>
            {view.item.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      )}
      <div class="actions">
        {view.finished ? (
          view.item.finishedAt && (
            <button
              type="button"
              class="soft"
              onClick={() => changeItem(view.id, ({ finishedAt: _, ...i }) => i)}
            >
              Not handed in after all
            </button>
          )
        ) : (
          <button type="button" class="main" onClick={() => finish(view)}>
            Handed in
          </button>
        )}
        <button type="button" class="soft" aria-expanded={help} onClick={() => setHelp(!help)}>
          Help me learn it
        </button>
        {view.url && <Out href={view.url}>Open the assignment</Out>}
        <button type="button" class="plain" aria-expanded={edit} onClick={() => setEdit(!edit)}>
          Change
        </button>
      </div>
      {help && <Help view={view} />}
      {edit && <Edit view={view} state={state} />}
    </div>
  );
}

function Units({ view, state }: { view: View; state: State }) {
  const kind = view.print.unitKind ?? 'step';
  const pace = unitPace(state, view.classId, kind).minutes;
  const inOrder = readsInOrder(kind);
  const s = scout(view.units, view.item.marks, pace, inOrder);
  const [timer, setTimer] = useState<Running | null>(() => readTimer());
  const [stuckMode, setStuckMode] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const mine = timer?.id === view.id ? timer : null;
  const done = view.units.filter((u) => view.item.marks[u]?.state === 'done').length;
  const long = kind === 'step';

  const run = (t: Running | null) => {
    if (t) notes.set(TIMER, JSON.stringify(t));
    else notes.remove(TIMER);
    setTimer(t);
    // The pressed button is replaced by the next one, so the focus moves along.
    requestAnimationFrame(() => box.current?.querySelector('button')?.focus());
  };
  const next = (after?: string): string | null => {
    if (s.next !== null) {
      const u = view.units[s.next];
      if (u && u !== after) return u;
    }
    const locked = new Set(s.stuck.flatMap((b) => b.units));
    return (
      view.units.find(
        (u) => u !== after && view.item.marks[u]?.state !== 'done' && !locked.has(u),
      ) ?? null
    );
  };
  const answer = (state: Mark['state']) => {
    if (!mine) return;
    const minutes = (Date.now() - mine.since) / 60000;
    markUnit(view, mine.unit, {
      state,
      ...(state === 'done' && plausible(minutes) ? { minutes } : {}),
    });
    run(null);
  };
  const tap = (u: string) => {
    const m = view.item.marks[u];
    const want = stuckMode ? 'stuck' : 'done';
    markUnit(view, u, m?.state === want ? null : { state: want });
  };
  const upNext = next();
  const scouting = view.units.length >= 3 && s.tried < s.blocks.length && !long;
  const name = (u: string) => (/^[\d.]+[a-z′]?$/.test(u) ? `#${u}` : u);

  return (
    <div class="units">
      <p class="count">
        {done} of {sayUnits(view.units.length, kind)} done
      </p>
      {!long && upNext && (
        <div class="scout" ref={box}>
          {mine ? (
            <>
              <p class="doing">
                Working on {name(mine.unit)} <Clock since={mine.since} />
              </p>
              <div class="actions">
                <button type="button" class="go" onClick={() => answer('done')}>
                  Got it
                </button>
                <button type="button" class="soft" onClick={() => answer('stuck')}>
                  I'm stuck
                </button>
                <button type="button" class="plain" onClick={() => run(null)}>
                  Stop the clock
                </button>
              </div>
            </>
          ) : (
            <>
              <p>
                {scouting
                  ? inOrder
                    ? 'Time the first one. Then you know how long the rest takes.'
                    : s.tried === 0
                      ? 'Try three spread over the whole thing first. Then you know how long it takes and where it gets hard.'
                      : `${3 - s.tried} more to try, then you know.`
                  : result(s, kind)}
              </p>
              <button
                type="button"
                class="go"
                onClick={() => run({ id: view.id, unit: upNext, since: Date.now() })}
              >
                {scouting ? `Try ${name(upNext)}` : `Next: ${name(upNext)}`}
              </button>
            </>
          )}
        </div>
      )}
      {!long && !upNext && s.stuck.length > 0 && <p>{result(s, kind)}</p>}
      <div class={long ? 'grid long' : 'grid'}>
        {view.units.map((u, i) => {
          const m = view.item.marks[u];
          const lock = !m && s.stuck.some((b) => b.units.includes(u));
          return (
            <button
              type="button"
              key={u}
              class={`unit ${m?.state ?? ''} ${lock ? 'locked' : ''} ${scouting && s.next === i ? 'pick' : ''}`}
              aria-pressed={m?.state === 'done'}
              aria-label={`${name(u)}${m ? `, ${m.state}` : lock ? ', behind where you are stuck' : ''}`}
              onClick={() => tap(u)}
            >
              {long ? u : u.replace(/^(p\.|page|slide|Ch\.|chapter) /, '')}
            </button>
          );
        })}
      </div>
      <label class="switch">
        <input
          type="checkbox"
          checked={stuckMode}
          onChange={(e) => setStuckMode(e.currentTarget.checked)}
        />
        Tapping marks the ones I'm stuck on
      </label>
    </div>
  );
}

function result(s: ReturnType<typeof scout>, kind: Parameters<typeof sayUnits>[1]): string {
  const [first] = s.stuck;
  const ready = s.ready.units
    ? `${sayUnits(s.ready.units, kind)} you can do now, about ${sayMinutes(s.ready.minutes)}.`
    : '';
  if (!first) return ready || 'All done. Hand it in.';
  const wait = `${sayUnits(first.units.length, kind)} ${first.units.length === 1 ? 'waits' : 'wait'} behind one thing you're stuck on.`;
  return `${ready} ${wait}`.trim();
}

function Clock({ since }: { since: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
  return (
    <span class="clock" role="timer">
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}
    </span>
  );
}

function Slider({ view }: { view: View }) {
  const f = Math.round((view.item.fraction ?? 0) * 100);
  return (
    <label class="slider">
      <span>
        {f === 0 ? 'Not started' : f === 100 ? 'All done, not handed in yet' : `About ${f}% done`}
      </span>
      <input
        type="range"
        min="0"
        max="100"
        step="10"
        value={f}
        onChange={(e) => {
          const fraction = Number(e.currentTarget.value) / 100;
          changeItem(view.id, (i) => ({ ...i, fraction }));
        }}
      />
    </label>
  );
}

function Help({ view }: { view: View }) {
  const [topic, setTopic] = useState(topicOf(view));
  const [note, setNote] = useState('');
  const [back, setBack] = useState('');
  const stuck = Object.values(view.item.marks).some((m) => m.state === 'stuck');
  const [ask, setAsk] = useState<Ask>(
    stuck
      ? 'stuck'
      : view.print.kind === 'quiz'
        ? 'quiz'
        : view.print.kind === 'write' || view.print.kind === 'project'
          ? 'plan'
          : 'stuck',
  );
  const places = placesFor(view, topic);
  const take = () => {
    const a = readAnswer(back);
    if (!a) {
      toast('No Duebird line in that. It starts with DUEBIRD and is the last line of the chat.');
      return;
    }
    if (a.code !== codeOf(view.item)) {
      toast('That answer belongs to a different assignment.');
      return;
    }
    changeItem(view.id, (i) => ({
      ...i,
      notes: a.note ? [...new Set([...i.notes, a.note])] : i.notes,
    }));
    setBack('');
    toast(
      a.ready
        ? 'Noted. Now do one alone to prove it.'
        : 'Noted. Try another round, or ask your teacher.',
      true,
    );
  };
  return (
    <div class="help">
      <section>
        <h3>Places to learn it</h3>
        <label>
          Topic
          <input
            type="text"
            value={topic}
            placeholder="For example: moles to grams"
            onInput={(e) => setTopic(e.currentTarget.value)}
          />
        </label>
        {places.length > 0 && (
          <ul class="places">
            {places.map((p) => (
              <li key={p.name}>
                <Out href={p.url}>{p.name}</Out> {p.what}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h3>Use your own AI as a tutor</h3>
        <p>
          Works with any AI chat, free ones too. It is told to teach you, not to do it for you.
          Check that your school allows it.
        </p>
        <div class="pick-one" role="radiogroup" aria-label="What should it do">
          {(
            [
              ['stuck', "Teach me what I'm stuck on"],
              ['quiz', 'Quiz me'],
              ['plan', 'Help me plan it'],
            ] as const
          ).map(([k, label]) => (
            <label key={k}>
              <input
                type="radio"
                name={`ask-${view.id}`}
                checked={ask === k}
                onChange={() => setAsk(k)}
              />
              {label}
            </label>
          ))}
        </div>
        <label>
          What confuses you? (optional)
          <input type="text" value={note} onInput={(e) => setNote(e.currentTarget.value)} />
        </label>
        <button
          type="button"
          class="soft"
          onClick={() => copy(makeTicket(view, ask, note), 'Copied. Paste it into your AI chat.')}
        >
          Copy for my AI
        </button>
        <label>
          When you're done, paste its last line here
          <input
            type="text"
            value={back}
            placeholder={`DUEBIRD ${codeOf(view.item)} | ready | ...`}
            onInput={(e) => setBack(e.currentTarget.value)}
          />
        </label>
        {back && (
          <button type="button" class="soft" onClick={take}>
            Save what I learned
          </button>
        )}
      </section>
    </div>
  );
}

function Edit({ view, state }: { view: View; state: State }) {
  const [fresh, setFresh] = useState(false);
  const set = (edits: State['items'][number]['edits']) =>
    changeItem(view.id, (i) => ({ ...i, edits: { ...i.edits, ...edits } }));
  return (
    <div class="edit">
      <label>
        Name
        <input
          type="text"
          value={view.title}
          onChange={(e) =>
            e.currentTarget.value.trim() && set({ title: e.currentTarget.value.trim() })
          }
        />
      </label>
      <label>
        Class
        <select
          value={fresh ? '+' : view.classId}
          onChange={(e) => {
            const classId = e.currentTarget.value;
            setFresh(classId === '+');
            if (classId !== '+') changeItem(view.id, (i) => ({ ...i, classId }));
          }}
        >
          {state.classes
            .filter((c) => !c.retired || c.id === view.classId)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          <option value="+">Another class...</option>
        </select>
      </label>
      {fresh && (
        <label>
          Name of the class
          <input
            type="text"
            onChange={(e) => {
              const name = e.currentTarget.value;
              update((s) => moveToClass(s, view.id, name));
              setFresh(false);
            }}
          />
        </label>
      )}
      <div class="pair">
        <Later
          label="Due"
          type="date"
          value={view.due?.date ?? ''}
          onSet={(date) =>
            set({ due: { date, ...(view.due?.time ? { time: view.due.time } : {}) } })
          }
        />
        <Later
          label="Time"
          type="time"
          value={view.due?.time ?? ''}
          onSet={(time) =>
            view.due && set({ due: { date: view.due.date, ...(time ? { time } : {}) } })
          }
        />
        <label>
          Minutes in total
          <input
            type="number"
            min="5"
            max="3000"
            step="5"
            inputMode="numeric"
            value={view.item.edits.minutes ?? ''}
            placeholder="We guess"
            onChange={(e) => {
              const minutes = Number(e.currentTarget.value);
              changeItem(view.id, (i) => {
                const { minutes: _, ...rest } = i.edits;
                return { ...i, edits: minutes >= 5 ? { ...rest, minutes } : rest };
              });
            }}
          />
        </label>
      </div>
      <p class="from">From {view.sources.map((s) => SOURCE_NAME[s]).join(' and ')}</p>
      <div class="actions">
        {view.item.sightings.length > 1 && (
          <button
            type="button"
            class="plain"
            onClick={() => {
              update((s) => splitItem(s, view.id));
              toast('Split into two', true);
            }}
          >
            These are two different things
          </button>
        )}
        <button
          type="button"
          class="plain"
          onClick={() => {
            changeItem(view.id, (i) => ({ ...i, letGo: !i.letGo }));
            toast(view.item.letGo ? 'Back on the list' : 'Let go. It stays under All work.', true);
          }}
        >
          {view.item.letGo ? 'Put it back' : 'Let it go'}
        </button>
      </div>
    </div>
  );
}
