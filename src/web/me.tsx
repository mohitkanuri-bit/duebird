import { useState } from 'preact/hooks';
import { joinClasses, renameClass } from '../core/ingest.ts';
import { type Settings, type State, viewAll } from '../core/model.ts';
import { calendarFile } from '../core/remind.ts';
import { parseState } from '../core/store.ts';
import { dateOf, isIsoDate, sayDay, type Wall } from '../core/time.ts';
import { ConnectSetup } from './connect.tsx';
import { eraseAll, isSample, replaceAll, update } from './db.ts';
import { download, PREVIEW, Twice, toast } from './ui.tsx';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const setSettings = (change: Partial<Settings>) =>
  update((s) => ({ ...s, settings: { ...s.settings, ...change } }));

function Range({
  label,
  value,
  onSet,
}: {
  label: string;
  value: { start: string; end: string };
  onSet: (v: { start: string; end: string }) => void;
}) {
  return (
    <fieldset class="range">
      <legend>{label}</legend>
      <input
        type="time"
        aria-label={`${label}, from`}
        value={value.start}
        onChange={(e) => e.currentTarget.value && onSet({ ...value, start: e.currentTarget.value })}
      />
      <span>to</span>
      <input
        type="time"
        aria-label={`${label}, until`}
        value={value.end}
        onChange={(e) => e.currentTarget.value && onSet({ ...value, end: e.currentTarget.value })}
      />
    </fieldset>
  );
}

/** Shows what would be replaced before it replaces anything. */
export function Restore({ state }: { state: State }) {
  const [found, setFound] = useState<State | null>(null);
  const put = (s: State) => {
    if (replaceAll(s)) toast('Backup restored', true);
    setFound(null);
  };
  const open = async (f: File | undefined) => {
    if (!f) return;
    try {
      const s = parseState(await f.text());
      if (state.items.length) setFound(s);
      else put(s);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'That file could not be read.');
    }
  };
  if (found) {
    return (
      <div class="ask" role="alert">
        <p>
          Replace the {state.items.length} pieces of work here with the {found.items.length} in the
          backup?
        </p>
        <div class="actions">
          <button type="button" class="soft" onClick={() => put(found)}>
            Replace my list
          </button>
          <button type="button" class="plain" onClick={() => setFound(null)}>
            Keep what I have
          </button>
        </div>
      </div>
    );
  }
  return (
    <label class="file">
      Restore a backup
      <input
        type="file"
        accept=".json,application/json"
        onChange={(e) => {
          const input = e.currentTarget;
          void open(input.files?.[0]).finally(() => {
            input.value = '';
          });
        }}
      />
    </label>
  );
}

