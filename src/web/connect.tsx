import { useEffect, useState } from 'preact/hooks';
import { sayUnits } from '../core/fineprint.ts';
import type { State } from '../core/model.ts';
import { type Proposal, readProposals, snapshotOf } from '../core/snapshot.ts';
import type { Wall } from '../core/time.ts';
import { box, changeItem, now as clock, isSample } from './db.ts';
import { copy } from './ui.tsx';

const KEY = 'duebird.connect';
const URL_ = 'http://127.0.0.1:47111/sync';
const EVERY = 4000;

export type Link = 'off' | 'connecting' | 'on' | 'refused' | 'locked' | 'unreachable';
let link: Link = 'off';
let raw: unknown = [];
const settled = new Set<string>();
const listeners = new Set<() => void>();
const tell = () => {
  for (const l of listeners) l();
};
const saved = () => box.get(KEY);

/** Sends the plan to the program on this computer and picks up suggestions. Runs only once paired. */
async function sync(state: State): Promise<void> {
  const code = saved();
  if (!code || isSample()) return;
  let next: Link;
  try {
    const r = await fetch(URL_, {
      method: 'POST',
      headers: { authorization: `Bearer ${code}`, 'content-type': 'application/json' },
      body: JSON.stringify({ snapshot: snapshotOf(state, clock()), settled: [...settled] }),
      // Newer browsers ask the student once before a page may talk to their own computer.
      ...({ targetAddressSpace: 'loopback' } as RequestInit),
    });
    if (r.ok) {
      raw = ((await r.json()) as { proposals?: unknown }).proposals ?? [];
      next = 'on';
    } else if (r.status === 429) next = 'locked';
    else {
      // Asking again with a wrong code would only lock out the right one.
      if (r.status === 401 && saved() === code) box.remove(KEY);
      next = 'refused';
    }
  } catch {
    // Not running, not allowed by the browser, or blocked. The page says which steps to check.
    next = 'unreachable';
  }
  link = next;
  tell();
}

function useLink(): Link {
  const [, redraw] = useState(0);
  useEffect(() => {
    const go = () => redraw((n) => n + 1);
    listeners.add(go);
    return () => {
      listeners.delete(go);
    };
  }, []);
  return link;
}

export function KeepConnected({ state }: { state: State }) {
  useEffect(() => {
    void sync(state);
    // Also while hidden, so the AI app does not think the page was closed. Browsers slow it down there.
    const t = setInterval(() => void sync(state), EVERY);
    return () => clearInterval(t);
  }, [state]);
  return null;
}

/** What the AI asked for. Nothing changes until the student says yes. */
export function Suggestions({ state, now }: { state: State; now: Wall }) {
  useLink();
  const open = readProposals(raw, state, now).filter((p) => !settled.has(p.id));
  if (!open.length || isSample()) return null;
  const answer = (p: Proposal & { view: { id: string } }, yes: boolean) => {
    settled.add(p.id);
    if (yes) {
      changeItem(p.view.id, (i) => ({
        ...i,
        marks: {
          ...i.marks,
          ...Object.fromEntries(p.done.map((u) => [u, { state: 'done' as const }])),
        },
        notes: p.note ? [...new Set([...i.notes, p.note])] : i.notes,
      }));
    }
    tell();
  };
  return (
    <section class="suggestions">
      <h2>Your AI app suggests</h2>
      <ul class="reasons">
        {open.map((p) => (
          <li key={p.id}>
            <p>
              {p.view.title}:{' '}
              {p.done.length > 0 &&
                `${sayUnits(p.done.length, p.view.print.unitKind ?? 'step')} done (${p.done.slice(0, 8).join(', ')}${p.done.length > 8 ? '...' : ''}). `}
              {p.note && `Watch out for: ${p.note}`}
            </p>
            <div class="actions">
              <button type="button" class="soft" onClick={() => answer(p, true)}>
                {p.done.length ? 'Yes, I did those' : 'Keep that note'}
              </button>
              <button type="button" class="plain" onClick={() => answer(p, false)}>
                No
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const CONFIG = JSON.stringify(
  { mcpServers: { duebird: { command: 'npx', args: ['-y', 'github:mohitkanuri-bit/duebird'] } } },
  null,
  2,
);
const SAY: Record<Link, string> = {
  off: '',
  connecting: 'Connecting...',
  on: 'Connected. Ask your AI app "what\'s due tonight?"',
  refused: 'That code is not right. Ask your AI app for the Duebird code.',
  locked: 'Too many wrong codes. This goes on by itself in a minute.',
  unreachable:
    'No answer. Check that your AI app is open, and allow this page to reach apps on your device if the browser asks. Safari does not allow it.',
};

export function ConnectSetup({ state }: { state: State }) {
  const status = useLink();
  const [code, setCode] = useState('');
  const paired = Boolean(saved());
  return (
    <section>
      <h2>Connect an AI app on this computer</h2>
      <p>
        For apps that support MCP, such as Gemini CLI, LM Studio, Claude Desktop or Cursor. The app
        can see your plan and suggest progress. It can't hand anything in, and nothing counts until
        you say yes.
      </p>
      <p class="meta">
        On a phone, or without such an app, use "Help me learn it" on any piece of work instead. It
        works with every AI chat. Check your AI's age limit and your school's rules.
      </p>
      <details>
        <summary>Set it up</summary>
        <ol class="plain-list">
          <li>
            Install Node.js 22 or newer, then add this to your AI app's MCP settings:
            <pre>{CONFIG}</pre>
            <button type="button" class="soft" onClick={() => copy(CONFIG, 'Copied')}>
              Copy it
            </button>
          </li>
          <li>Restart the AI app and ask it: "What's due in Duebird?" It answers with a code.</li>
          <li>
            <label>
              Type the code here
              <input
                type="text"
                inputMode="numeric"
                autocomplete="off"
                placeholder="1234-5678"
                value={code}
                onInput={(e) => setCode(e.currentTarget.value)}
              />
            </label>
            <button
              type="button"
              class="main"
              disabled={!/^\d{4}-?\d{4}$/.test(code.trim())}
              onClick={() => {
                box.set(KEY, code.trim().replace(/^(\d{4})-?(\d{4})$/, '$1-$2'));
                link = 'connecting';
                tell();
                void sync(state);
              }}
            >
              Connect
            </button>
          </li>
        </ol>
      </details>
      {status !== 'off' && (paired || status === 'refused') && <p role="status">{SAY[status]}</p>}
      {paired && (
        <button
          type="button"
          class="plain"
          onClick={() => {
            box.remove(KEY);
            link = 'off';
            raw = [];
            tell();
          }}
        >
          Disconnect
        </button>
      )}
    </section>
  );
}
