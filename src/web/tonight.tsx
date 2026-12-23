import { useEffect, useRef, useState } from 'preact/hooks';
import { SOURCE_NAME, type State } from '../core/model.ts';
import { dateOf, sayDay, sayDue, sayMinutes, sayTime, timeOf, type Wall } from '../core/time.ts';
import { isFresh, type Job, type Plan, planTonight } from '../core/tonight.ts';
import { Suggestions } from './connect.tsx';
import { ItemSheet } from './item.tsx';
import { ReasonRow } from './reasons.tsx';
import { type Mood, Sky } from './sky.tsx';
import { lookUp } from './ui.tsx';

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const things = (n: number) => `${WORDS[n] ?? n} ${n === 1 ? 'thing' : 'things'}`;

function headline(p: Plan, evening: string): { mood: Mood; title: string; sub: string } {
  const n = p.tonight.length + p.late.length;
  if (p.verdict === 'clear') {
    return {
      mood: 'clear',
      title: "You're clear.",
      sub: evening === 'tonight' ? 'Goodnight.' : 'Go outside.',
    };
  }
  if (p.verdict === 'almost') {
    return {
      mood: 'almost',
      title: 'Almost clear.',
      sub: `${things(p.reasons.length)} to settle first.`,
    };
  }
  const need = p.need + p.late.reduce((m, j) => m + j.minutes, 0);
  const over = need - p.free;
  let sub = `About ${sayMinutes(need)}.`;
  if (p.free <= 0) sub += ' Your free time is over for today, so do the one that is due first.';
  else if (over >= 5)
    sub += ` That is ${sayMinutes(over)} more than you have left. Start with the first one.`;
  else
    sub += ` Start by ${sayTime(timeOf(Math.floor((p.window.end - need) / 5) * 5))} and you're done by ${sayTime(timeOf(p.window.end))}.`;
  const what = p.tonight.length ? `${things(n)} ${evening}.` : `${things(n)} late.`;
  return { mood: 'busy', title: what, sub };
}

/** What stands behind the verdict, always visible. */
function Proof({ state, now }: { state: State; now: Wall }) {
  const fresh = state.checks.filter((c) => isFresh(c, now, state.settings));
  if (!fresh.length) return null;
  const today = dateOf(now);
  return (
    <p class="proof">
      {fresh.map((c) => {
        const scope = state.classes.find((k) => k.id === c.scope)?.name;
        const what =
          c.source === 'hand'
            ? (scope ?? 'Everything')
            : `${SOURCE_NAME[c.source]}${scope ? ` for ${scope}` : ''}`;
        const when = sayDue({ date: dateOf(c.at), time: timeOf(c.at) }, today).replace(
          /^today, /,
          '',
        );
        return (
          <span key={c.source + c.scope}>
            {c.by === 'page' ? `${what} read ${when}. ` : `${what} checked by you ${when}. `}
          </span>
        );
      })}
    </p>
  );
}

export function TonightView({ state, now }: { state: State; now: Wall }) {
  const p = planTonight(state, now);
  const [openId, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const evening =
    now >= p.window.start && Number(timeOf(now).slice(0, 2)) >= 16
      ? 'tonight'
      : Number(timeOf(now).slice(0, 2)) < 4
        ? 'tonight'
        : 'today';
  const { mood, title, sub } = headline(p, evening);
  const jobs = [...p.tonight, ...p.late];
  // Handing something in is worth seeing: the bird leaves, or the night comes.
  const left = useRef({ jobs: jobs.length, mood });
  useEffect(() => {
    const was = left.current;
    left.current = { jobs: jobs.length, mood };
    if (jobs.length < was.jobs || (mood === 'clear' && was.mood !== 'clear')) lookUp();
  }, [jobs.length, mood]);
  const open = (id: string, edit = false) => {
    setEditing(edit);
    setOpen(id);
    requestAnimationFrame(() =>
      document
        .getElementById(`row-${id}`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    );
  };
  const known = new Set([...jobs, ...p.waiting].map((j) => j.view.id));
  const extra = p.reasons
    .flatMap((r) => (r.kind === 'conflict' ? [r.view] : r.kind === 'undated' ? r.views : []))
    .filter((v) => v.id === openId && !known.has(v.id));

  const row = (j: Pick<Job, 'view' | 'minutes'> & { why?: Job['why']; until?: string }) => (
    <li key={j.view.id} id={`row-${j.view.id}`} class="row">
      <button
        type="button"
        class="head"
        aria-expanded={openId === j.view.id}
        onClick={() => {
          setEditing(false);
          setOpen(openId === j.view.id ? null : j.view.id);
        }}
      >
        <span class="title">{j.view.title}</span>
        <span class="meta">
          {j.view.className}
          {j.view.due && <span class="due"> due {sayDue(j.view.due, p.day)}</span>}
        </span>
        <span class="side">
          {j.until ? `until ${sayDay(j.until, p.day)}` : sayMinutes(j.minutes)}
        </span>
        {j.why === 'pace' && (
          <span class="why">A part of something bigger, so it doesn't pile up at the end</span>
        )}
        {j.why === 'no-room' && <span class="why">Not enough free time before it is due</span>}
      </button>
      {openId === j.view.id && (
        <ItemSheet view={j.view} state={state} now={now} editing={editing} />
      )}
    </li>
  );

  return (
    <>
      <Sky
        mood={mood}
        title={title}
        birds={jobs.map((j) => ({ id: j.view.id, minutes: j.minutes, label: j.view.title }))}
        onPick={open}
      >
        <p class="sub">{sub}</p>
        <Proof state={state} now={now} />
      </Sky>
      <main class="paper">
        <Suggestions state={state} now={now} />
        {p.tonight.length > 0 && <ul class="rows">{p.tonight.map(row)}</ul>}
        {p.late.length > 0 && (
          <section>
            <h2>Late, still worth handing in</h2>
            <ul class="rows">{p.late.map(row)}</ul>
          </section>
        )}
        {p.reasons.length > 0 && (
          <section>
            <h2>
              {p.verdict === 'almost' ? "Settle this and you're clear" : 'Also not settled yet'}
            </h2>
            <ul class="reasons">
              {p.reasons.map((r, i) => (
                <ReasonRow key={`${r.kind}${i}`} r={r} state={state} now={now} open={open} />
              ))}
            </ul>
            {extra.length > 0 && (
              <ul class="rows">{extra.map((view) => row({ view, minutes: 10 }))}</ul>
            )}
          </section>
        )}
        {p.waiting.length > 0 && (
          <section>
            <h2>Can wait</h2>
            <ul class="rows quiet">
              {p.waiting.map((w) => row({ view: w.view, minutes: w.est.left, until: w.until }))}
            </ul>
          </section>
        )}
        {state.items.length === 0 && (
          <p class="empty">
            Nothing on your list yet. <a href="#add">Add your first piece of work</a>.
          </p>
        )}
      </main>
    </>
  );
}
