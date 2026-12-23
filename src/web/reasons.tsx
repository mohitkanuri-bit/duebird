import { joinClasses, joinItems, keepApart, recordCheck } from '../core/ingest.ts';
import type { SourceId, State } from '../core/model.ts';
import { notTurnedIn, SOURCE_NAME, shortClass } from '../core/model.ts';
import { dateOf, sayDue, sayTime, timeOf, type Wall } from '../core/time.ts';
import type { Reason } from '../core/tonight.ts';
import { changeItem, now as clock, update } from './db.ts';
import { focusTop, Out, toast } from './ui.tsx';

export const go = (hash: string) => {
  location.hash = hash;
};

function looked(source: SourceId, scopes: string[]) {
  update((s) => {
    const next = structuredClone(s);
    for (const scope of scopes)
      recordCheck(next, { source, scope, at: clock(), by: 'student', gaps: [] }, clock());
    return next;
  });
  toast('Noted, on your word', true);
  focusTop();
}

const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** One thing that keeps Duebird from saying "clear", with the button that settles it. */
export function ReasonRow({
  r,
  state,
  now,
  open,
}: {
  r: Reason;
  state: State;
  now: Wall;
  open: (id: string, edit?: boolean) => void;
}) {
  const className = (id: string) => shortClass(state.classes.find((c) => c.id === id)?.name ?? '');
  const today = dateOf(now);
  switch (r.kind) {
    case 'nothing-read':
      return (
        <li>
          <p>No whole school page has been read yet, so work could be missing here.</p>
          <div class="actions">
            <button type="button" class="soft" onClick={() => go('#add')}>
              Read a page
            </button>
            <button type="button" class="plain" onClick={() => looked('hand', ['all'])}>
              I looked, that's everything
            </button>
          </div>
        </li>
      );
    case 'hours': {
      const h = state.settings.free.school;
      return (
        <li>
          <p>
            Are you free from {sayTime(h.start)} to {sayTime(h.end)} on school days? The plan
            depends on it.
          </p>
          <div class="actions">
            <button
              type="button"
              class="soft"
              onClick={() => {
                update((s) => ({ ...s, settings: { ...s.settings, hoursConfirmed: true } }));
                focusTop();
              }}
            >
              Yes, that's right
            </button>
            <button type="button" class="plain" onClick={() => go('#me')}>
              Change my hours
            </button>
          </div>
        </li>
      );
    }
    case 'stale': {
      const known =
        r.classIds.length && r.classIds.length < 4 ? ` (${list(r.classIds.map(className))})` : '';
      return (
        <li>
          <p>
            {SOURCE_NAME[r.source]}
            {known} has not been checked since school ended.
            {r.at !== null &&
              ` Last time: ${sayDue({ date: dateOf(r.at), time: timeOf(r.at) }, today)}.`}
          </p>
          <div class="actions">
            <button type="button" class="soft" onClick={() => go('#add')}>
              Read it again
            </button>
            <button type="button" class="plain" onClick={() => looked(r.source, ['all'])}>
              I looked, nothing new
            </button>
          </div>
        </li>
      );
    }
    case 'gaps':
      return (
        <li>
          <p>
            {list(r.gaps.map((g) => `"${g}"`))} {r.gaps.length === 1 ? 'was' : 'were'} closed when{' '}
            {SOURCE_NAME[r.source]} was read, so work could be hiding there.
          </p>
          <div class="actions">
            <button type="button" class="soft" onClick={() => go('#add')}>
              Open them and read again
            </button>
            <button type="button" class="plain" onClick={() => looked(r.source, [r.scope])}>
              Nothing in there
            </button>
          </div>
        </li>
      );
    case 'your-word':
      return (
        <li>
          <p>
            {list(r.classIds.map(className))} {r.classIds.length === 1 ? 'is' : 'are'} not on any
            page you read. Did the teacher give you anything?
          </p>
          <div class="actions">
            <button type="button" class="soft" onClick={() => looked('hand', r.classIds)}>
              Nothing new
            </button>
            <button type="button" class="plain" onClick={() => go('#add')}>
              Add something
            </button>
          </div>
        </li>
      );
    case 'undated':
      return (
        <li>
          <p>
            No date on {list(r.views.slice(0, 3).map((v) => v.title))}
            {r.views.length > 3 ? ` and ${r.views.length - 3} more` : ''}.
          </p>
          <div class="actions">
            {r.views[0] && (
              <button type="button" class="soft" onClick={() => open(r.views[0]?.id ?? '', true)}>
                Set a date
              </button>
            )}
            <button
              type="button"
              class="plain"
              onClick={() => {
                const ids = new Set(r.views.map((v) => v.id));
                update((s) => ({
                  ...s,
                  items: s.items.map((i) => (ids.has(i.id) ? { ...i, noDate: true } : i)),
                }));
              }}
            >
              They really have none
            </button>
          </div>
        </li>
      );
    case 'unsaid':
      return (
        <li>
          <p>These were due, and no system says if you handed them in.</p>
          <ul class="mini">
            {r.views.map((v) => (
              <li key={v.id}>
                <span>{v.title}</span>
                <button
                  type="button"
                  class="soft"
                  onClick={() => changeItem(v.id, (i) => ({ ...i, finishedAt: clock() }))}
                >
                  Handed in
                </button>
                <button
                  type="button"
                  class="plain"
                  onClick={() => changeItem(v.id, (i) => ({ ...i, stillOpen: true }))}
                >
                  Not yet
                </button>
              </li>
            ))}
          </ul>
        </li>
      );
    case 'conflict': {
      const c = r.view.conflict;
      if (c && notTurnedIn(r.view)) {
        const where =
          c.missing.url ??
          (c.missing.source === 'classroom'
            ? 'https://classroom.google.com/a/not-turned-in/all'
            : undefined);
        return (
          <li>
            <p>
              <strong>Did you press Turn in?</strong> {SOURCE_NAME[c.missing.source]} still has{' '}
              {r.view.title} open{r.view.due && `, due ${sayDue(r.view.due, today)}`}.
            </p>
            <div class="actions">
              {where && <Out href={where}>Open it</Out>}
              <button
                type="button"
                class="soft"
                onClick={() => {
                  changeItem(r.view.id, (i) => ({ ...i, finishedAt: clock() }));
                  toast('Good catch. Read the page again to be sure.', true);
                  focusTop();
                }}
              >
                Turned in now
              </button>
              <button
                type="button"
                class="plain"
                onClick={() => {
                  changeItem(r.view.id, (i) => ({ ...i, onPaper: true }));
                  toast('Noted: handed in on paper', true);
                  focusTop();
                }}
              >
                It was on paper
              </button>
            </div>
          </li>
        );
      }
      return (
        <li>
          <p>
            {r.view.title}: one place says finished, another
            {c?.missing.status === 'open' ? ' says it is still open' : ' says missing'}.
          </p>
          <div class="actions">
            <button type="button" class="soft" onClick={() => open(r.view.id)}>
              See both
            </button>
            <button
              type="button"
              class="plain"
              onClick={() => {
                changeItem(r.view.id, (i) => ({ ...i, letGo: true }));
                toast('Noted as sorted out', true);
                focusTop();
              }}
            >
              It's sorted out
            </button>
          </div>
        </li>
      );
    }
    case 'same-class':
      return (
        <li>
          <p>
            Are "{r.a.name}" and "{r.b.name}" the same class?
          </p>
          <div class="actions">
            <button
              type="button"
              class="soft"
              onClick={() => update((s) => joinClasses(s, r.a.id, r.b.id))}
            >
              Same class
            </button>
            <button
              type="button"
              class="plain"
              onClick={() => update((s) => keepApart(s, r.a.id, r.b.id))}
            >
              Two classes
            </button>
          </div>
        </li>
      );
    case 'same': {
      const [a, b] = [r.a.sightings[0], r.b.sightings[0]];
      if (!a || !b) return null;
      return (
        <li>
          <p>Are these the same work?</p>
          <ul class="mini">
            {[a, b].map((x) => (
              <li key={x.source + x.title}>
                <span>
                  {x.title}
                  {x.due ? `, due ${sayDue(x.due, today)}` : ''}
                </span>
                <span class="from">{SOURCE_NAME[x.source]}</span>
              </li>
            ))}
          </ul>
          <div class="actions">
            <button
              type="button"
              class="soft"
              onClick={() => {
                update((s) => joinItems(s, r.a.id, r.b.id));
                toast('Joined into one', true);
                focusTop();
              }}
            >
              Same work
            </button>
            <button
              type="button"
              class="plain"
              onClick={() => update((s) => keepApart(s, r.a.id, r.b.id))}
            >
              Two different things
            </button>
          </div>
        </li>
      );
    }
  }
}
