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
