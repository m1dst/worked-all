/**
 * 038 T038 (quickstart §1–§5): the organiser Accounts pages end to end.
 * An organiser lists and searches accounts, opens one, suspends it (the member, signed in
 * elsewhere, is signed out) and restores it; their own and another organiser's accounts offer no
 * actions, and the API refuses a delete of another organiser; deleting an account leaves the
 * callsign reserved. Axe and target size on both pages in light and dark, and nothing scrolls
 * sideways at 320 px.
 */
import { expect, test, type Page } from '@playwright/test';
import { checkPage } from './a11y-helpers.js';
import { cli, registerViaUi, setRegistrationMode, signInViaUi, sql, uniqueCallsign } from './helpers.js';

test.beforeAll(() => setRegistrationMode('open'));

async function organiser(page: Page, reason: string): Promise<string> {
  const call = uniqueCallsign('M');
  await registerViaUi(page, call);
  cli('admin', ['organisers', 'add', call, '--reason', reason]);
  return call;
}

/** The member's own view of whether they're signed in: GET /api/v1/me answers 200 or 401. */
async function meStatus(page: Page): Promise<number> {
  return page.evaluate(async () => (await fetch('/api/v1/me')).status);
}

async function noSideways(page: Page, label: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${label} overflows by ${overflow}px`).toBeLessThanOrEqual(0);
}

async function act(page: Page, button: string, reason: string, typed?: string) {
  await page.getByRole('button', { name: button, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Reason (for the audit trail)').fill(reason);
  if (typed) await dialog.getByLabel(`Type ${typed} to confirm`).fill(typed);
  await dialog.getByRole('button', { name: button, exact: true }).click();
  await expect(dialog).toBeHidden();
}

test('Accounts: list, search, one account, suspend and restore, safeguards and delete', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const me = await organiser(page, 'e2e accounts');

  const memberPage = await (await browser.newContext()).newPage();
  const member = uniqueCallsign('G');
  const key = await registerViaUi(memberPage, member);
  const alias = uniqueCallsign('G');
  sql(`INSERT INTO player_aliases (player_id, callsign, status, created_at) SELECT id, '${alias}', 'approved', 0 FROM players WHERE callsign = '${member}'`);

  const otherPage = await (await browser.newContext()).newPage();
  const other = await organiser(otherPage, 'e2e accounts, second organiser');

  // §1 The list, from the organiser page, with search by callsign and by alias.
  await page.goto('/organiser');
  await page.getByRole('link', { name: 'Open accounts' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Accounts' })).toBeVisible();
  await page.getByLabel('Callsign or alias').fill(member);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`q=${member.replace('/', '%2F')}`));
  const table = page.getByRole('table');
  await expect(table.getByRole('link', { name: member })).toBeVisible();
  await page.getByLabel('Callsign or alias').fill(alias);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(table.getByText(`(alias ${alias})`)).toBeVisible();

  // A member who isn't an organiser is told the page is for organisers.
  await memberPage.goto('/organiser/accounts');
  await expect(memberPage.getByText(/This page is for the club's organisers/)).toBeVisible();

  // §2 One account.
  await table.getByRole('link', { name: member }).click();
  await expect(page.getByRole('heading', { level: 1, name: member })).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Aliases' })
      .getByRole('listitem')
      .filter({ hasText: `${alias} (approved)` }),
  ).toBeVisible();

  // §3 Suspend: the member, signed in elsewhere, is signed out and can't sign in; then restore.
  expect(await meStatus(memberPage)).toBe(200);
  await act(page, 'Suspend', 'e2e: logs under review');
  await expect(page.getByText(`${member}'s account is suspended.`)).toBeVisible();
  await expect(page.getByRole('region', { name: 'History' }).getByText(new RegExp(`Suspended by ${me}`))).toBeVisible();
  expect(await meStatus(memberPage)).toBe(401);
  await act(page, 'Restore', 'e2e: logs checked');
  await expect(page.getByText(`${member}'s account is active again.`)).toBeVisible();
  await signInViaUi(memberPage, member, key);

  // §4 Safeguards: your own account and another organiser's offer no actions; the API refuses too.
  await page.goto(`/organiser/accounts/${me}`);
  await expect(page.getByRole('link', { name: 'your account page' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Suspend|Delete account)$/ })).toHaveCount(0);
  await page.goto(`/organiser/accounts/${other}`);
  await expect(page.getByText(`${other} is an organiser. Remove the organiser role first`, { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Suspend|Delete account)$/ })).toHaveCount(0);
  const refused = await page.evaluate(async (call) => {
    const r = await fetch(`/api/v1/organiser/accounts/${call}/delete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ confirm: call, reason: 'e2e: should be refused' }),
    });
    return { status: r.status, body: (await r.json()) as { error?: { details?: { reason?: string } } } };
  }, other);
  expect(refused.status).toBe(409);
  expect(refused.body.error?.details?.reason).toBe('target_organiser');

  // §5 Delete: a wrong callsign is refused; afterwards the account shows deleted and stays reserved.
  await page.goto(`/organiser/accounts/${member}`);
  await page.getByRole('button', { name: 'Delete account', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/stays reserved/)).toBeVisible();
  await dialog.getByLabel('Reason (for the audit trail)').fill('e2e: asked to be removed');
  await dialog.getByLabel(`Type ${member} to confirm`).fill('G0NOPE');
  await dialog.getByRole('button', { name: 'Delete account', exact: true }).click();
  await expect(dialog.getByText(`Type ${member} to confirm.`)).toBeVisible();
  await dialog.getByLabel(`Type ${member} to confirm`).fill(member);
  await dialog.getByRole('button', { name: 'Delete account', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('link', { name: 'Issue a recovery code to restore it' })).toBeVisible();

  const again = await (await browser.newContext()).newPage();
  await again.goto('/register');
  await again.getByLabel('Your callsign').fill(member);
  await again.getByRole('button', { name: 'Register' }).click();
  await expect(again.getByText(`${member} is already registered.`, { exact: false })).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the Accounts pages pass axe and target size in the ${scheme} scheme, and fit 320 px`, async ({ page }) => {
    test.setTimeout(90_000);
    await organiser(page, `e2e accounts ${scheme}`);
    const member = uniqueCallsign('G');
    sql(`INSERT INTO players (callsign, created_at, updated_at) VALUES ('${member}', 0, 0)`);
    await page.emulateMedia({ colorScheme: scheme });
    for (const path of ['/organiser/accounts', `/organiser/accounts/${member}`]) {
      await page.goto(path);
      await expect(page.getByText(/^Loading/)).toHaveCount(0);
      await checkPage(page, `${scheme} ${path}`);
      await page.setViewportSize({ width: 320, height: 720 });
      await noSideways(page, `${scheme} ${path} at 320 px`);
      await page.setViewportSize({ width: 1280, height: 800 });
    }
  });
}
