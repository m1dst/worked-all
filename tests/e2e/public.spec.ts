/**
 * 006 T036 (US1–US3, SC-001, SC-003, SC-008): the public journey. Home → leaderboard → search →
 * entrant page → Hall of Fame; a withdrawal leaves the board at once; every request stays on this
 * site; on a throttled phone the leaderboard shows within 2 s and is at most two clicks from home.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { checkPage } from './a11y-helpers.js';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock, mainNav } from './helpers.js';

const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
const dir = mkdtempSync(join(tmpdir(), 'wa-pub-'));

test.beforeAll(() => {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  cli('refdata', ['contest', 'register', 'contests/presets/wae-2027.json', '--status', 'open', '--reason', 'e2e']);
  setRegistrationMode('lists');
});

async function entrantWithLog(page: Page, seed: number): Promise<string> {
  const call = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  const file = join(dir, `${call}.adi`);
  writeFileSync(file, toAdif(makeTestRecords({ count: 400, seed, call })));
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(file);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
  return call;
}

test('home → leaderboard → search → entrant page → Hall of Fame, all on this site', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const call = await entrantWithLog(page, 21);
  const other = await (await browser.newContext()).newPage();
  const second = await entrantWithLog(other, 22);

  const visitor = await (await browser.newContext()).newPage();
  const origins = new Set<string>();
  visitor.on('request', (r) => origins.add(new URL(r.url()).origin));
  await useClock(visitor, NOW);
  await visitor.goto('/');
  await visitor
    .getByRole('link', { name: /^Full leaderboard/ })
    .first()
    .click();
  const table = visitor.getByRole('table', { name: /Worked All Europe 2027: Overall/ });
  await expect(table).toBeVisible();
  await expect(table.getByRole('link', { name: call, exact: true })).toBeVisible();
  await visitor.getByLabel('Find a callsign').fill(call);
  await expect(visitor.getByText(/1 of \d+ entrants/)).toBeVisible();
  await table.getByRole('link', { name: call, exact: true }).click();
  await expect(visitor.getByRole('heading', { name: call, level: 1 })).toBeVisible();
  await expect(visitor.getByRole('table', { name: new RegExp(`${call}'s progress`) })).toBeVisible();
  await expect(visitor.getByRole('img', { name: /map/ })).toBeVisible();
  await expect(visitor.getByRole('heading', { name: 'What you need next' })).toHaveCount(0);
  await (await mainNav(visitor)).getByRole('link', { name: 'Hall of Fame' }).click();
  await expect(visitor.getByRole('heading', { name: 'Hall of Fame', level: 1 })).toBeVisible();
  const own = new URL(visitor.url()).origin;
  expect([...origins].filter((o) => o !== own)).toEqual([]);

  // A withdrawal leaves the board at once on the server (SC-003 allows 1 minute; a browser may
  // keep its copy for up to 30 s, so a fresh browser checks).
  cli('entrants', ['entries', 'withdraw', 'wae-2027', second, '--reason', 'e2e']);
  const fresh = await (await browser.newContext()).newPage();
  await useClock(fresh, NOW);
  await fresh.goto('/contests/wae-2027/leaderboards/overall');
  await expect(fresh.getByRole('table')).toBeVisible();
  await expect(fresh.getByRole('link', { name: call, exact: true })).toBeVisible();
  await expect(fresh.getByRole('link', { name: second })).toHaveCount(0);
});

test('a throttled phone shows the leaderboard within 2 s, two clicks from home at most (SC-001)', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-chromium', 'phone only');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 170,
    downloadThroughput: (9 * 1024 * 1024) / 8,
    uploadThroughput: (1.5 * 1024 * 1024) / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await useClock(page, NOW);
  await page.goto('/');
  const link = page.getByRole('link', { name: /^Full leaderboard/ }).first();
  await expect(link).toBeVisible({ timeout: 10_000 });
  const started = Date.now();
  await link.click(); // one click from home
  await expect(page.getByRole('table', { name: /Worked All Europe 2027: Overall/ })).toBeVisible({ timeout: 5_000 });
  const ms = Date.now() - started;
  info.annotations.push({ type: 'leaderboard-ms', description: String(ms) });
  expect(ms).toBeLessThan(2000);
  const cold = Date.now();
  await page.goto('/contests/wae-2027/leaderboards/overall');
  await expect(page.getByRole('table')).toBeVisible({ timeout: 5_000 });
  info.annotations.push({ type: 'leaderboard-cold-ms', description: String(Date.now() - cold) });
  expect(Date.now() - cold).toBeLessThan(2000);
});

// 037 T010 (US1, US2, SC-001, SC-004): a notice set with the organiser command shows first on
// Home, links out without anything to enter, and passes axe at 320 px in both schemes.
test('037: the home notice card', async ({ page }) => {
  cli('entrants', [
    'settings',
    'notice',
    'set',
    '--title',
    'Example Contest 2027',
    '--text',
    "The club's next contest runs on its own site.",
    '--url',
    'https://example.org',
    '--reason',
    'e2e',
  ]);
  try {
    await page.setViewportSize({ width: 320, height: 700 });
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/');
      const cards = page.locator('main ul.cards').first().locator(':scope > li.card');
      const card = cards.first();
      await expect(card).toHaveClass(/card--notice/);
      await expect(card.getByRole('heading', { level: 3, name: 'Example Contest 2027' })).toBeVisible();
      await expect(card.getByText('On another site')).toBeVisible();
      const link = card.getByRole('link', { name: 'Go to Example Contest 2027' });
      await expect(link).toHaveAttribute('href', 'https://example.org');
      await expect(card.getByRole('link', { name: /^Enter / })).toHaveCount(0);
      await checkPage(page, `${scheme} / with a notice`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `home with a notice overflows by ${overflow}px`).toBeLessThanOrEqual(0);
    }
  } finally {
    cli('entrants', ['settings', 'notice', 'clear', '--reason', 'e2e']);
  }
});
