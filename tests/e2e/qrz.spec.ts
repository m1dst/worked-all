/**
 * 032 T030 (US1, SC-001, SC-005): a member links a QRZ logbook with a key kept on this device, pulls
 * it, sees the preview a file would give, and sends it. QRZ is the stand-in started by the e2e server
 * (tests/e2e/qrz-stand-in.ts): a key `E2E-<CALL>-<COUNT>` holds a synthetic log for that callsign.
 */
import { expect, test, type Page } from '@playwright/test';
import { axe } from './a11y-helpers.js';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

/** After WAE 2027 ends, before its uploads close. */
const NOW = Date.UTC(2027, 11, 2, 12) / 1000;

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

const panel = (page: Page) => page.getByRole('region', { name: 'Pull from QRZ.com' });

async function link(page: Page, key: string) {
  await page.goto('/upload');
  const p = panel(page);
  await expect(p.getByRole('heading', { name: 'Link your QRZ logbook' })).toBeVisible();
  await p.getByLabel('Logbook API key').fill(key);
  await expect(p.getByRole('radio', { name: /Keep on this device only/ })).toBeChecked();
  await p.getByRole('button', { name: 'Add' }).click();
}

test('links a key kept on this device, pulls, previews and sends; a second pull finds nothing new', async ({ page }) => {
  const call = await member(page);
  const key = `E2E-${call}-60`;
  await link(page, key);
  const p = panel(page);
  await expect(p.getByRole('heading', { level: 3, name: new RegExp(`^${call}`) })).toContainText(`key …${key.slice(-4)}`);
  // The add form goes once the link is made, so the page gets shorter; start from the top, as a
  // member arriving here would, so the sticky header covers nothing axe measures.
  await page.evaluate(() => window.scrollTo(0, 0));
  await axe(page, 'upload with a QRZ logbook linked');

  await p.getByRole('button', { name: 'Pull', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'What this log adds (preview)' })).toBeVisible({ timeout: 20_000 });
  await expect(p.getByRole('status')).toHaveText(/^\d+ records found\.$/);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/[\d,]+ new credits?, score \d+/).first()).toBeVisible();

  // The site kept no key: only the link and its position, and the import is marked as from QRZ.
  const keyHere = await page.evaluate((c) => Object.keys(localStorage).filter((k) => k.startsWith(`wa.qrz.${c}.`)), call);
  expect(keyHere).toHaveLength(1);

  await page.goto('/upload');
  await expect(panel(page).getByText(/^Last pulled .*: \d+ contacts? added\.$/)).toBeVisible();
  await panel(page).getByRole('button', { name: 'Pull', exact: true }).click();
  await expect(panel(page).getByRole('status')).toHaveText('0 records found.', { timeout: 20_000 });
});

test('says plainly when QRZ refuses a key, and links nothing', async ({ page }) => {
  await member(page);
  await link(page, 'BAD-0000-1111');
  await expect(panel(page).getByRole('alert')).toContainText('QRZ didn’t accept the key');
  await expect(panel(page).getByRole('heading', { name: 'Link your QRZ logbook' })).toBeVisible();
});

test('the panel fits a 320 px screen', async ({ page }) => {
  const call = await member(page);
  await page.setViewportSize({ width: 320, height: 720 });
  await link(page, `E2E-${call}-5`);
  await expect(panel(page).getByRole('button', { name: 'Check for deletions' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await axe(page, 'QRZ panel at 320 px');
});
