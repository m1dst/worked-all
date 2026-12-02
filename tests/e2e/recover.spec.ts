/** 004 T060 (US4): the organiser issues a code from the CLI; the entrant redeems it on the site. */
import { expect, test } from '@playwright/test';
import { cli, ownAddress, registerViaUi, setRegistrationMode, signInViaUi, uniqueCallsign } from './helpers.js';

test('recover a lost key with an organiser-issued code', async ({ page, browser }) => {
  setRegistrationMode('open');
  const call = uniqueCallsign();
  const oldKey = await registerViaUi(page, call);
  const out = cli('entrants', ['recovery', 'issue', call, '--reason', 'lost key (e2e)', '--json']);
  const code = (JSON.parse(out) as { code: string }).code;

  const other = await (await browser.newContext()).newPage();
  await ownAddress(other);
  await other.goto('/recover');
  await other.getByLabel('Callsign', { exact: true }).fill(call);
  await other.getByLabel('Recovery code').fill(code);
  await other.getByRole('button', { name: 'Get a new key' }).click();
  await expect(other.getByRole('heading', { name: 'Your new access key' })).toBeVisible();
  const newKey = (await other.getByTestId('access-key').textContent())!.trim();
  expect(newKey).not.toBe(oldKey);
  await other.getByRole('checkbox', { name: /I have saved my access key/ }).check();
  await other.getByRole('button', { name: 'Continue' }).click();
  await expect(other).toHaveURL(/\/account$/);

  const third = await (await browser.newContext()).newPage();
  await signInViaUi(third, call, newKey);
  await third.goto('/signin');
  await ownAddress(third);
  await third.getByLabel('Callsign', { exact: true }).fill(call);
  await third.getByLabel('Access key', { exact: true }).fill(oldKey);
  await third.getByRole('button', { name: 'Sign in' }).click();
  await expect(third.getByRole('alert')).toContainText('Callsign or access key is incorrect');
});
