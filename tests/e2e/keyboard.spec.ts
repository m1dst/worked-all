/**
 * 004 T053 (US3 AS2, FR-038): register, replace the key, enter a contest and withdraw, using the
 * keyboard alone. Focus is always visible, the skip link works, the page heading takes focus after
 * navigation, and the key dialog keeps focus inside and returns it to the button that opened it.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { cli, ownAddress, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock, mainNav } from './helpers.js';

test.beforeAll(() => {
  cli('refdata', ['contest', 'register', 'contests/presets/wae-2027.json', '--status', 'open', '--reason', 'e2e']);
});

/** Presses Tab until `target` has focus (at most 120 times: the upload page has the QRZ panel and a card per open contest), checking the focus is visible. */
async function tabTo(page: Page, target: Locator, key: 'Tab' | 'Shift+Tab' = 'Tab') {
  for (let i = 0; i < 120; i++) {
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

  // Header → Register; the heading takes focus. At phone width the sections are behind the Menu button (021).
  const menu = page.getByRole('button', { name: 'Menu' });
  const register = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Register' });
  if (await menu.isVisible()) {
    await tabTo(page, menu, 'Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await tabTo(page, register);
  } else await tabTo(page, register, 'Shift+Tab');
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

// 005 T053 (SC-010): choose a log, preview it and upload it with the keyboard alone.
test('keyboard only: upload a log', async ({ page }) => {
  test.setTimeout(90_000);
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  const call = uniqueCallsign('G');
  setRegistrationMode('lists');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
  const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  const file = join(mkdtempSync(join(tmpdir(), 'wa-kb-')), 'log.adi');
  writeFileSync(file, toAdif(makeTestRecords({ count: 200, seed: 11, call })));

  await page.goto('/upload');
  const input = page.getByLabel('Log file (ADIF)');
  await expect(input).toBeEnabled();
  await tabTo(page, input);
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('Space');
  await (await chooser).setFiles(file);
  await expect(page.getByRole('heading', { name: 'What this log adds (preview)' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('status').filter({ hasText: 'Preview ready' })).toBeVisible();
  const send = page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ });
  await tabTo(page, send);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
  const mine = page.getByRole('link', { name: /Your contacts in Worked All Europe 2027/ });
  await tabTo(page, mine);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Your contacts', level: 1 })).toBeVisible();
});

// 006 T036 (SC-006): home → leaderboard → search → an entrant's page → Hall of Fame by keyboard.
test('keyboard only: the public journey', async ({ page, browser }) => {
  test.setTimeout(90_000);
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  const call = uniqueCallsign('G');
  setRegistrationMode('lists');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
  const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  const file = join(mkdtempSync(join(tmpdir(), 'wa-kb6-')), 'log.adi');
  writeFileSync(file, toAdif(makeTestRecords({ count: 200, seed: 41, call })));
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(file);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });

  const v = await (await browser.newContext()).newPage();
  await useClock(v, NOW);
  await v.goto('/');
  const full = v.getByRole('link', { name: /^Full leaderboard/ }).first();
  await expect(full).toBeVisible();
  await tabTo(v, full);
  await v.keyboard.press('Enter');
  const search = v.getByLabel('Find a callsign');
  await expect(search).toBeVisible();
  await tabTo(v, search);
  await v.keyboard.type(call);
  await expect(v.getByText(/1 of \d+ entrants/)).toBeVisible();
  const link = v.getByRole('table').getByRole('link', { name: call, exact: true });
  await tabTo(v, link);
  await v.keyboard.press('Enter');
  await expect(v.getByRole('heading', { name: call, level: 1 })).toBeVisible();
  const hof = (await mainNav(v)).getByRole('link', { name: 'Hall of Fame' });
  if (await hof.isVisible()) {
    await tabTo(v, hof);
    await v.keyboard.press('Enter');
    await expect(v.getByRole('heading', { name: 'Hall of Fame', level: 1 })).toBeVisible();
  }
});

// 007 T045 (SC-009): contest → Results → a winner's certificate → Print; verify a reference.
test('keyboard only: results, a certificate and verification', async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  const id = `k7-${info.project.name}`;
  const rules = JSON.parse(readFileSync('contests/presets/wae-2027.json', 'utf8')) as Record<string, unknown>;
  const file = join(mkdtempSync(join(tmpdir(), 'wa-kb7-')), `${id}.json`);
  writeFileSync(file, JSON.stringify({ ...rules, id, title: `Keyboard Results ${info.project.name}` }));
  cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'e2e']);
  const call = uniqueCallsign('G');
  setRegistrationMode('lists');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
  const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  const log = join(mkdtempSync(join(tmpdir(), 'wa-kb7-')), 'log.adi');
  writeFileSync(log, toAdif(makeTestRecords({ count: 200, seed: 51, call })));
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(log);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
  sql(`UPDATE contests SET status = 'judging' WHERE id = '${id}'`);
  cli('results', ['finalise', id, '--reason', 'e2e', '--yes']);

  const v = await (await browser.newContext()).newPage();
  await useClock(v, NOW);
  await v.addInitScript(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed++;
    };
  });
  await v.goto(`/contests/${id}`);
  const tab = v.getByRole('navigation', { name: 'Contest' }).getByRole('link', { name: 'Results' });
  await tabTo(v, tab);
  await v.keyboard.press('Enter');
  const winner = v.getByRole('region', { name: 'Awards' }).getByRole('link', { name: call, exact: true });
  await expect(winner.first()).toBeVisible();
  await tabTo(v, winner.first());
  await v.keyboard.press('Enter');
  const print = v.getByRole('button', { name: 'Print' });
  await expect(print).toBeVisible();
  await tabTo(v, print);
  await v.keyboard.press('Enter');
  expect(await v.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  const ref = /\/certificates\/([0-9A-Z]{12})$/.exec(v.url())![1]!;

  await v.goto('/verify');
  const field = v.getByLabel('Certificate reference');
  await tabTo(v, field);
  await v.keyboard.type(ref);
  await v.keyboard.press('Enter');
  await expect(v.getByRole('status')).toContainText(`Valid: certificate of achievement for ${call}`);
});
