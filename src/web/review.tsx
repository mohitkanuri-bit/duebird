import { useMemo, useState } from 'preact/hooks';
import { finePrint, sayUnits } from '../core/fineprint.ts';
import { ingest } from '../core/ingest.ts';
import { findClass } from '../core/match.ts';
import { type Sighting, type State, viewAll } from '../core/model.ts';
import { checkOf, type Page } from '../core/read/index.ts';
import { dateOf, isIsoDate, sayDue, type Wall } from '../core/time.ts';
import { update } from './db.ts';
import { toast } from './ui.tsx';

interface Row {
  s: Sighting;
  on: boolean;
}

const FRESH_FOR = 6 * 60;
const isDone = (s: Sighting) =>
  s.status === 'graded' || s.status === 'turned-in' || s.status === 'excused';

/** Everything that was read, shown before anything is added. */
export function Review({
  page,
  state,
  now,
  loadedAt,
  onDone,
  onCancel,
}: {
  page: Page;
  state: State;
  now: Wall;
  /** When the page was loaded, if the button told us. */
  loadedAt?: Wall;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [rows, setRows] = useState<Row[]>(() => page.sightings.map((s) => ({ s, on: true })));
  const [justNow, setJustNow] = useState<boolean | null>(
    loadedAt === undefined ? null : now - loadedAt <= FRESH_FOR,
  );
  const today = dateOf(now);
  const shown = rows.filter((r) => !isDone(r.s));
  const quiet = rows.length - shown.length;
  const names = useMemo(() => state.classes.map((c) => c.name), [state.classes]);
  const patch = (row: Row, s: Partial<Sighting>, on = row.on) =>
    setRows((all) => all.map((r) => (r === row ? { s: { ...r.s, ...s }, on } : r)));
  const count = rows.filter((r) => r.on && !isDone(r.s)).length;

  const add = () => {
    let said = '';
    update((st) => {
      const picked = rows.filter((r) => r.on).map((r) => r.s);
      const res = ingest(st, picked, now);
      const id = (name: string) => findClass(res.state.classes, name, page.source)?.id;
      const check = checkOf(page, id, loadedAt ?? now, justNow === true);
      const out = check ? ingest(res.state, [], now, [check]).state : res.state;
      const both = res.joined.length;
      said = [
        res.added.length
          ? `Added ${res.added.length}.`
          : both || res.moved.length
            ? ''
            : 'Page checked. Nothing new.',
        both
          ? `${both} ${both === 1 ? 'was' : 'were'} already on your list from another place, so ${both === 1 ? 'it is' : 'they are'} joined.`
          : '',
        res.moved.length ? `${res.moved.length} moved to a new date.` : '',
      ]
        .filter(Boolean)
        .join(' ');
      return out;
    });
    toast(said, true);
    onDone();
  };

  // Pages, and links that pretend to be pages, can also finish work. That is never done silently.
  const closing = useMemo(() => {
    const picked = rows.filter((r) => r.on).map((r) => r.s);
    if (!picked.some(isDone)) return [];
    const open = new Set(viewAll(state, now).flatMap((v) => (v.finished ? [] : [v.id])));
    return viewAll(ingest(state, picked, now).state, now).filter(
      (v) => v.finished && open.has(v.id),
    );
  }, [rows, state, now]);
  const nothing = page.sightings.length === 0;
  return (
    <section class="review" aria-label="What was read">
      <h2>
        {nothing
          ? page.saysEmpty
            ? `${page.label}: no work on it`
            : 'No homework found in that'
          : `${page.label}: ${shown.length} to do`}
      </h2>
      {nothing && !page.saysEmpty && page.source !== 'text' && (
        <p>Make sure the list is visible on the page, then select everything and copy again.</p>
      )}
      {page.covers &&
        (loadedAt !== undefined ? (
          justNow === false && (
            <p class="warn">
              That page had been open for hours. Reload it and read it again, so "tomorrow" means
              the right day.
            </p>
          )
        ) : (
          <div class="pick-one" role="radiogroup" aria-label="When was this page loaded">
            <p>
              {page.source === 'calendar'
                ? 'When did you download this file?'
                : 'When did you last load that page?'}
            </p>
            <label>
              <input
                type="radio"
                name="fresh"
                checked={justNow === true}
                onChange={() => setJustNow(true)}
              />
              Just now
            </label>
            <label>
              <input
                type="radio"
                name="fresh"
                checked={justNow === false}
                onChange={() => setJustNow(false)}
              />
              Earlier, or not sure
            </label>
            {justNow === false && (
              <p class="warn">
                Then check the dates below. "Tomorrow" on an old page is a different day. This won't
                count as checked.
              </p>
            )}
          </div>
        ))}
      {page.warning && <p class="warn">{page.warning} This won't count as checked.</p>}
      {page.gaps.length > 0 && (
        <p class="warn">
          Closed on the page: {page.gaps.join(', ')}. Open {page.gaps.length === 1 ? 'it' : 'them'}{' '}
          there and read the page again, or work may be missed.
        </p>
      )}
      {shown.length > 0 && (
        <ul class="found">
          {shown.map((r) => {
            const p = finePrint(r.s.title, r.s.text);
            const i = rows.indexOf(r);
            return (
              <li key={i} class={r.on ? '' : 'off'}>
                <input
                  type="checkbox"
                  aria-label={`Add ${r.s.title}`}
                  checked={r.on}
                  onChange={(e) => patch(r, {}, e.currentTarget.checked)}
                />
                <div>
                  <p class="title">{r.s.title}</p>
                  <p class="meta">
                    {r.s.status === 'missing' ? 'Marked missing. ' : ''}
                    {r.s.due ? `Due ${sayDue(r.s.due, today)}` : 'No date'}
                    {p.units.length > 0 && p.unitKind
                      ? `, ${sayUnits(p.units.length, p.unitKind)}`
                      : ''}
                  </p>
                  {(page.source === 'text' || page.source === 'hand' || !r.s.className) && (
                    <div class="fix">
                      <input
                        type="text"
                        list="classes"
                        aria-label={`Class for ${r.s.title}`}
                        placeholder="Which class?"
                        value={r.s.className}
                        onChange={(e) => patch(r, { className: e.currentTarget.value })}
                      />
                      <input
                        type="date"
                        aria-label={`Due date for ${r.s.title}`}
                        value={r.s.due?.date ?? ''}
                        onChange={(e) => {
                          const date = e.currentTarget.value;
                          if (isIsoDate(date)) patch(r, { due: { ...r.s.due, date } });
                        }}
                      />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <datalist id="classes">
        {names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      {quiet > 0 && (
        <p class="meta">
          {quiet} finished {quiet === 1 ? 'one comes' : 'ones come'} along, so your school's systems
          can be compared.
        </p>
      )}
      {closing.length > 0 && (
        <div class="finding">
          <p>This page says these are handed in, so they will leave your list:</p>
          <ul>
            {closing.map((v) => (
              <li key={v.id}>{v.title}</li>
            ))}
          </ul>
        </div>
      )}
      {page.unread.length > 0 && (
        <details>
          <summary>
            {page.unread.length} {page.unread.length === 1 ? 'line' : 'lines'} not used
          </summary>
          <ul>
            {page.unread.slice(0, 40).map((l, i) => (
              <li key={`${i}${l}`}>{l}</li>
            ))}
          </ul>
        </details>
      )}
      <div class="actions">
        {(rows.length > 0 || page.saysEmpty) && (
          <button type="button" class="main" onClick={add}>
            {count
              ? `Add ${count}`
              : closing.length
                ? `Yes, ${closing.length} handed in`
                : 'Save this check'}
          </button>
        )}
        <button type="button" class="plain" onClick={onCancel}>
          {nothing && !page.saysEmpty ? 'Try again' : 'Cancel'}
        </button>
      </div>
    </section>
  );
}
