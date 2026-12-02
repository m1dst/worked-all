/**
 * 005 T039 (US3): a replace upload warns how many earlier contacts it removes, then updates the
 * score in steps until done. Logs are synthetic (scripts/make-test-log.ts).
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
const dir = mkdtempSync(join(tmpdir(), 'wa-e2e-'));

test.beforeAll(() => {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  cli('refdata', ['contest', 'register', 'contests/presets/wae-2027.json', '--status', 'open', '--reason', 'e2e']);
  setRegistrationMode('lists');
});

test('replace warns what it removes, then updates the score', async ({ page }) => {
  test.setTimeout(90_000);
  const call = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);

  const write = (name: string, drop?: number) => {
    const f = join(dir, `${call}-${name}.adi`);
    writeFileSync(f, toAdif(makeTestRecords({ count: 1200, seed: 7, call, ...(drop ? { drop } : {}) })));
    return f;
  };
  const choose = async (file: string) => {
    await page.goto('/upload');
    const input = page.getByLabel('Log file (ADIF)');
    await expect(input).toBeEnabled();
    await input.setInputFiles(file);
    await expect(page.getByRole('heading', { name: 'What this log adds (preview)' })).toBeVisible({ timeout: 20_000 });
  };

  await choose(write('full'));
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });

  await choose(write('shorter', 20));
  await page.getByRole('radio', { name: /Replace my earlier contacts/ }).check();
  await expect(page.getByText('20 contacts from your earlier uploads will be removed from Worked All Europe 2027.')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Worked All Europe 2027.*new credits?, score \d+/)).toBeVisible();
});
