/** The first minute, on the device in the student's hand. */
import { expect, test } from '@playwright/test';

const TODO =
  'Classroom\nTo-do\nAssigned\nMissing\nDone\nAll classes\nNo due date\n0\nThis week\n1\nassignment\nMap quiz\nWorld History\nTomorrow, 11:59 PM\nNext week\n0\nLater\n0';

test('one tap pastes a copied school page, and the guide shows it is in', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/#add');
  await page.evaluate((t) => navigator.clipboard.writeText(t), TODO);
  await page.getByRole('button', { name: 'Paste what I copied' }).click();
  await expect(page.getByRole('heading', { name: 'Classroom to-do list: 1 to do' })).toBeVisible();
  await page.getByLabel('Just now').check();
  await page.getByRole('button', { name: 'Add 1' }).click();
  await page.getByRole('link', { name: 'Add', exact: true }).click();
  await expect(page.locator('summary').filter({ hasText: 'Google Classroom' })).toContainText(
    'read ',
  );
  await expect(page.locator('summary').filter({ hasText: 'Infinite Campus' })).not.toContainText(
    'read ',
  );
});

test('without permission to paste, it says what to do instead', async ({ page }) => {
  await page.goto('/#add');
  await page.evaluate(() => {
    navigator.clipboard.readText = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await page.getByRole('button', { name: 'Paste what I copied' }).click();
  await expect(page.getByText('Press and hold in the box')).toBeVisible();
});

test('the steps fit the device', async ({ page }, info) => {
  await page.goto('/#add');
  await page.locator('summary').filter({ hasText: 'Google Classroom' }).click();
  const phone = info.project.name === 'phone';
  await expect(page.getByText('Ctrl+A').first()).toBeVisible({ visible: !phone });
  await expect(page.getByText('"Select all"').first()).toBeVisible({ visible: phone });
});

test('the answer to the first line stays above a phone keyboard', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'only phones cover half the page with a keyboard');
  await page.goto('/');
  await page.getByLabel(/Type one piece of homework/).fill('chem p. 214 #1-29 odd due tomorrow');
  const claim = page.getByText('That is 15 problems, not 29.');
  await expect
    .poll(async () => {
      const box = await claim.boundingBox();
      return box ? box.y + box.height : 9999;
    })
    .toBeLessThan((page.viewportSize()?.height ?? 0) * 0.5);
});
