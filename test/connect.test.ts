import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readProposals, snapshotOf } from '../src/core/snapshot.ts';
import { at, sees, student } from './help.ts';

const PORT = 47931;
const ORIGIN = 'http://localhost:4173';
const now = at('18:00');
const state = student([
  sees('classroom', '#1-5', { due: { date: '2026-10-14', time: '08:00' }, text: 'Show work.' }),
  sees('classroom', 'Old', { status: 'graded' }),
]);

let dir: string;
let child: ChildProcessWithoutNullStreams;
let code: string;
const waiting = new Map<number, (v: { result?: unknown }) => void>();
let n = 0;

function call(method: string, params: object = {}): Promise<{ result?: unknown }> {
  const id = ++n;
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  return new Promise((ok, no) => {
    waiting.set(id, ok);
    setTimeout(() => no(new Error(`no answer to ${method}`)), 5000);
  });
}
const tool = async (name: string, args: object = {}) =>
  ((await call('tools/call', { name, arguments: args })).result as { content: { text: string }[] })
    .content[0]?.text ?? '';

/** Raw request, because fetch does not let a test forge the Host header. */
function send(
  headers: Record<string, string>,
  body = '',
  method = 'POST',
): Promise<{ status: number; body: string }> {
  return new Promise((ok, no) => {
    const r = request(
      {
        host: '127.0.0.1',
        port: PORT,
        path: '/sync',
        method,
        headers: { host: `127.0.0.1:${PORT}`, ...headers },
      },
      (res) => {
        let b = '';
        res.on('data', (d) => {
          b += d;
        });
        res.on('end', () => ok({ status: res.statusCode ?? 0, body: b }));
      },
    );
    r.on('error', no);
    r.end(body);
  });
}
const auth = () => ({ origin: ORIGIN, authorization: `Bearer ${code}` });

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'duebird-'));
  child = spawn(process.execPath, ['connect/server.mjs'], {
    env: { ...process.env, DUEBIRD_PORT: String(PORT), DUEBIRD_CODE_FILE: join(dir, 'code') },
  });
  createInterface({ input: child.stdout }).on('line', (l) => {
    // Anything that is not protocol on stdout would break every AI app, so parsing must never fail.
    const m = JSON.parse(l) as { id?: number; result?: unknown };
    if (m.id !== undefined) waiting.get(m.id)?.(m);
  });
  await call('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'test', version: '1' },
  });
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  code = readFileSync(join(dir, 'code'), 'utf8').trim();
}, 20_000);
afterAll(() => {
  child.kill();
  rmSync(dir, { recursive: true, force: true });
});

describe('Duebird Connect', () => {
  it('has no tool that could hand in or delete work', async () => {
    const r = (await call('tools/list')).result as { tools: { name: string }[] };
    expect(r.tools.map((t) => t.name).sort()).toEqual([
      'open_work',
      'suggest_progress',
      'whats_due',
    ]);
  });
  it('gives the pairing code until a page is connected', async () => {
    expect(await tool('whats_due')).toContain(code);
  });
  it('refuses other sites, forged hosts, wrong codes and rubbish', async () => {
    const body = JSON.stringify({ snapshot: snapshotOf(state, now) });
    expect((await send({ ...auth(), origin: 'https://evil.test' }, body)).status).toBe(403);
    expect((await send({ authorization: `Bearer ${code}` }, body)).status).toBe(403);
    expect((await send({ ...auth(), host: `evil.test:${PORT}` }, body)).status).toBe(403);
    expect((await send({ origin: ORIGIN, authorization: 'Bearer 0000-000x' }, body)).status).toBe(
      401,
    );
    expect((await send({ origin: ORIGIN }, body)).status).toBe(401);
    expect((await send(auth(), '{nope')).status).toBe(400);
    expect((await send(auth(), '', 'GET')).status).toBe(404);
  });
  it('shows the plan, sends suggestions back, and forgets settled ones', async () => {
    const snapshot = snapshotOf(state, now);
    expect((await send(auth(), JSON.stringify({ snapshot }))).status).toBe(200);
    const due = await tool('whats_due');
    expect(due).toContain('#1-5');
    expect(due).not.toContain('Old');
    const c = snapshot.work[0]!.code;
    expect(await tool('open_work', { code: c })).toContain('never solve'.replace('never', 'Never'));
    expect(
      await tool('suggest_progress', { code: c, done: ['1', '#2', '99'], note: 'signs' }),
    ).toContain('only when the student approves');
    expect(await tool('suggest_progress', { code: 'zzzz', done: ['1'] })).toContain(
      'No unfinished work',
    );
    const { proposals } = JSON.parse((await send(auth(), JSON.stringify({ snapshot }))).body) as {
      proposals: { id: string }[];
    };
    expect(readProposals(proposals, state, now)).toMatchObject([
      { done: ['1', '2'], note: 'signs' },
    ]);
    const after = JSON.parse(
      (await send(auth(), JSON.stringify({ snapshot, settled: [proposals[0]!.id] }))).body,
    );
    expect(after).toEqual({ proposals: [] });
  });
  it('locks after ten wrong codes', async () => {
    for (let i = 0; i < 10; i++) await send({ origin: ORIGIN, authorization: 'Bearer 1' }, '{}');
    expect((await send(auth(), '{}')).status).toBe(429);
  });
});

it('the page drops suggestions that make no sense', () => {
  const c = snapshotOf(state, now).work[0]!.code;
  expect(readProposals('x', state, now)).toEqual([]);
  expect(
    readProposals(
      [
        null,
        { id: 'a', code: 'nope', done: ['1'] },
        { id: 'b', code: c, done: ['77'] },
        { code: c, done: ['1'] },
      ],
      state,
      now,
    ),
  ).toEqual([]);
});
