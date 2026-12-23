/** Flows that an audit broke once. */
import { expect, type Page, test } from '@playwright/test';

const start = async (page: Page, line = 'bio #1-5 due tomorrow') => {
  await page.goto('/');
  await page.getByLabel(/Type one piece of homework/).fill(line);
  await page.getByRole('button', { name: 'Put it on my list' }).click();
};
const grab = (o: object) =>
  `/#grab=${encodeURIComponent(JSON.stringify({ v: 1, f: 0, m: 0, l: Date.now() - 60_000, ...o }))}`;
const item =
  'Biology\nCell lab\nMore options\nMs. R\n•\nOct 8\nDue Friday\nBring gloves\nYour work\nAssigned';

test('a hostile button link cannot plant an address or lock the list', async ({ page }) => {
  for (const u of [
    'javascript:alert(1)//classroom.google.com/c/x/a/abc/details',
    'https://evil.example/classroom.google.com/c/x/a/abc/details',
  ]) {
    await page.goto('about:blank');
    await page.goto(grab({ t: item, u }));
    await page.getByRole('button', { name: /^Add \d/ }).click();
  }
  await page.goto('about:blank');
  await page.goto('/#work');
  await expect(page.getByRole('heading', { name: 'All work' })).toBeVisible();
  await expect(page.locator('a[href*="evil"], a[href^="javascript"]')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a page from the future is not believed', async ({ page }) => {
  await page.goto(
    grab({
      t: 'Assigned\nMissing\nDone\nThis week\n0\nNext week\n0\nLater\n0\nNo work due',
      u: 'https://classroom.google.com/u/0/a/not-turned-in/all',
      l: 3787000000000,
    }),
  );
  await expect(page.getByRole('heading', { name: 'That page did not come through' })).toBeVisible();
});

test('typing a date by keyboard saves it once, at the end', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: /#1-5/ }).click();
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  const due = page.getByLabel('Due', { exact: true });
  const saved = () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem('duebird.v1') ?? '{}').items[0].edits.due?.date,
    );
  await due.focus();
  await due.pressSequentially('1020');
  expect(await saved()).toBeUndefined();
  await due.fill('2027-10-20');
  await due.press('Enter');
  await expect.poll(saved).toBe('2027-10-20');
});

test('undo takes back its own change and no other', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: /#1-5/ }).click();
  await page.getByRole('button', { name: 'Handed in', exact: true }).click();
  const undo = page.getByRole('button', { name: 'Undo' });
  await expect(undo).toBeVisible();
  await page.getByRole('link', { name: 'Me', exact: true }).click();
  await page.getByLabel(/Day first/).check();
  await expect(undo).toBeHidden();
});

test('full storage keeps the list and says so', async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    for (let size = 1_000_000; size >= 1; size = Math.floor(size / 2)) {
      try {
        for (let i = 0; ; i++) localStorage.setItem(`fill${size}-${i}`, 'x'.repeat(size));
      } catch {
        // full at this size, go on with half
      }
    }
  });
  await page.getByRole('button', { name: /#1-5/ }).click();
  await page.getByRole('button', { name: 'Handed in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('could not be saved');
  await expect(page.getByRole('button', { name: 'Start over' })).toHaveCount(0);
  await expect(page.getByText('Handed in: ')).toHaveCount(0);
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) if (k.startsWith('fill')) localStorage.removeItem(k);
  });
  await page.getByRole('button', { name: 'Handed in', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('restoring asks first, refuses a damaged file, and can be undone', async ({ page }) => {
  await start(page);
  const good = await page.evaluate(() => localStorage.getItem('duebird.v1') ?? '');
  await page.goto('/#me');
  const file = page.getByLabel('Restore a backup');
  const put = (text: string) =>
    file.setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  for (const bad of [{ pace: null }, { pace: { a: 1 } }, { settings: { daysOff: [5] } }]) {
    await put(JSON.stringify({ ...JSON.parse(good), ...bad }));
    await expect(page.getByText(/damaged/)).toBeVisible();
  }
  const other = JSON.parse(good);
  other.items[0].sightings[0].title = 'From the backup';
  await put(JSON.stringify(other));
  await page.getByRole('button', { name: 'Replace my list' }).click();
  await page.getByRole('link', { name: 'All work' }).click();
  await expect(page.getByText('From the backup')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('From the backup')).toBeHidden();
});

test('erasing removes everything', async ({ page }) => {
  await start(page);
  await page.evaluate(() => localStorage.setItem('duebird.connect', '1111-1111'));
  await page.getByRole('link', { name: 'Me', exact: true }).click();
  await page.getByRole('button', { name: 'Erase my list' }).click();
  await page.getByRole('button', { name: 'Really erase everything' }).click();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage))).toEqual([]);
});

test('work without a class can get one, and later work is not dragged along', async ({ page }) => {
  await start(page, 'worksheet 3 due tomorrow');
  await page.getByRole('button', { name: /Worksheet 3/ }).click();
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await page.getByRole('combobox', { name: /^Class/ }).selectOption('+');
  await page.getByLabel('Name of the class').fill('Math');
  await page.getByLabel('Name of the class').press('Enter');
  await expect(page.getByRole('button', { name: /Worksheet 3.*Math/ })).toBeVisible();
});

