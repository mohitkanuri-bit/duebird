import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';

const TUESDAY = new Date('2026-10-13T19:10:00-07:00');

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => {
    throw e;
  });
  await page.clock.install({ time: TUESDAY });
});

const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
const TODO = `Classroom
To-do
Assigned
Missing
Done
No due date
0
This week
2
assignment
Cell membrane lab report
Biology 101
Friday, 11:59 PM
assignment
Vocabulary sheet 3
Spanish 2
Tomorrow, 8:00 AM
Next week
0
Later
0`;

test('one typed line shows what it can do, then lands on the list', async ({ page }) => {
  await page.goto('/');
  await expect(h1(page)).toHaveText('Am I done for tonight?');
  await page.getByLabel(/Type one piece of homework/).fill('chem p. 214 #1-29 odd due tomorrow');
  await expect(page.getByText('That is 15 problems, not 29.')).toBeVisible();
  await page.getByRole('button', { name: 'Put it on my list' }).click();
  await expect(h1(page)).toHaveText('One thing tonight.');
  await page.reload();
  await expect(h1(page)).toHaveText('One thing tonight.');
});

test('the sample week goes from two things to clear, for real', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open the sample week' }).click();
  await expect(h1(page)).toHaveText('Two things tonight.');

  await page.getByRole('button', { name: /Read Ch. 4-5/ }).click();
  await expect(
    page.getByText('The title does not say so, but there is a quiz in this.'),
  ).toBeVisible();
  await expect(page.locator('mark').first()).toHaveText('quiz');
  await page.getByRole('button', { name: 'Handed in' }).click();
  await expect(h1(page)).toHaveText('One thing tonight.');

  // Three First on the chemistry sheet
  await page.getByRole('button', { name: /p. 214/ }).click();
  await page.getByRole('button', { name: 'Try #5', exact: true }).click();
  await page.clock.fastForward('02:00');
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.getByRole('button', { name: 'Try #15', exact: true }).click();
  await page.clock.fastForward('04:00');
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.getByRole('button', { name: 'Try #25', exact: true }).click();
  await page.getByRole('button', { name: "I'm stuck" }).click();
  await expect(
    page.getByText(
      "8 problems you can do now, about 25 min. 5 problems wait behind one thing you're stuck on.",
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Handed in' }).click();

  // Two systems disagree about the lab
  await expect(h1(page)).toHaveText('Almost clear.');
  await page.getByRole('button', { name: 'See both' }).click();
  await expect(
    page.getByText(/Google Classroom says turned in. Infinite Campus says missing/),
  ).toBeVisible();
  await page.getByRole('button', { name: "It's sorted out" }).click();
  await expect(h1(page)).toHaveText("You're clear.");

  // None of it touched the student's own list
  await page.getByRole('button', { name: 'Start my own' }).click();
  await expect(h1(page)).toHaveText('Am I done for tonight?');
});

test('a pasted Classroom page becomes the list, and counts as checked only when it was fresh', async ({
  page,
}) => {
  await page.goto('/#add');
  await page.getByLabel(/Paste a whole school page/).fill(TODO);
  await page.getByRole('button', { name: 'Read it' }).click();
  await expect(page.getByRole('heading', { name: 'Classroom to-do list: 2 to do' })).toBeVisible();
  await page.getByLabel('Just now').check();
  await page.getByRole('button', { name: 'Add 2' }).click();
  await expect(h1(page)).toHaveText('One thing tonight.');
  await expect(page.getByText(/Google Classroom read 7:10 pm/)).toBeVisible();
  await page.getByRole('button', { name: /Vocabulary sheet 3/ }).click();
  await page.getByRole('button', { name: 'Handed in' }).click();
  await expect(h1(page)).toHaveText('Almost clear.');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(h1(page)).toHaveText('One thing tonight.');
  await page.getByRole('button', { name: 'Handed in' }).click();
  await page.getByRole('button', { name: "Yes, that's right" }).click();
  await expect(h1(page)).toHaveText("You're clear.");
});

test('the button reads a school page, frames included', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/#add');
  await page.locator('summary').filter({ hasText: 'the Duebird button' }).click();
  // A phone has no bar to drag to, so there the address is copied.
  await page.getByRole('button', { name: "Copy the button's address" }).click();
  await expect(page.getByText(/^Copied/)).toBeVisible();
  const link =
    info.project.name === 'phone'
      ? await page.evaluate(() => navigator.clipboard.readText())
      : await page.locator('a.grab').getAttribute('href');
  const js = decodeURIComponent((link ?? '').replace('javascript:', ''));
  const rows = TODO.split('\n')
    .map((l) => `<div>${l}</div>`)
    .join('');
  await context.route('https://school.test/**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: r.request().url().endsWith('inner')
        ? rows
        : '<nav>Menu</nav><iframe src="/inner"></iframe>',
    }),
  );
  const school = await context.newPage();
  await school.clock.install({ time: TUESDAY });
  await school.goto('https://school.test/');
  const [opened] = await Promise.all([context.waitForEvent('page'), school.evaluate(js)]);
  await expect(
    opened.getByRole('heading', { name: 'Classroom to-do list: 2 to do' }),
  ).toBeVisible();
  expect(opened.url()).not.toContain('grab');
});

