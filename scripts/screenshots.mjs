// Takes the README pictures from the running app: npm run build && npm run preview, then node scripts/screenshots.mjs
import { chromium } from '@playwright/test';

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 780 },
  deviceScaleFactor: 2,
  locale: 'en-US',
  timezoneId: 'America/Los_Angeles',
  reducedMotion: 'reduce',
});
const page = await context.newPage();
await page.clock.install({ time: new Date('2026-10-13T19:10:00-07:00') });
const snap = async (/** @type {string} */ name) => {
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `docs/${name}.png` });
};
const row = (/** @type {RegExp} */ name) => page.getByRole('button', { name }).click();
const click = (/** @type {string} */ name) =>
  page.getByRole('button', { name, exact: true }).click();

await page.goto('http://localhost:4173/');
await page.getByLabel(/Type one piece of homework/).fill('chem p. 214 #1-29 odd due tomorrow');
await page.locator('.first').scrollIntoViewIfNeeded();
await page.waitForTimeout(200);
await page.getByLabel(/Type one piece of homework/).blur();
await page.evaluate(() => scrollTo(0, 330));
await page.screenshot({ path: 'docs/count.png' });
await click('Open the sample week');
await page.addStyleTag({ content: '.sample { display: none !important }' });
await snap('tonight');
await row(/p\. 214/);
for (const [unit, time, answer] of [
  ['Try #5', '02:00', 'Got it'],
  ['Try #15', '04:00', 'Got it'],
  ['Try #25', '01:00', "I'm stuck"],
]) {
  await click(unit ?? '');
  await page.clock.fastForward(time ?? 0);
  await click(answer ?? '');
}
await page.evaluate(() => scrollTo(0, 430));
await page.waitForTimeout(300);
await page.screenshot({ path: 'docs/three.png' });
await click('Handed in');
await row(/Read Ch/);
await click('Handed in');
await click("It's sorted out");
await page.clock.fastForward('00:20');
await page.waitForTimeout(500);
await snap('clear');
await browser.close();
