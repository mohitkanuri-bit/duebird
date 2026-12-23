import { spawn } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

test('an AI app suggests, and only the student decides', async ({ page }, info) => {
  test.skip(
    info.project.name !== 'laptop',
    'the connector is for computers and uses one fixed port',
  );
  const file = join(tmpdir(), `duebird-e2e-${process.pid}`);
  const server = spawn(process.execPath, ['connect/server.mjs'], {
    env: { ...process.env, DUEBIRD_CODE_FILE: file },
  });
  const ask = (id: number, method: string, params: object) =>
    server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  let out = '';
  server.stdout.on('data', (d) => {
    out += d;
  });
  try {
    ask(1, 'initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'e2e', version: '1' },
    });
    await expect.poll(() => out).toContain('"id":1');
    await page.goto('/');
    await page.getByLabel(/Type one piece of homework/).fill('math #1-5 due tomorrow');
    await page.getByRole('button', { name: 'Put it on my list' }).click();
    await page.getByRole('link', { name: 'Me', exact: true }).click();
    await page.getByText('Set it up').click();
    await page.getByLabel('Type the code here').fill(readFileSync(file, 'utf8').trim());
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.getByText(/^Connected\./)).toBeVisible();

    ask(2, 'tools/call', { name: 'whats_due', arguments: {} });
    await expect.poll(() => out).toContain('"id":2');
    const code = /\\"code\\": \\"(\w{4})\\"/.exec(out)?.[1];
    ask(3, 'tools/call', {
      name: 'suggest_progress',
      arguments: { code, done: ['1', '2'], note: 'drops minus signs' },
    });
    await page.getByRole('link', { name: 'Tonight' }).click();
    await expect(page.getByText(/2 problems done \(1, 2\)/)).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /#1-5/ }).click();
    await expect(page.getByText('0 of 5 problems done')).toBeVisible();
    await page.getByRole('button', { name: 'Yes, I did those' }).click();
    await expect(page.getByText('2 of 5 problems done')).toBeVisible();
    await expect(page.getByText('drops minus signs')).toBeVisible();
  } finally {
    server.kill();
    rmSync(file, { force: true });
  }
});
