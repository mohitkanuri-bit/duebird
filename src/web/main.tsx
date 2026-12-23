import '@fontsource-variable/bricolage-grotesque';
import './style.css';
import { Component, type ComponentChildren, render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { type Page, readAnything } from '../core/read/index.ts';
import { type Wall, wallFromDate } from '../core/time.ts';
import { AddView } from './add.tsx';
import { KeepConnected } from './connect.tsx';
import {
  canSave,
  endSample,
  eraseAll,
  isSample,
  problem,
  savedText,
  startSample,
  unreadableCopy,
  useDb,
} from './db.ts';
import { FriendView } from './friend.tsx';
import { type Grabbed, readGrab } from './grab.ts';
import { MeView } from './me.tsx';
import { Review } from './review.tsx';
import { sampleState } from './sample.ts';
import { TonightView } from './tonight.tsx';
import { download, PREVIEW, Toasts, Twice } from './ui.tsx';
import { Welcome } from './welcome.tsx';
import { WorkView } from './work.tsx';

type Arrival = { kind: 'grab'; got: Grabbed | null } | { kind: 'class'; packed: string };

/** Takes what a link carries and clears the address at once, so it does not stay in the history. */
function arrival(): Arrival | null {
  const h = location.hash;
  const a: Arrival | null = h.startsWith('#grab=')
    ? { kind: 'grab', got: readGrab(h) }
    : h.startsWith('#class=')
      ? { kind: 'class', packed: h.slice(7) }
      : null;
  if (a) history.replaceState(null, '', location.pathname);
  return a;
}

const TABS = [
  ['#', 'Tonight'],
  ['#work', 'All work'],
  ['#add', 'Add'],
  ['#me', 'Me'],
] as const;

function App() {
  const { state, now } = useDb();
  const [hash, setHash] = useState(location.hash);
  const [came, setCame] = useState<Arrival | null>(arrival);
  useEffect(() => {
    const on = () => {
      const a = arrival();
      if (a) setCame(a);
      setHash(a ? '' : location.hash);
      if (!a) scrollTo(0, 0);
    };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  const leave = () => {
    setCame(null);
    setHash('');
    if (location.hash) history.replaceState(null, '', location.pathname);
  };
  const tab = TABS.some(([h]) => h === hash) ? hash : '#';
  const first = !came && tab === '#' && state.items.length === 0 && state.checks.length === 0;

  return (
    <>
      <Trouble />
      <KeepConnected state={state} />
      {isSample() && (
        <div class="sample">
          <span>This is a made-up week. Change anything you like.</span>
          <button
            type="button"
            onClick={() => {
              endSample();
              location.hash = '#';
            }}
          >
            Start my own
          </button>
        </div>
      )}
      {came?.kind === 'class' ? (
        <FriendView packed={came.packed} state={state} now={now} onDone={leave} />
      ) : came?.kind === 'grab' ? (
        <GrabView got={came.got} state={state} now={now} onDone={leave} />
      ) : tab === '#work' ? (
        <WorkView state={state} now={now} />
      ) : tab === '#add' ? (
        <AddView state={state} now={now} />
      ) : tab === '#me' ? (
        <MeView state={state} now={now} />
      ) : first ? (
        <Welcome state={state} now={now} />
      ) : (
        <TonightView state={state} now={now} />
      )}
      {!first && (
        <nav aria-label="Main">
          {TABS.map(([h, label]) => (
            <a
              key={h}
              href={h}
              aria-current={!came && tab === h ? 'page' : undefined}
              onClick={() => came && leave()}
            >
              {label}
            </a>
          ))}
        </nav>
      )}
      <Toasts />
    </>
  );
}

function GrabView({
  got,
  state,
  now,
  onDone,
}: {
  got: Grabbed | null;
  state: ReturnType<typeof useDb>['state'];
  now: Wall;
  onDone: () => void;
}) {
  const [page] = useState<Page | null>(() => {
    if (!got) return null;
    // "Tomorrow" on the page counts from when the page was loaded.
    const at = wallFromDate(got.loadedAt);
    const read = readAnything(got.text, {
      now: at,
      dayFirst: state.settings.dayFirst,
      url: got.url,
      classes: state.classes.map((c) => c.name),
    });
    if (got.cut) read.covers = null;
    return read;
  });
  if (!got || !page) {
    return (
      <main class="paper top">
        <h1>That page did not come through</h1>
        <p>Go back to it, select everything, copy, and paste it under Add.</p>
      </main>
    );
  }
  return (
    <main class="paper top">
      <h1>From your school page</h1>
      {got.cut && <p class="warn">That page was very long, so only the first part came through.</p>}
      {got.hidden > 0 && page.sightings.length === 0 && (
        <p class="warn">
          The work sits in a part of that page the button can't see. Select everything there, copy,
          and paste it under Add.
        </p>
      )}
      <Review
        page={page}
        state={state}
        now={now}
        loadedAt={wallFromDate(got.loadedAt)}
        onDone={onDone}
        onCancel={onDone}
      />
    </main>
  );
}

function Trouble() {
  const p = problem();
  const copy = unreadableCopy();
  if (!p) {
    if (canSave || PREVIEW) return null;
    return (
      <div class="trouble" role="alert">
        <p>
          This browser does not let Duebird save. Your list will be gone when you close this tab.
        </p>
      </div>
    );
  }
  return (
    <div class="trouble" role="alert">
      <p>{p.text}</p>
      {copy !== null && (
        <div class="actions">
          <button
            type="button"
            class="soft"
            onClick={() => download('duebird-backup-unreadable.json', copy, 'application/json')}
          >
            Save a copy of it
          </button>
          <Twice first="Start over" then="Really delete that list" onSure={eraseAll} />
        </div>
      )}
    </div>
  );
}

/** If something breaks while drawing, the student still gets their list out. */
class Safe extends Component<{ children: ComponentChildren }, { failed: boolean }> {
  override state = { failed: false };
  static override getDerivedStateFromError = () => ({ failed: true });
  override componentDidCatch(e: unknown) {
    console.error(e);
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    const saved = savedText();
    return (
      <main class="paper top">
        <h1>Something broke</h1>
        <p>
          Your list is still saved on this device. Reload the page. If this comes back, save a copy.
        </p>
        <div class="actions">
          <button type="button" class="main" onClick={() => location.reload()}>
            Reload
          </button>
          {saved && (
            <button
              type="button"
              class="soft"
              onClick={() => download('duebird-backup.json', saved, 'application/json')}
            >
              Save a copy
            </button>
          )}
          <Twice
            first="Start over"
            then="Really delete my list"
            onSure={() => {
              eraseAll();
              location.reload();
            }}
          />
        </div>
      </main>
    );
  }
}

const root = document.getElementById('app');
if (!root) throw new Error('The page is missing its #app element.');
// The preview opens on the sample week.
if (PREVIEW) startSample(sampleState(wallFromDate(new Date())));
render(
  <Safe>
    <App />
  </Safe>,
  root,
);
// Only a browser that understood all of this gets here.
document.getElementById('old')?.remove();

if ('serviceWorker' in navigator && !PREVIEW && import.meta.env.PROD && isSecureContext) {
  navigator.serviceWorker
    .register('./sw.js')
    .catch((e: unknown) => console.warn('Offline use is not available:', e));
}
