/**
 * 040 T049 (quickstart): switching the main callsign end to end. An entrant with an approved alias
 * makes it their main callsign from the account page; the board and entrant page show it within a
 * minute; the old callsign still signs in and its entrant link lands on the new one. An organiser
 * switches back with a reason and the entrant sees the notice. Axe on the account and organiser
 * account pages. Runs at desktop and phone widths (the two Playwright projects); each project uses
 * its own copy of WAE 2027.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { checkPage } from './a11y-helpers.js';
import { cli, registerViaUi, setRegistrationMode, signInViaUi, sql, uniqueCallsign, useClock } from './helpers.js';

const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
const dir = mkdtempSync(join(tmpdir(), 'wa-primary-'));
let opened: string | null = null;

// Other specs share the e2e database: the copy goes back to draft so it leaves their boards and uploads.
test.afterEach(() => {
  if (opened) sql(`UPDATE contests SET status = 'draft' WHERE id = '${opened}'`);
  opened = null;
});

function registerCopy(project: string): string {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  const id = `primary-${project.split('-')[0]}`;
  const rules = JSON.parse(readFileSync('contests/presets/wae-2027.json', 'utf8')) as Record<string, unknown>;
  const file = join(dir, `${id}.json`);
  writeFileSync(file, JSON.stringify({ ...rules, id, title: `Main Callsign Test 2027 (${project})` }));
  cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'e2e']);
  opened = id;
  return id;
}

async function boardCallsigns(page: Page, contestId: string): Promise<string[]> {
  const r = await page.request.get(`/api/v1/contests/${contestId}/boards/overall`);
  expect(r.ok()).toBe(true);
  return JSON.stringify(await r.json()).match(/"callsign":"([^"]+)"/g) ?? [];
}

test('an entrant switches their main callsign; an organiser switches it back', async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  const contestId = registerCopy(info.project.name);
  setRegistrationMode('lists');

  // 2E0-style registration on the members list, with a log uploaded.
  const oldCall = uniqueCallsign('G');
  const newCall = uniqueCallsign('M');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${oldCall}', '', 0, 1, 'e2e')`);
  await useClock(page, NOW);
  const key = await registerViaUi(page, oldCall);
  await useClock(page, NOW);
  const file = join(dir, `${oldCall}.adi`);
  writeFileSync(file, toAdif(makeTestRecords({ count: 200, seed: 40, call: oldCall })));
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(file);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => boardCallsigns(page, contestId), { timeout: 60_000 }).toContain(`"callsign":"${oldCall}"`);

  // The organiser approves the alias.
  cli('entrants', ['aliases', 'add', oldCall, newCall, '--reason', 'e2e: licence upgrade']);

  // The entrant switches from the account page.
  await page.goto('/account');
  await page.getByRole('button', { name: `Make this my main callsign (${newCall})` }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: `Make ${newCall} your main callsign?` })).toBeVisible();
  await dialog.getByRole('button', { name: `Make ${newCall} my main callsign` }).click();
  await expect(page.getByText(`Your main callsign is now ${newCall}.`)).toBeVisible();
  await checkPage(page, `${info.project.name} account after a switch`);

  // The board and the entrant page show the new callsign within a minute.
  await expect.poll(() => boardCallsigns(page, contestId), { timeout: 60_000 }).toContain(`"callsign":"${newCall}"`);
  expect(await boardCallsigns(page, contestId)).not.toContain(`"callsign":"${oldCall}"`);

  // The old entrant link lands on the new one.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/contests/${contestId}/entrants/${oldCall}`);
  await expect(visitor).toHaveURL(new RegExp(`/contests/${contestId}/entrants/${newCall}$`));
  await expect(visitor.getByText(newCall, { exact: true }).first()).toBeVisible();
  await visitor.context().close();

  // Sign out, and sign in again under the old callsign with the same key.
  await page.goto('/account');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await signInViaUi(page, oldCall, key);
  const me = await page.evaluate(async () => ((await (await fetch('/api/v1/me')).json()) as { principal: { callsign: string } }).principal.callsign);
  expect(me).toBe(newCall);

  // An organiser switches it back with a reason.
  const orgPage = await (await browser.newContext()).newPage();
  setRegistrationMode('open');
  const org = uniqueCallsign('M');
  await registerViaUi(orgPage, org);
  cli('admin', ['organisers', 'add', org, '--reason', 'e2e primary callsign']);
  await orgPage.goto(`/organiser/accounts/${oldCall}`);
  await expect(orgPage.getByRole('heading', { level: 1, name: newCall })).toBeVisible();
  await checkPage(orgPage, `${info.project.name} organiser account`);
  await orgPage.getByRole('button', { name: new RegExp(`^Make main callsign.*${oldCall}`) }).click();
  const orgDialog = orgPage.getByRole('dialog');
  await orgDialog.getByLabel('Reason (for the audit trail)').fill('e2e: asked to switch back');
  await orgDialog.getByRole('button', { name: `Make ${oldCall} the main callsign` }).click();
  await expect(orgDialog).toBeHidden();
  await expect(orgPage.getByRole('heading', { level: 1, name: oldCall })).toBeVisible();
  await orgPage.context().close();

  // The entrant sees the notice on their next visit.
  await page.goto('/account');
  await expect(page.getByText(`An organiser changed your main callsign from ${newCall} to ${oldCall}: e2e: asked to switch back.`)).toBeVisible();
  await checkPage(page, `${info.project.name} account with the notice`);
});
