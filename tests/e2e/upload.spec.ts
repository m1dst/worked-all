/**
 * 005 T021 (US1, SC-001, SC-003): an entered member uploads a log. The confirmed result equals
 * the preview; uploading again adds nothing; an upload cut off mid-way completes with "Try again";
 * a 2,000-contact log uploads in under 30 s. Logs are synthetic (scripts/make-test-log.ts).
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

/** After WAE 2027 ends, before its uploads close. */
const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
const dir = mkdtempSync(join(tmpdir(), 'wa-e2e-'));

test.beforeAll(() => {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported by an earlier run on this state */
  }
  cli('refdata', ['contest', 'register', 'contests/presets/wae-2027.json', '--status', 'open', '--reason', 'e2e']);
  setRegistrationMode('lists');
});

async function member(page: Page): Promise<string> {
  const call = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  return call;
}

function logFor(call: string, count: number, seed: number): string {
  const file = join(dir, `${call}-${count}.adi`);
  writeFileSync(file, toAdif(makeTestRecords({ count, seed, call })));
  return file;
}

async function previewFile(page: Page, file: string): Promise<number> {
  await page.goto('/upload');
  const input = page.getByLabel('Log file (ADIF)');
  await expect(input).toBeEnabled();
  await input.setInputFiles(file);
  await expect(page.getByRole('heading', { name: 'What this log adds (preview)' })).toBeVisible({ timeout: 20_000 });
  const text = await page
    .getByText(/^[\d,]+ new credits?$/)
    .first()
    .textContent();
  return Number(text!.replace(/[^\d]/g, ''));
}

test('the confirmed result equals the preview; uploading again adds nothing', async ({ page }) => {
  const call = await member(page);
  const file = logFor(call, 1200, 1);
  const previewed = await previewFile(page, file);
  expect(previewed).toBeGreaterThan(10);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(new RegExp(`${previewed} new credits, score \\d+`))).toBeVisible();

  expect(await previewFile(page, file)).toBe(0);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByText('No new contacts: everything in this log was already uploaded.')).toBeVisible({ timeout: 30_000 });
});

test('an upload cut off mid-way completes with "Try again"', async ({ page }) => {
  test.setTimeout(120_000);
  const call = await member(page);
  await previewFile(page, logFor(call, 1200, 3));
  let batches = 0;
  await page.route('**/api/v1/imports', async (route) => {
    if (route.request().method() === 'POST' && ++batches === 3) await page.context().setOffline(true);
    await route.continue().catch(() => undefined);
  });
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 60_000 });
  await page.context().setOffline(false);
  await page.unroute('**/api/v1/imports');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
});

test('a 2,000-contact log uploads in under 30 s (SC-001)', async ({ page }) => {
  const call = await member(page);
  await previewFile(page, logFor(call, 2000, 4));
  const started = Date.now();
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
  const seconds = (Date.now() - started) / 1000;
  test.info().annotations.push({ type: 'upload-seconds', description: seconds.toFixed(1) });
  expect(seconds).toBeLessThan(30);
});
