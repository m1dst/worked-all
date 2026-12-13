/**
 * 030 T032 (quickstart; US1–US5): the organiser Activity pages end to end, on desktop and a phone.
 * Two members upload; an organiser opens Activity: the figures, the schemes table sorted, the scheme
 * page with Nearly there, the members list, changing quiet days so both members are Gone quiet,
 * and Download. Axe on each page and reflow on the phone; a member who isn't an organiser is told
 * the page is for organisers.
 *
 * Sessions last 30 days, so rather than moving the clock 31 days past the uploads, the organiser
 * looks 8 days later and sets "gone quiet" to 7: the same rule, inside one session.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { axe } from './a11y-helpers.js';
import { reflow } from './a11y-checklist.js';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
const LATER = NOW + 8 * 86_400;
const dir = mkdtempSync(join(tmpdir(), 'wa-activity-'));
let contestId: string | undefined;

function registerCopy(project: string): { id: string; title: string } {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  const id = `act-${project.split('-')[0]}`;
  const title = `Activity Test 2027 (${project})`;
  const rules = JSON.parse(readFileSync('contests/presets/wae-2027.json', 'utf8')) as Record<string, unknown>;
  const file = join(dir, `${id}.json`);
  writeFileSync(file, JSON.stringify({ ...rules, id, title }));
  try {
    cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'e2e']);
  } catch {
    /* registered by an earlier run */
  }
  // Open for this test (an earlier run left it judging); afterAll takes it off the upload page again.
  sql(`UPDATE contests SET status = 'open' WHERE id = '${id}'`);
  contestId = id;
  setRegistrationMode('lists');
  return { id, title };
}

async function member(page: Page, seed: number, count: number): Promise<string> {
  const call = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  const file = join(dir, `${call}.adi`);
  writeFileSync(file, toAdif(makeTestRecords({ count, seed, call })));
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(file);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
  return call;
}

test.afterAll(() => {
  // Other specs upload in this database: a contest left open would show on their upload pages.
  if (contestId) sql(`UPDATE contests SET status = 'judging' WHERE id = '${contestId}'`);
  try {
    cli('admin', ['settings', 'quiet-days', '30', '--reason', 'e2e done']);
  } catch {
    /* never changed */
  }
});

test('Activity: figures, schemes, a scheme page, members, quiet days and Download', async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  const phone = info.project.name.startsWith('phone');
  const { id, title } = registerCopy(info.project.name);
  const one = await member(page, 61, 120);
  const other = await (await browser.newContext()).newPage();
  const two = await member(other, 62, 80);

  // A member who isn't an organiser is told the page is for organisers.
  await other.goto('/organiser/activity');
  await expect(other.getByText(/This page is for the club's organisers/)).toBeVisible();

  const org = await (await browser.newContext({ acceptDownloads: true })).newPage();
  const orgCall = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${orgCall}', '', 0, 1, 'e2e')`);
  await useClock(org, LATER);
  await registerViaUi(org, orgCall);
  cli('admin', ['organisers', 'add', orgCall, '--reason', 'e2e activity']);
  await useClock(org, LATER);

  // The overview, from the Organiser page.
  await org.goto('/organiser');
  await org.getByRole('link', { name: 'Activity', exact: true }).click();
  await expect(org.getByRole('heading', { level: 1, name: 'Activity' })).toBeVisible();
  const season = org.getByRole('region', { name: 'This season', exact: true });
  await expect(season.getByText(/^Open schemes: .*Activity Test 2027/)).toBeVisible();
  await expect(season.getByText('Members taking part', { exact: true })).toBeVisible();
  await expect(org.getByRole('region', { name: 'Uploads each week', exact: true }).getByText(/uploads? over \d+ weeks?/)).toBeVisible();
  await expect(org.getByRole('region', { name: 'Free plan', exact: true }).getByText(/^Today: [\d,]+ of 70,000 rows/)).toBeVisible();
  await axe(org, 'Activity overview');
  if (phone) expect((await reflow(org, 'Activity overview at 360 px')).failures).toEqual([]);

  // The schemes table, sorted busiest first.
  const schemes = org.getByRole('region', { name: 'Schemes', exact: true });
  const header = schemes.getByRole('columnheader', { name: /Uploads, last 30 days/ });
  await header.getByRole('button').click();
  await expect(header).toHaveAttribute('aria-sort', 'descending');
  const row = schemes.getByRole('row').filter({ has: org.getByRole('link', { name: title }) });
  await expect(row.getByRole('cell').nth(1)).toHaveText('2'); // uploaded

  // The scheme page, with Nearly there (WAE has no whole-set bonus or bingo card).
  await schemes.getByRole('link', { name: title }).click();
  await expect(org.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(org.getByRole('region', { name: 'Each week', exact: true }).getByText('Show as a table')).toBeVisible();
  await expect(org.getByText('Nothing to show for this scheme: it has no complete-the-set bonus or bingo card.')).toBeVisible();
  await axe(org, 'Activity scheme page');
  if (phone) expect((await reflow(org, 'Activity scheme page at 360 px')).failures).toEqual([]);

  // The members: both Active with 30 quiet days; Gone quiet once it's 7.
  await org.goto('/organiser/activity/members');
  const table = org.getByRole('table');
  const status = (call: string) => table.getByRole('row').filter({ hasText: call }).getByRole('cell').last();
  await expect(status(one)).toHaveText('Active');
  await expect(status(two)).toHaveText('Active');
  await axe(org, 'Activity members');
  if (phone) expect((await reflow(org, 'Activity members at 360 px')).failures).toEqual([]);
  await org.getByRole('button', { name: 'Change' }).click();
  await org.getByLabel('Days (7 to 365)').fill('7');
  await org.getByLabel('Reason (recorded in the audit log)').fill('e2e: a short season');
  await org.getByRole('button', { name: 'Save' }).click();
  await expect(org.getByText(/Gone quiet after 7 days/)).toBeVisible();
  await expect(status(one)).toHaveText('Gone quiet');
  await expect(status(two)).toHaveText('Gone quiet');

  // Filter to Gone quiet in this scheme, then download the rows shown.
  const statuses = org.getByRole('group', { name: 'Status' });
  for (const s of ['Active', 'Entered, never uploaded', 'Not registered']) await statuses.getByRole('checkbox', { name: s }).uncheck();
  await org.getByLabel('Scheme').selectOption(id);
  await expect(org.getByRole('status')).toHaveText('2 members shown');
  await expect(org.getByText('Downloads are recorded in the audit log.')).toBeVisible();
  const [download] = await Promise.all([org.waitForEvent('download'), org.getByRole('button', { name: 'Download as CSV' }).click()]);
  const csv = readFileSync((await download.path())!, 'utf8')
    .trim()
    .split('\r\n');
  expect(csv[0]).toBe('callsign,aliases,schemes,last_upload,uploads,status');
  expect(csv.slice(1).sort()).toEqual([one, two].sort().map((c) => expect.stringMatching(new RegExp(`^"${c}",.*"Gone quiet"$`))));
});
