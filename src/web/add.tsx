import { useState } from 'preact/hooks';
import type { SourceId, State } from '../core/model.ts';
import { campusDataUrl } from '../core/read/campus.ts';
import { decode } from '../core/read/decode.ts';
import { type Page, readAnything } from '../core/read/index.ts';
import { dateOf, sayDue, timeOf, type Wall } from '../core/time.ts';
import { update } from './db.ts';
import { grabLink } from './grab.ts';
import { go } from './reasons.tsx';
import { Review } from './review.tsx';
import { APPLE_TOUCH, copy, Out, PREVIEW, TOUCH, toast } from './ui.tsx';

const MAX_FILE = 5_000_000;
/** The preview runs in a frame that may not read the clipboard. */
const CAN_PASTE = !PREVIEW && typeof navigator.clipboard?.readText === 'function';

export function AddView({ state, now }: { state: State; now: Wall }) {
  const [text, setText] = useState('');
  const [page, setPage] = useState<Page | null>(null);
  const read = (t: string) => {
    if (!t.trim()) return;
    setPage(
      readAnything(t, {
        now,
        dayFirst: state.settings.dayFirst,
        classes: state.classes.map((c) => c.name),
      }),
    );
  };
  /** One tap instead of press, hold and pick. The browser asks the student first. */
  const paste = async () => {
    let t: string;
    try {
      t = await navigator.clipboard.readText();
    } catch {
      toast('Your browser did not allow that. Press and hold in the box, then choose Paste.');
      return;
    }
    if (!t.trim()) {
      toast('Nothing is copied yet. Copy your school page first.');
      return;
    }
    setText(t);
    read(t);
  };
  const file = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_FILE) {
      toast('That file is too big to be a homework list.');
      return;
    }
    read(decode(new Uint8Array(await f.arrayBuffer())));
  };
  return (
    <main class="paper top">
      <h1>Add work</h1>
      {page ? (
        <Review
          page={page}
          state={state}
          now={now}
          onCancel={() => setPage(null)}
          onDone={() => {
            setPage(null);
            setText('');
            go('#');
          }}
        />
      ) : (
        <>
          <label class="big">
            Paste a whole school page, a message, or type one thing
            <textarea
              rows={5}
              value={text}
              placeholder={'chem p. 214 #1-29 odd due tomorrow'}
              onInput={(e) => setText(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) read(text);
              }}
              onPaste={(e) => {
                const t = e.clipboardData?.getData('text/plain') ?? '';
                // A whole page is read right away; a line may still be edited.
                if (t.split('\n').length > 6) {
                  e.preventDefault();
                  setText(t);
                  read(t);
                }
              }}
            />
          </label>
          <div class="actions">
            {CAN_PASTE && !text.trim() ? (
              <button type="button" class="main" onClick={() => void paste()}>
                Paste what I copied
              </button>
            ) : (
              <button type="button" class="main" disabled={!text.trim()} onClick={() => read(text)}>
                Read it
              </button>
            )}
            <label class="file">
              Open a calendar file
              <input
                type="file"
                accept=".ics,.txt,.json,text/calendar,text/plain"
                onChange={(e) => {
                  const input = e.currentTarget;
                  void file(input.files?.[0]).finally(() => {
                    input.value = '';
                  });
                }}
              />
            </label>
          </div>
          <Guides state={state} now={now} />
        </>
      )}
    </main>
  );
}

/** Frameworks block this kind of address, so it is set once the link exists. Clicking it here does nothing useful. */
const dragOnly = (address: string) => (a: HTMLAnchorElement | null) => {
  if (!a) return;
  a.setAttribute('href', address);
  a.onclick = (e) => {
    e.preventDefault();
    toast('Drag it to your bookmarks bar instead of clicking it here.');
  };
};

/** Which systems are in, and which are still to come. */
function Read({ source, state, now }: { source: SourceId; state: State; now: Wall }) {
  const last = state.checks
    .filter((c) => c.source === source && c.by === 'page')
    .toSorted((a, b) => b.at - a.at)[0];
  if (!last) return null;
  const when = sayDue({ date: dateOf(last.at), time: timeOf(last.at) }, dateOf(now));
  return <span class="read">read {when.replace(/^today, /, '')}</span>;
}

