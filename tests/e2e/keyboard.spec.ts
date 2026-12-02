/**
 * 004 T053 (US3 AS2, FR-038): register, replace the key, enter a contest and withdraw, using the
 * keyboard alone. Focus is always visible, the skip link works, the page heading takes focus after
 * navigation, and the key dialog keeps focus inside and returns it to the button that opened it.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { cli, ownAddress, setRegistrationMode, sql, uniqueCallsign } from './helpers.js';

test.beforeAll(() => {
  cli('refdata', ['contest', 'register', 'contests/presets/wae-2027.json', '--status', 'open', '--reason', 'e2e']);
});

/** Presses Tab until `target` has focus (at most 60 times), checking the focus is visible. */
async function tabTo(page: Page, target: Locator, key: 'Tab' | 'Shift+Tab' = 'Tab') {
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) {
      const outline = await target.evaluate((el) => getComputedStyle(el).outlineStyle);
      expect(outline, 'focus must be visible').not.toBe('none');
      return;
    }
    await page.keyboard.press(key);
  }
  throw new Error(`Could not reach ${target} with ${key}`);
}

test('keyboard only: register, replace the key, enter and withdraw', async ({ page }) => {
  const call = uniqueCallsign();
  setRegistrationMode('lists');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
  await ownAddress(page);
  await page.goto('/');
  await expect(page.locator('main h1')).toBeVisible();

  // Skip link first.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);

  // Header → Register; the heading takes focus.
  await tabTo(page, page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Register' }), 'Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Register' })).toBeFocused();

  await tabTo(page, page.getByLabel('Your callsign'));
  await page.keyboard.type(call);
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  // Focus stays in the modal dialog.
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('dialog') || document.activeElement === document.body)).toBe(true);
  }
  await tabTo(page, page.getByRole('checkbox', { name: /I have saved my access key/ }));
  await page.keyboard.press('Space');
  await tabTo(page, page.getByRole('button', { name: 'Continue' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Your account' })).toBeVisible();

  // Replace the key: focus returns to the button afterwards.
  const replace = page.getByRole('button', { name: 'Replace my access key' });
  await tabTo(page, replace);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await tabTo(page, page.getByRole('checkbox', { name: /I have saved my access key/ }));
  await page.keyboard.press('Space');
  await tabTo(page, page.getByRole('button', { name: 'Continue' }));
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(replace).toBeFocused();

  // Enter WAE 2027 and withdraw.
  await page.goto('/contests/wae-2027/enter');
  await tabTo(page, page.getByRole('button', { name: 'Enter', exact: true }));
  await page.keyboard.press('Enter');
  await expect(page.getByText(/Entered ✓/)).toBeVisible();
  await tabTo(page, page.getByRole('button', { name: 'Withdraw' }));
  await page.keyboard.press('Enter');
  await expect(page.getByText('Withdrawn. You can enter again until uploads close.')).toBeVisible();
});
