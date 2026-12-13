/** 006 T036 (US4): an organiser imports a synthetic archived scheme; it appears as published. */
import { expect, test } from '@playwright/test';
import { cli } from './helpers.js';

test.beforeAll(() => {
  cli('archive', ['import', 'apps/worker/test/fixtures/archive/wac-2015.json', '--reason', 'e2e']);
});

test('an archived scheme in the Hall of Fame, shown as published', async ({ page }) => {
  await page.goto('/hall-of-fame');
  await expect(page.getByRole('heading', { name: '2015', level: 2 })).toBeVisible();
  await expect(page.getByText('100W category: G0ZAA')).toBeVisible();
  await page.getByRole('link', { name: /Worked All Countries 2015/ }).click();
  await expect(page.getByText('Shown as published at the time; not re-scored.')).toBeVisible();
  const t = page.getByRole('table', { name: '10W category' });
  await expect(t.getByRole('row')).toHaveCount(6);
  await expect(t.getByText('1,204 pts')).toBeVisible();
});

test('a Hall of Fame card opens its scheme from anywhere on it; a winner still opens QRZ.com', async ({ page }) => {
  await page.goto('/hall-of-fame');
  const card = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: /Worked All Countries 2015/ }) });
  // The winner link sits above the stretched title link: it is what a click on it reaches.
  const qrz = card.getByRole('link', { name: 'G0ZAA on QRZ.com (opens in a new tab)' });
  await expect(qrz).toHaveAttribute('href', 'https://www.qrz.com/db/G0ZAA');
  // Measured in view: other contests' cards may come first, pushing this one below the fold.
  await card.scrollIntoViewIfNeeded();
  const box = (await qrz.boundingBox())!;
  expect(
    await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('a')?.getAttribute('href'), [box.x + box.width / 2, box.y + box.height / 2]),
  ).toBe('https://www.qrz.com/db/G0ZAA');
  // An empty part of the card (its bottom right corner) opens the scheme (owner, 2026-12-13).
  const c = (await card.boundingBox())!;
  await card.click({ position: { x: c.width - 8, y: c.height - 8 } });
  await expect(page).toHaveURL(/\/hall-of-fame\/wac-2015$/);
  await expect(page.getByText('Shown as published at the time; not re-scored.')).toBeVisible();
});