/** How to copy a whole page, for the device in the student's hand. */
const SELECT_ALL = APPLE_TOUCH
  ? 'Press and hold a word at the top of the list, drag the end marker down to the last line, and tap Copy.'
  : TOUCH
    ? 'Press and hold any word, tap "Select all", then "Copy".'
    : 'Select everything (Ctrl+A or Cmd+A) and copy it.';
const COME_BACK = TOUCH || CAN_PASTE ? 'Come back here and paste it.' : 'Paste it above.';

export function Guides({ state, now }: { state: State; now: Wall }) {
  const [host, setHost] = useState(state.settings.campusHost ?? '');
  const campus = campusDataUrl(host);
  const button = grabLink();
  return (
    <section class="guides">
      <h2>Where to find it</h2>
      <details>
        <summary>
          Google Classroom <Read source="classroom" state={state} now={now} />
        </summary>
        <ol>
          <li>
            Open your{' '}
            <Out href="https://classroom.google.com/a/not-turned-in/all">Classroom to-do list</Out>.
            {TOUCH &&
              ' If the Classroom app opens instead, go back, press and hold the link, and open it in a browser tab. The app cannot copy a list.'}
          </li>
          <li>
            Open every section with a number next to it. Classroom may close one when you open
            another, so read the page once for each.
          </li>
          <li>{SELECT_ALL}</li>
          <li>{COME_BACK}</li>
        </ol>
        <p>
          Do the same with the{' '}
          <Out href="https://classroom.google.com/a/missing/all">missing list</Out>. For the
          instructions, open one assignment and copy that page too.
        </p>
      </details>
      <details>
        <summary>
          Infinite Campus <Read source="campus" state={state} now={now} />
        </summary>
        <ol>
          <li>
            <label>
              Copy the address of your school's Campus site
              <input
                type="text"
                inputMode="url"
                value={host}
                placeholder="yourdistrict.infinitecampus.org"
                onInput={(e) => setHost(e.currentTarget.value)}
                onChange={(e) => {
                  const v = campusDataUrl(e.currentTarget.value);
                  if (v)
                    update((s) => ({
                      ...s,
                      settings: { ...s.settings, campusHost: new URL(v).host },
                    }));
                }}
              />
            </label>
          </li>
          <li>Sign in there as you always do.</li>
          <li>
            Then open{' '}
            {campus ? (
              <Out href={campus}>your assignment data page</Out>
            ) : (
              'your assignment data page (the link appears here)'
            )}
            . It looks like code. That is fine.
          </li>
          <li>{SELECT_ALL}</li>
          <li>{COME_BACK}</li>
        </ol>
        <p>
          {TOUCH &&
            'That page is long. On a phone the Duebird button below is easier, and so is a laptop. '}
          This is your own data, on your own login. The page is not an official feature, so your
          district may have it switched off.
        </p>
      </details>
      <details>
        <summary>Canvas, Moodle, Schoology, Brightspace, ManageBac</summary>
        <p>
          Look in their calendar for "Calendar feed", "Export" or "Subscribe". Download the .ics
          file and open it with the button above.
        </p>
      </details>
      {!PREVIEW && (
        <details>
          <summary>
            {TOUCH ? 'No copying: the Duebird button' : 'One click on a laptop: the Duebird button'}
          </summary>
          {TOUCH ? (
            <ol>
              <li>Copy the button's address with the button below.</li>
              <li>
                Bookmark any page in your browser. Then edit that bookmark: name it Duebird, and
                paste the address over the old one.
              </li>
              <li>
                On a school page, open your bookmarks and tap Duebird. In Chrome, type "Duebird" in
                the address bar and tap the bookmark there.
              </li>
            </ol>
          ) : (
            <>
              <p>
                Drag this to your bookmarks bar. On any school page, click it, and Duebird opens
                with that page read.
              </p>
              <p>
                {/* biome-ignore lint/a11y/useValidAnchor: its address is set by dragOnly */}
                <a class="grab" ref={dragOnly(button)}>
                  Send to Duebird
                </a>
              </p>
            </>
          )}
          <p>
            {!TOUCH && 'No bookmarks bar? '}
            <button
              type="button"
              class="plain"
              onClick={() =>
                copy(button, 'Copied. Make a new bookmark and paste this as its address.')
              }
            >
              Copy the button's address
            </button>
          </p>
          <p>
            It reads only the page you click it on, only when you click it. Some school laptops
            block it; pasting always works.
          </p>
        </details>
      )}
    </section>
  );
}
