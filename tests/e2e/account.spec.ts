/** 004 T075 (US7): download my data, then delete the account; the callsign stays reserved. */
import { expect, test } from '@playwright/test';
import { ownAddress, registerViaUi, setRegistrationMode, uniqueCallsign } from './helpers.js';

test('download my data, delete the account, and find the callsign reserved', async ({ page, browser }) => {
  setRegistrationMode('open');
  const call = uniqueCallsign();
  const key = await registerViaUi(page, call);

  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download my data' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`worked-all-${call}-data.json`);
  const text = await (await file.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString('utf8'));
  const data = JSON.parse(text) as { callsign: string };
  expect(data.callsign).toBe(call);
  expect(text).not.toContain(key.slice(3));
  expect(text).not.toMatch(/sha256:/);

  await page.getByRole('button', { name: 'Delete my account' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
  await dialog.getByLabel(`Type ${call} to confirm`).fill(call);
  await dialog.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Sign in' })).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await ownAddress(other);
  await other.goto('/register');
  await other.getByLabel('Your callsign').fill(call);
  await other.getByRole('button', { name: 'Register' }).click();
  await expect(other.getByRole('alert')).toContainText(`${call} is already registered`);
});
