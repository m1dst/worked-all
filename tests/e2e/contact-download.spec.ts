/**
 * 035 T020, T026, T034 (US1, US2; SC-002, SC-003): a member downloads their whole log as ADIF, the
 * file parses to their contacts and re-uploads as nothing new; an organiser switches downloads off
 * (a running download stops and saves nothing) and on again; both sections pass axe at 320 px.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Download, type Page } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { axe } from './a11y-helpers.js';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

/**
 * A small ADIF reader (Playwright can't load radio-kit's TypeScript from node_modules): lengths in
 * bytes, the header up to <EOH>, records ending <EOR>. Anything it can't read is an error.
 */
function parseAdif(text: string) {
  const bytes = Buffer.from(text, 'utf8');
  const header: Record<string, string> = {};
  const records: Record<string, string>[] = [];
  const errors: string[] = [];
  let rec: Record<string, string> = {};
  let inHeader = !text.startsWith('<');
  let i = 0;
  while ((i = bytes.indexOf('<', i)) !== -1) {
    const end = bytes.indexOf('>', i);
    const tag = bytes.subarray(i + 1, end).toString('utf8');
    const [name, len] = tag.split(':');
    const upper = name!.toUpperCase();
    if (len === undefined) {
      if (upper === 'EOH') inHeader = false;
      else if (upper === 'EOR') {
        records.push(rec);
        rec = {};
      } else errors.push(tag);
      i = end + 1;
      continue;
    }
    if (!/^[A-Z0-9_]+$/.test(upper)) errors.push(tag);
    const value = bytes.subarray(end + 1, end + 1 + Number(len)).toString('utf8');
    (inHeader ? header : rec)[upper] = value;
    i = end + 1 + Number(len);
  }
  return { header, records, errors };
}

/**
 * After WAE 2027 ends, before its uploads close. A day no other spec uses: the database is shared and
 * this spec's 6,000 contacts would otherwise use up 2027-12-02's daily write allowance (70,000 rows)
 * that upload.spec.ts and wrapped.spec.ts need.
 */
const NOW = Date.UTC(2027, 11, 3, 12) / 1000;
const dir = mkdtempSync(join(tmpdir(), 'wa-e2e-'));
const setSwitch = (on: boolean) =>
  sql(
    `INSERT INTO settings (key, value_json, updated_at) VALUES ('downloads.contacts', '${on}', 0) ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json`,
  );

// The switch is site-wide, so these run one after another.
test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported by an earlier run on this state */
  }
  cli('refdata', ['contest', 'register', 'contests/presets/wae-2027.json', '--status', 'open', '--reason', 'e2e']);
  setRegistrationMode('lists');
  setSwitch(true);
});
test.afterAll(() => setSwitch(true));

async function member(page: Page): Promise<string> {
  const call = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  return call;
}

async function upload(page: Page, file: string) {
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(file);
  await expect(page.getByRole('heading', { name: 'What this log adds (preview)' })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
}

const textOf = async (d: Download) => Buffer.concat(await (await d.createReadStream()).toArray()).toString('utf8');

async function downloadContacts(page: Page): Promise<{ name: string; text: string; saved: string }> {
  await page.goto('/account');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download my contacts (ADIF)' }).click();
  const file = await download;
  const saved = (await page.getByText(/^Saved [\d,]+ contacts\.$/).textContent())!;
  return { name: file.suggestedFilename(), text: await textOf(file), saved };
}

/** The records without the header, which carries the time it was made. */
const body = (text: string) => text.slice(text.indexOf('<EOH>'));

test('download my contacts as ADIF; it parses, and uploading it again adds nothing', async ({ page }) => {
  test.setTimeout(120_000);
  const call = await member(page);
  const file = join(dir, `${call}.adi`);
  writeFileSync(file, toAdif(makeTestRecords({ count: 1500, seed: 7, call })));
  await upload(page, file);
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 60_000 });
  // A custom value and an outdoor reference on the earliest contact.
  sql(
    `UPDATE contacts SET custom_json = '{"wae-2027":{"note":"e2e"}}', pota_ref = 'GB-0001' WHERE player_id = (SELECT id FROM players WHERE callsign = '${call}')
       AND qso_at = (SELECT MIN(qso_at) FROM contacts WHERE player_id = (SELECT id FROM players WHERE callsign = '${call}'))`,
  );

  await page.goto('/account');
  await expect(page.getByText(/as Worked All holds them, not your original log/)).toBeVisible();
  const first = await downloadContacts(page);
  expect(first.name).toBe(`${call}-worked-all-2027-12-03.adi`);
  const parsed = parseAdif(first.text);
  expect(parsed.errors).toEqual([]);
  expect(parsed.header).toMatchObject({ PROGRAMID: 'WorkedAll' });
  const n = parsed.records.length;
  expect(n).toBeGreaterThan(1000); // more than one page
  expect(first.saved).toBe(`Saved ${n.toLocaleString('en-GB')} contacts.`);
  const times = parsed.records.map((r) => `${r.QSO_DATE}${r.TIME_ON}`);
  expect(times).toEqual([...times].sort());
  expect(parsed.records.every((r) => r.STATION_CALLSIGN === call)).toBe(true);
  expect(parsed.records[0]).toMatchObject({ POTA_REF: 'GB-0001', APP_WORKEDALL_WAE_2027_NOTE: 'e2e' });

  // SC-003: the file goes back in as nothing new, and the stored contacts are unchanged.
  const back = join(dir, first.name);
  writeFileSync(back, first.text);
  await upload(page, back);
  await expect(page.getByText('No new contacts: everything in this log was already uploaded.')).toBeVisible({ timeout: 60_000 });
  const again = await downloadContacts(page);
  expect(body(again.text)).toBe(body(first.text));
});

