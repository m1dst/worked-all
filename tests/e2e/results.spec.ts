/**
 * 007 T045 (US4, US5; SC-006, SC-008): a contest finalised with the organiser's command; the
 * Results tab, a winner's certificate printed on exactly one A4 landscape page, verification, and
 * an entrant's own certificates. Each browser project uses its own copy of WAE 2027, so the shared
 * e2e database's other contests are untouched.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
const dir = mkdtempSync(join(tmpdir(), 'wa-res-'));
/** Registers this project's own copy of WAE 2027, open. */
function registerCopy(project: string): string {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  const id = `res-${project.split('-')[0]}`;
  const rules = JSON.parse(readFileSync('contests/presets/wae-2027.json', 'utf8')) as Record<string, unknown>;
  const file = join(dir, `${id}.json`);
  writeFileSync(file, JSON.stringify({ ...rules, id, title: `Results Test 2027 (${project})` }));
  cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'e2e']);
  setRegistrationMode('lists');
  return id;
}

async function entrantWithLog(page: Page, seed: number): Promise<string> {
  const call = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  const file = join(dir, `${call}.adi`);
  writeFileSync(file, toAdif(makeTestRecords({ count: 300, seed, call })));
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(file);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
  return call;
}

test('results, a printed certificate, verification and your certificates', async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  const contestId = registerCopy(info.project.name);
  const first = await entrantWithLog(page, 31);
  const other = await (await browser.newContext()).newPage();
  await entrantWithLog(other, 32);

  sql(`UPDATE contests SET status = 'judging' WHERE id = '${contestId}'`);
  const out = cli('results', ['finalise', contestId, '--reason', 'e2e results night', '--yes']);
  expect(out).toMatch(/Published .* revision 1/);

  const visitor = await (await browser.newContext()).newPage();
  const origins = new Set<string>();
  visitor.on('request', (r) => origins.add(new URL(r.url()).origin));
  await useClock(visitor, NOW);
  await visitor.goto(`/contests/${contestId}/results`);
  const awards = visitor.getByRole('region', { name: 'Awards' });
  await expect(awards.getByRole('heading', { name: 'Overall Winner' })).toBeVisible();
  await expect(visitor.getByRole('table', { name: /Overall final table/ })).toBeVisible();
  const winner = awards.getByRole('link').first();
  const winnerCall = (await winner.textContent())!.trim();
  await winner.click();
  const cert = visitor.getByRole('article', { name: `Certificate of achievement for ${winnerCall}` });
  await expect(cert).toBeVisible();
  const ref = /\/certificates\/([0-9A-Z]{12})$/.exec(visitor.url())![1]!;

  // Printed: exactly one A4 landscape page (SC-006). The colourful frame prints, and every word sits
  // on the panel in black on white, so it still reads printed in black and white (2026-12-12 redesign).
  const pdf = await visitor.pdf({ format: 'A4', landscape: true, printBackground: true });
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  expect(pages).toBe(1);
  await visitor.emulateMedia({ media: 'print' });
  const colours = await cert.locator('.certificate__panel').evaluate((el) => {
    const s = getComputedStyle(el);
    return { color: s.color, background: s.backgroundColor };
  });
  expect(colours).toEqual({ color: 'rgb(0, 0, 0)', background: 'rgb(255, 255, 255)' });
  await expect(cert.getByRole('img', { name: 'QR code for the verification page' })).toBeVisible();
  await expect(visitor.getByRole('button', { name: 'Print' })).toBeHidden();
  await visitor.emulateMedia({ media: 'screen' });

  // Verification.
  await visitor.goto('/verify');
  await visitor.getByLabel('Certificate reference').fill(ref.toLowerCase());
  await visitor.getByRole('button', { name: 'Verify' }).click();
  await expect(visitor.getByRole('status')).toContainText(`Valid: certificate of achievement for ${winnerCall}`);
  await visitor.getByLabel('Certificate reference').fill('0000000000ZZ');
  await visitor.getByRole('button', { name: 'Verify' }).click();
  await expect(visitor.getByRole('status')).toContainText('No certificate has this reference.');
  const own = new URL(visitor.url()).origin;
  expect([...origins].filter((o) => o !== own)).toEqual([]);

  // The entrant's own certificates on their account page.
  await page.goto('/account');
  await expect(page.getByRole('heading', { name: new RegExp(`Your certificates in Results Test 2027`) })).toBeVisible();
  await page.getByRole('link', { name: 'Certificate of participation' }).first().click();
  await expect(page.getByRole('article', { name: `Certificate of participation for ${first}` })).toBeVisible();
});