export function MeView({ state, now }: { state: State; now: Wall }) {
  const s = state.settings;
  const [dayOff, setDayOff] = useState('');
  const today = dateOf(now);
  const upcoming = viewAll(state, now).filter(
    (v) => !v.finished && !v.item.letGo && v.deadline !== undefined && v.deadline > now,
  );

  return (
    <main class="paper top">
      <h1>My setup</h1>
      <section>
        <h2>When you're free for school work</h2>
        <Range
          label="School days"
          value={s.free.school}
          onSet={(school) => setSettings({ free: { ...s.free, school } })}
        />
        <Range
          label="Days off"
          value={s.free.off}
          onSet={(off) => setSettings({ free: { ...s.free, off } })}
        />
        <Range label="School runs" value={s.school} onSet={(school) => setSettings({ school })} />
        <fieldset class="days">
          <legend>School days</legend>
          {DAY_NAMES.map((d, i) => (
            <label key={d}>
              <input
                type="checkbox"
                checked={s.schoolDays.includes(i)}
                onChange={(e) =>
                  setSettings({
                    schoolDays: e.currentTarget.checked
                      ? [...s.schoolDays, i].toSorted()
                      : s.schoolDays.filter((x) => x !== i),
                  })
                }
              />
              {d}
            </label>
          ))}
        </fieldset>
        <div class="fix">
          <label>
            No school on
            <input type="date" value={dayOff} onInput={(e) => setDayOff(e.currentTarget.value)} />
          </label>
          <button
            type="button"
            class="soft"
            disabled={!isIsoDate(dayOff)}
            onClick={() => {
              setSettings({ daysOff: [...new Set([...s.daysOff, dayOff])].toSorted() });
              setDayOff('');
            }}
          >
            Add day off
          </button>
        </div>
        {s.daysOff
          .filter((d) => d >= today)
          .map((d) => (
            <p key={d} class="meta">
              {sayDay(d, today)}{' '}
              <button
                type="button"
                class="plain"
                onClick={() => setSettings({ daysOff: s.daysOff.filter((x) => x !== d) })}
              >
                Remove
              </button>
            </p>
          ))}
        {!s.hoursConfirmed && (
          <button
            type="button"
            class="main"
            onClick={() => {
              setSettings({ hoursConfirmed: true });
              toast('Hours saved');
            }}
          >
            These hours are right
          </button>
        )}
      </section>

      {!PREVIEW && (
        <section>
          <h2>Reminders</h2>
          <p>
            A web page can't wake your phone once it is closed. Your calendar app can. This file
            puts every deadline in it, each with one alert.
          </p>
          <label class="inline">
            Remind me
            <select
              value={String(s.reminderMinutes)}
              onChange={(e) => setSettings({ reminderMinutes: Number(e.currentTarget.value) })}
            >
              <option value="60">1 hour before</option>
              <option value="180">3 hours before</option>
              <option value="720">12 hours before</option>
              <option value="1440">1 day before</option>
            </select>
          </label>
          <button
            type="button"
            class="soft"
            disabled={!upcoming.length}
            onClick={() => {
              download(
                'homework.ics',
                calendarFile(upcoming, s.reminderMinutes, now),
                'text/calendar',
              );
              toast(`${upcoming.length} deadlines saved. Open the file to add them.`);
            }}
          >
            Get the calendar file
          </button>
          <p class="meta">
            After importing, open one entry and check that it has an alert. Google Calendar
            sometimes drops them.
          </p>
        </section>
      )}

      {state.classes.length > 0 && (
        <section>
          <h2>Classes</h2>
          <ul class="classes">
            {state.classes.map((c) => (
              <li key={c.id}>
                <input
                  type="text"
                  aria-label="Class name"
                  value={c.name}
                  onChange={(e) => {
                    const name = e.currentTarget.value.trim();
                    if (name) update((x) => renameClass(x, c.id, name));
                  }}
                />
                <select
                  aria-label={`${c.name} is the same class as`}
                  value=""
                  onChange={(e) => {
                    const other = e.currentTarget.value;
                    if (!other) return;
                    update((x) => joinClasses(x, other, c.id));
                    toast('Classes joined', true);
                  }}
                >
                  <option value="">Same as...</option>
                  {state.classes
                    .filter((k) => k.id !== c.id)
                    .map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  class="plain"
                  onClick={() =>
                    update((x) => ({
                      ...x,
                      classes: x.classes.map((k) =>
                        k.id === c.id ? { ...k, retired: !k.retired } : k,
                      ),
                    }))
                  }
                >
                  {c.retired ? 'Bring back' : 'Not taking this anymore'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!isSample() && !PREVIEW && <ConnectSetup state={state} />}

      <section>
        <h2>Dates like 03/04</h2>
        <div class="pick-one" role="radiogroup" aria-label="Date order">
          <label>
            <input
              type="radio"
              name="order"
              checked={!s.dayFirst}
              onChange={() => setSettings({ dayFirst: false })}
            />
            Month first, March 4
          </label>
          <label>
            <input
              type="radio"
              name="order"
              checked={s.dayFirst}
              onChange={() => setSettings({ dayFirst: true })}
            />
            Day first, 3 April
          </label>
        </div>
      </section>

      {!isSample() && !PREVIEW && (
        <section>
          <h2>Your list lives on this device only</h2>
          <p>
            No account, no server, nobody watching. It also means that clearing this browser clears
            your list. Safari may do that after a week without a visit, so keep a backup.
          </p>
          <div class="actions">
            <button
              type="button"
              class="soft"
              onClick={() =>
                download(
                  `duebird-backup-${today}.json`,
                  JSON.stringify(state, null, 1),
                  'application/json',
                )
              }
            >
              Save a backup
            </button>
            <Restore state={state} />
            <Twice
              first="Erase my list"
              then="Really erase everything"
              onSure={() => {
                eraseAll();
                toast('Everything on this device is erased');
              }}
            />
          </div>
        </section>
      )}
    </main>
  );
}