test('organisers switch downloads off and on; a running download stops and saves nothing', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const call = await member(page);
  const file = join(dir, `${call}.adi`);
  writeFileSync(file, toAdif(makeTestRecords({ count: 1500, seed: 8, call })));
  await upload(page, file);
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 60_000 });

  // Switched off between the first and second page.
  await page.goto('/account');
  let pages = 0;
  await page.route('**/api/v1/me/contacts/download/**', async (route) => {
    if (++pages === 2) setSwitch(false);
    await route.continue();
  });
  let saved = false;
  page.on('download', () => (saved = true));
  await page.getByRole('button', { name: 'Download my contacts (ADIF)' }).click();
  await expect(page.getByText('Contact downloads were switched off, so nothing was saved.')).toBeVisible({ timeout: 30_000 });
  expect(saved).toBe(false);
  await page.unroute('**/api/v1/me/contacts/download/**');
  await page.reload();
  await expect(page.getByText('Contact downloads are switched off for now.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download my contacts (ADIF)' })).toHaveCount(0);

  // An organiser switches them back on from the site, with a reason.
  const org = await (await browser.newContext()).newPage();
  const orgCall = await member(org);
  cli('admin', ['organisers', 'add', orgCall, '--reason', 'e2e']);
  await org.goto('/organiser');
  const section = org.locator('section', { has: org.getByRole('heading', { name: 'Contact downloads' }) });
  await expect(section.getByText('Off', { exact: true })).toBeVisible();
  await section.getByRole('button', { name: 'Switch on' }).click();
  const dialog = org.getByRole('dialog', { name: 'Switch contact downloads on?' });
  await dialog.getByLabel('Reason (for the audit trail)').fill('the member has stopped');
  await dialog.getByRole('button', { name: 'Switch on' }).click();
  await expect(section.getByText('On', { exact: true })).toBeVisible();
  await expect(section.getByText(/^Today: \d+ downloads? · [\d,]+ of 1,000,000 rows read$/)).toBeVisible();

  await page.reload();
  const done = await downloadContacts(page);
  expect(parseAdif(done.text).records.length).toBeGreaterThan(1000);

  // T034: axe on both sections, at 320 px and on a desktop.
  for (const [w, h] of [
    [320, 800],
    [1280, 900],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await org.setViewportSize({ width: w, height: h });
    await page.goto('/account');
    await expect(page.getByRole('heading', { name: 'Your contacts (ADIF)' })).toBeVisible();
    await axe(page, `account, contact download (${w}px)`);
    setSwitch(false);
    await page.reload();
    await expect(page.getByText('Contact downloads are switched off for now.')).toBeVisible();
    await axe(page, `account, downloads off (${w}px)`);
    setSwitch(true);
    await org.goto('/organiser');
    await expect(org.getByRole('heading', { name: 'Contact downloads' })).toBeVisible();
    await axe(org, `organiser, contact downloads (${w}px)`);
  }
});