test('a class link shows a classmate only what they are missing', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.getByLabel(/Type one piece of homework/).fill('bio lab safety sheet due friday');
  await page.getByRole('button', { name: 'Put it on my list' }).click();
  await page.getByRole('link', { name: 'All work' }).click();
  await page.getByRole('button', { name: 'Send to a classmate' }).click();
  await page.getByRole('button', { name: 'Copy the link' }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toContain('#class=');
  await page.goto('/#me');
  await page.getByRole('button', { name: 'Erase my list' }).click();
  await page.getByRole('button', { name: 'Really erase everything' }).click();
  await page.goto('about:blank');
  await page.goto(link);
  await expect(h1(page)).toHaveText('1 for Bio');
  await page.getByRole('button', { name: 'Add 1' }).click();
  await page.goto('about:blank');
  await page.goto(link);
  await expect(h1(page)).toHaveText('You have everything for Bio');
});

test('two tabs cannot erase each other', async ({ page, context }) => {
  await page.goto('/');
  await page.getByLabel(/Type one piece of homework/).fill('bio lab due friday');
  await page.getByRole('button', { name: 'Put it on my list' }).click();
  const other = await context.newPage();
  await other.clock.install({ time: TUESDAY });
  await other.goto('/#add');
  await other.getByLabel(/Paste a whole school page/).fill('spanish essay due tomorrow');
  await other.getByRole('button', { name: 'Read it' }).click();
  await other.getByRole('button', { name: 'Add 1' }).click();
  await page.getByRole('link', { name: 'All work' }).click();
  await expect(page.locator('.rows .title', { hasText: 'Essay' })).toBeVisible();
  await expect(page.locator('.rows .title', { hasText: /^Lab$/ })).toBeVisible();
});

test('backup, erase, restore', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel(/Type one piece of homework/).fill('bio lab due friday');
  await page.getByRole('button', { name: 'Put it on my list' }).click();
  await page.getByRole('link', { name: 'Me', exact: true }).click();
  const [d] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save a backup' }).click(),
  ]);
  const [cal] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Get the calendar file' }).click(),
  ]);
  expect(await readFile(await cal.path(), 'utf8')).toContain('BEGIN:VALARM');
  await page.getByRole('button', { name: 'Erase my list' }).click();
  await page.getByRole('button', { name: 'Really erase everything' }).click();
  await page
    .getByLabel('Restore a backup')
    .setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.getByText('not a Duebird backup')).toBeVisible();
  await page.getByLabel('Restore a backup').setInputFiles(await d.path());
  await page.getByRole('link', { name: 'All work' }).click();
  await expect(page.locator('.rows .title', { hasText: /^Lab$/ })).toBeVisible();
});

test('opens with no connection', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(h1(page)).toHaveText('Am I done for tonight?');
});

test('nothing is sent anywhere, and nothing overflows the screen', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost:4173/') && !/^(data|blob):/.test(r.url()))
      outside.push(r.url());
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open the sample week' }).click();
  for (const tab of ['All work', 'Add', 'Me', 'Tonight']) {
    await page.getByRole('link', { name: tab, exact: true }).click();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      tab,
    ).toBeLessThanOrEqual(0);
  }
  expect(outside).toEqual([]);
});
