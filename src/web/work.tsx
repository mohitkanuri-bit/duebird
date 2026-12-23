import { useEffect, useState } from 'preact/hooks';
import { type State, shortClass, type View, viewAll } from '../core/model.ts';
import { packClass, shareable } from '../core/share.ts';
import { logicalDay, sayDue, type Wall } from '../core/time.ts';
import { appUrl } from './grab.ts';
import { ItemSheet } from './item.tsx';
import { copy, PREVIEW } from './ui.tsx';

const past = (v: View) => Boolean(v.finished || v.item.letGo);
/** What is open comes first, the next deadline on top. Then what is done, the newest on top. */
const order = (a: View, b: View) =>
  Number(past(a)) - Number(past(b)) ||
  (past(a)
    ? (b.deadline ?? 0) - (a.deadline ?? 0)
    : (a.deadline ?? Number.POSITIVE_INFINITY) - (b.deadline ?? Number.POSITIVE_INFINITY));
/** By spring a class has a hundred finished pieces. These are shown at first. */
const RECENT = 5;

export function WorkView({ state, now }: { state: State; now: Wall }) {
  const [openId, setOpen] = useState<string | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);
  const [whole, setWhole] = useState<Set<string>>(new Set());
  const views = viewAll(state, now);
  const today = logicalDay(now);
  return (
    <main class="paper top">
      <h1>All work</h1>
      {views.length === 0 && (
        <p class="empty">
          Nothing here yet. <a href="#add">Add your first piece of work</a>.
        </p>
      )}
      {state.classes
        .filter((c) => !c.retired)
        .map((c) => {
          const mine = views.filter((v) => v.classId === c.id).toSorted(order);
          if (!mine.length) return null;
          const open = mine.filter((v) => !past(v)).length;
          // Work the school's systems disagree about never hides in the fold.
          const shown = whole.has(c.id)
            ? mine
            : mine.filter(
                (v, i) => i < open + RECENT || (v.conflict && !v.item.letGo) || v.id === openId,
              );
          const more = mine.length - shown.length;
          return (
            <section key={c.id}>
              <div class="class-head">
                <h2>{shortClass(c.name)}</h2>
                {!PREVIEW && (
                  <button
                    type="button"
                    class="plain"
                    aria-expanded={sharing === c.id}
                    onClick={() => setSharing(sharing === c.id ? null : c.id)}
                  >
                    Send to a classmate
                  </button>
                )}
              </div>
              {sharing === c.id && (
                <Share
                  name={shortClass(c.name)}
                  views={shareable(views, c.id, now)}
                  today={today}
                />
              )}
              <ul class="rows">
                {shown.map((v) => (
                  <li key={v.id} class={`row ${past(v) ? 'past' : ''}`}>
                    <button
                      type="button"
                      class="head"
                      aria-expanded={openId === v.id}
                      onClick={() => setOpen(openId === v.id ? null : v.id)}
                    >
                      <span class="title">{v.title}</span>
                      <span class="meta">{v.due ? `Due ${sayDue(v.due, today)}` : 'No date'}</span>
                      <span class="side">
                        {v.item.letGo ? 'Let go' : v.finished ? 'Handed in' : ''}
                      </span>
                    </button>
                    {openId === v.id && <ItemSheet view={v} state={state} now={now} />}
                  </li>
                ))}
              </ul>
              {more > 0 && (
                <button
                  type="button"
                  class="plain"
                  onClick={() => setWhole(new Set([...whole, c.id]))}
                >
                  Show {more} older
                </button>
              )}
            </section>
          );
        })}
    </main>
  );
}

/** The sender sees exactly what the link holds, and can leave things out. */
function Share({ name, views, today }: { name: string; views: View[]; today: string }) {
  const [off, setOff] = useState<Set<string>>(new Set());
  const [withText, setWithText] = useState(false);
  const [link, setLink] = useState('');
  const picked = views.filter((v) => !off.has(v.id));
  const key = `${picked.map((v) => v.id).join()}|${withText}`;
  useEffect(() => {
    let live = true;
    void packClass(name, picked, withText).then((p) => {
      if (live) setLink(`${appUrl()}#class=${p}`);
    });
    return () => {
      live = false;
    };
  }, [key]);
  if (!views.length) return <p class="share">Nothing ahead in this class to send.</p>;
  return (
    <div class="share">
      <p>
        The link holds the names, dates and points below. Not your grades, your progress or your
        name. Untick anything that is only for you.
      </p>
      <ul class="found">
        {views.map((v) => (
          <li key={v.id} class={off.has(v.id) ? 'off' : ''}>
            <input
              type="checkbox"
              aria-label={`Include ${v.title}`}
              checked={!off.has(v.id)}
              onChange={() => {
                const next = new Set(off);
                if (!next.delete(v.id)) next.add(v.id);
                setOff(next);
              }}
            />
            <div>
              <p class="title">{v.title}</p>
              <p class="meta">
                {v.due ? `Due ${sayDue(v.due, today)}` : 'No date'}
                {v.points === undefined ? '' : `, ${v.points} points`}
              </p>
              {withText && v.text && <p class="meta">{v.text.slice(0, 400)}</p>}
            </div>
          </li>
        ))}
      </ul>
      <label class="switch">
        <input
          type="checkbox"
          checked={withText}
          onChange={(e) => setWithText(e.currentTarget.checked)}
        />
        Include the instructions. Leave this off if your teacher changed anything just for you.
      </label>
      <button
        type="button"
        class="main"
        disabled={!picked.length || !link}
        onClick={() => copy(link, 'Link copied. Send it to your classmate.')}
      >
        Copy the link
      </button>
    </div>
  );
}
