/** 004 T035 (US1): register, the key shown once, sign in on another browser, sign out everywhere. */
import { expect, test } from '@playwright/test';
import { registerViaUi, setRegistrationMode, signInViaUi, uniqueCallsign } from './helpers.js';

test.beforeAll(() => setRegistrationMode('open'));

test('register, sign in elsewhere, then sign out everywhere', async ({ page, browser }) => {
  const call = uniqueCallsign();
  const key = await registerViaUi(page, call);
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Your account' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: call })).toBeVisible();

  // The key is never shown again.
  await page.reload();
  await expect(page.getByTestId('access-key')).toHaveCount(0);
  // Let the page's own loads finish (the QRZ logbooks section loads late), so the request below is
  // the first to meet the ended session rather than one of them.
  await page.waitForLoadState('networkidle');

  const other = await browser.newContext();
  const phone = await other.newPage();
  await signInViaUi(phone, call, key.toLowerCase().replaceAll('-', ' '));
  await phone.getByRole('button', { name: 'Sign out everywhere' }).click();
  await expect(phone).toHaveURL(/\/$/);

  // The first browser's next request finds its session gone.
  await page.getByRole('button', { name: 'Replace my access key' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Your session has ended' })).toBeVisible();
  await other.close();
});