test('the keyboard never loses its place', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: /#1-5/ }).click();
  const focused = () => page.evaluate(() => document.activeElement?.textContent ?? '');
  await page.getByRole('button', { name: /^Try #/ }).press('Enter');
  await expect.poll(focused).toBe('Got it');
  await page.getByRole('button', { name: 'Got it' }).press('Enter');
  await expect.poll(focused).toMatch(/^Try #/);
  await page.getByRole('button', { name: 'Handed in', exact: true }).press('Enter');
  await expect.poll(focused).toMatch(/clear/i);
});

test('the sample timer stays in the sample', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open the sample week' }).click();
  await page.getByRole('button', { name: /Read Ch/ }).click();
  await page.getByRole('button', { name: /^(?:Try|Next: ) ?Ch/ }).click();
  await page.getByRole('button', { name: 'Start my own' }).click();
  expect(await page.evaluate(() => localStorage.getItem('duebird.timer'))).toBeNull();
});

test('a big calendar stays quick', async ({ page }) => {
  await page.goto('/#add');
  const day = (n: number) =>
    new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10).replace(/-/g, '');
  const ev = Array.from(
    { length: 4500 },
    (_, i) =>
      `BEGIN:VEVENT\nUID:${i}\nSUMMARY:Lesson ${i} worksheet [Biology]\nDTSTART;VALUE=DATE:${day(1 + (i % 300))}\nEND:VEVENT`,
  );
  await page.getByLabel('Open a calendar file').setInputFiles({
    name: 'c.ics',
    mimeType: 'text/calendar',
    buffer: Buffer.from(`BEGIN:VCALENDAR\n${ev.join('\n')}\nEND:VCALENDAR`),
  });
  await expect(page.getByText(/more than 500 pieces/)).toBeVisible();
  await page.getByRole('button', { name: /^Add \d/ }).click();
  const t = Date.now();
  await page.goto('about:blank');
  await page.goto('/');
  await page.locator('.rows').first().waitFor();
  expect(Date.now() - t).toBeLessThan(2500);
});

test('a page that finishes work says so before it does', async ({ page }) => {
  await page.goto(grab({ t: item, u: 'https://classroom.google.com/c/x/a/abc/details' }));
  await page.getByRole('button', { name: /^Add 1/ }).click();
  await page.goto('about:blank');
  await page.goto(
    grab({
      t: item.replace('Assigned', 'Turned in'),
      u: 'https://classroom.google.com/c/x/a/abc/details',
    }),
  );
  await expect(page.getByText('they will leave your list')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yes, 1 handed in' })).toBeVisible();
});

test('finished, but Turn in was never pressed', async ({ page }) => {
  const mine = item.replace('Bring gloves', 'Write the report');
  const u = 'https://classroom.google.com/c/x/a/abc/details';
  await page.clock.install({ time: new Date('2026-10-13T18:00:00') });
  await page.goto(grab({ t: mine, u, l: new Date('2026-10-13T17:59:00').getTime() }));
  await page.getByRole('button', { name: /^Add 1/ }).click();
  await page.getByRole('button', { name: /Cell lab/ }).click();
  await page.getByRole('button', { name: 'Handed in', exact: true }).click();
  await expect(page.getByText('Did you press Turn in?')).toHaveCount(0);
  await page.clock.setSystemTime(new Date('2026-10-13T21:00:00'));
  await page.goto('about:blank');
  await page.goto(grab({ t: mine, u, l: new Date('2026-10-13T20:59:00').getTime() }));
  await page.getByRole('button', { name: /^(?:Add|Save)/ }).click();
  await expect(page.locator('.reasons li').first()).toContainText('Did you press Turn in?');
  await expect(page.getByRole('link', { name: 'Open it' })).toHaveAttribute('href', u);
  await page.getByRole('button', { name: 'Turned in now' }).click();
  await expect(page.getByText('Did you press Turn in?')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'It was on paper' }).click();
  await expect(page.getByText('Did you press Turn in?')).toHaveCount(0);
});

test('old finished work is folded, not lost', async ({ page }) => {
  await start(page, 'bio lab 1 due tomorrow');
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('duebird.v1') ?? '{}');
    const [one] = s.items;
    for (let n = 2; n <= 12; n++) {
      const due = { date: `2026-09-${String(n).padStart(2, '0')}` };
      s.items.push({
        ...one,
        id: `x${n}`,
        finishedAt: one.added,
        sightings: [{ ...one.sightings[0], title: `Lab ${n}`, due }],
      });
    }
    localStorage.setItem('duebird.v1', JSON.stringify(s));
  });
  await page.reload();
  await page.getByRole('link', { name: 'All work' }).click();
  await expect(page.locator('.row')).toHaveCount(6);
  await expect(page.locator('.row').nth(1)).toContainText('Lab 12');
  await page.getByRole('button', { name: 'Show 6 older' }).click();
  await expect(page.locator('.row')).toHaveCount(12);
  await expect(page.getByText('your browser is too old')).toHaveCount(0);
});

test('a browser that cannot run it gets a reason, not a blank page', async ({ page }) => {
  await page.route('**/assets/*.js', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: '(?<' }),
  );
  await page.goto('/');
  await expect(page.getByText('your browser is too old')).toBeVisible();
});

test('handing work in brings the sky back into view', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open the sample week' }).click();
  const top = () => page.evaluate(() => Math.round(scrollY));
  await page.getByRole('button', { name: /p\. 214/ }).click();
  const done = page.getByRole('button', { name: 'Handed in', exact: true });
  await page.evaluate(() => scrollTo(0, 400));
  expect(await top()).toBeGreaterThan(100);
  await done.click();
  await expect.poll(top).toBe(0);
  await expect(page.locator('h1')).toBeInViewport();
});
