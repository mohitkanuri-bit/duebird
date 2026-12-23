// Records docs/demo.gif from the running app. Needs ffmpeg.
// npm run build && npm run preview, then in another window: node scripts/demo.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const size = { width: 390, height: 700 };
const dir = mkdtempSync(join(tmpdir(), 'duebird-'));
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: size,
  locale: 'en-US',
  timezoneId: 'America/Los_Angeles',
  recordVideo: { dir, size },
});
const page = await context.newPage();
const born = Date.now();
await page.clock.install({ time: new Date('2026-10-13T19:10:00-07:00') });
await page.goto('http://localhost:4173/');
await page.getByRole('button', { name: 'Open the sample week' }).click();
await page.addStyleTag({
  content: `.sample { display: none !important }
    #tap { position: fixed; z-index: 99; width: 44px; height: 44px; margin: -22px; border-radius: 50%;
      background: #ffc53d99; pointer-events: none; opacity: 0; transition: opacity .15s }`,
});
await page.evaluate(() => {
  const dot = document.createElement('div');
  dot.id = 'tap';
  document.body.append(dot);
  scrollTo(0, 0);
});
const wait = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));
/** Shows where the finger goes, so a viewer can follow. */
const tap = async (/** @type {string | RegExp} */ name, exact = true) => {
  const button = page.getByRole('button', { name, exact }).first();
  const [y, high] = [(await button.boundingBox())?.y ?? 0, size.height];
  // Scroll the way a thumb does, and keep clear of the bar and the message at the bottom.
  if (y > high * 0.72)
    await page.evaluate((by) => scrollBy({ top: by, behavior: 'smooth' }), y - high * 0.5);
  await wait(700);
  const at = await button.boundingBox();
  if (!at) throw new Error(`Nothing to tap: ${name}`);
  await page.evaluate(
    ([x, y]) => {
      const dot = document.getElementById('tap');
      if (dot) dot.style.cssText = `left:${x}px;top:${y}px;opacity:1`;
    },
    [at.x + Math.min(at.width / 2, 120), at.y + at.height / 2],
  );
  await wait(450);
  await button.click();
  await page.evaluate(() => {
    const dot = document.getElementById('tap');
    if (dot) dot.style.opacity = '0';
  });
};
await wait(600);
const start = (Date.now() - born) / 1000;
await wait(1800);
await tap(/p\. 214/);
await wait(1500);
await tap('Handed in');
await wait(2600);
await tap(/Read Ch/);
await wait(1200);
await tap('Handed in');
await wait(2400);
await tap("It's sorted out");
await wait(4600);
const length = (Date.now() - born) / 1000 - start;
await context.close();
const video = await page.video()?.path();
if (!video) throw new Error('No video was recorded');
await browser.close();
execFileSync('ffmpeg', [
  ...['-y', '-loglevel', 'error', '-ss', start.toFixed(2), '-t', length.toFixed(2), '-i', video],
  '-vf',
  'fps=10,scale=300:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
  'docs/demo.gif',
]);
rmSync(dir, { recursive: true });
console.log(`docs/demo.gif, ${length.toFixed(1)} seconds`);
