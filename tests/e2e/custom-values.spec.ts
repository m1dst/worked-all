/**
 * 005 T043 (US4): a contest with a custom field (county). The preview asks for missing counties
 * and its counts update as they're filled in; a contact can be added by hand.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock, mainNav } from './helpers.js';

const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
const dir = mkdtempSync(join(tmpdir(), 'wa-e2e-'));

test.beforeAll(() => {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  // WAC 2015 reopened for 2027 (synthetic test contest).
  const wac = JSON.parse(readFileSync('contests/presets/wac-2015.json', 'utf8'));
  const shift = (iso: string) => iso.replace('2015-', '2027-');
  wac.id = 'wac-e2e';
  wac.period = {
    ...wac.period,
    start: shift(wac.period.start),
    end: shift(wac.period.end),
    uploadsCloseAt: '2027-12-05T00:00:00Z',
    segments: wac.period.segments.map((s: { start: string; end: string }) => ({
      ...s,
      start: shift(s.start),
      end: shift(s.end),
      uploadsCloseAt: '2027-12-05T00:00:00Z',
    })),
  };
  const file = join(dir, 'wac-e2e.json');
  writeFileSync(file, JSON.stringify(wac));
  cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'e2e']);
  setRegistrationMode('lists');
});

test('fill in counties on the preview, and add a contact by hand', async ({ page }) => {
  const call = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  await page.goto('/contests/wac-e2e/enter');
  await page.getByRole('radio', { name: '100W' }).check();
  await page.getByRole('button', { name: 'Enter', exact: true }).click();
  await expect(page.getByText(/Entered ✓/)).toBeVisible();

  const field = (k: string, v: string) => `<${k}:${v.length}>${v}`;
  const adif = ['G3AAA', 'G3BBB', 'G3CCC']
    .map(
      (c, i) =>
        [field('CALL', c), field('QSO_DATE', `2027060${i + 1}`), field('TIME_ON', '120000'), field('BAND', '40m'), field('MODE', 'SSB')].join('') + '<EOR>',
    )
    .join('\n');
  const file = join(dir, `${call}.adi`);
  writeFileSync(file, adif);
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(file);
  await expect(page.getByText('3 contacts need a county')).toBeVisible({ timeout: 20_000 });
  const box = page.getByRole('combobox', { name: /County for G3AAA/ });
  await box.fill('ARRAN');
  await box.blur();
  await page.getByRole('button', { name: 'Use these values' }).click();
  await expect(page.getByText('2 contacts need a county')).toBeVisible();
  await page.getByRole('button', { name: /^Upload 3 contacts$/ }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Worked All Counties' })).toContainText('1 new credit, score 1', { timeout: 30_000 });

  await (await mainNav(page)).getByRole('link', { name: 'Upload a log' }).click();
  await page.getByRole('link', { name: 'Add a contact by hand' }).click();
  await page.getByRole('button', { name: 'Add contact' }).click();
  await expect(page.getByText('Enter the callsign you worked.')).toBeVisible();
  await page.getByLabel('Callsign worked').fill('G3DDD');
  await page.getByLabel('Date (UTC)').fill('2027-06-04');
  await page.getByLabel('Time (UTC)').fill('12:00');
  await page.getByLabel('Band').selectOption('40m');
  await page.getByLabel(/^County/).fill('CENTRAL');
  await page.getByRole('button', { name: 'Add contact' }).click();
  await expect(page.getByText(/Worked All Counties \d{4}: 1 new credit, score 2\./)).toBeVisible({ timeout: 20_000 });
});
