/**
 * 014 T014 (AC7: "certificates print on A4"; FR-009). Both kinds print on exactly one A4 landscape
 * page:
 * - `award`, "Certificate of achievement", public;
 * - `participation`, shown only to its own entrant.
 *
 * 007's results.spec.ts proved the award certificate; this adds participation. "One award per
 * entrant" is proved by the engine's award tests, which the register cites.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from '../e2e/helpers.js';

const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
const ID = 'acc-certs-2027';
const dir = mkdtempSync(join(tmpdir(), 'wa-acc-certs-'));

/** Pages in a PDF, counted as results.spec.ts does. */
const pagesOf = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;

async function printPages(page: Page, name: RegExp): Promise<number> {
  await expect(page.getByRole('article', { name })).toBeVisible();
  return pagesOf(await page.pdf({ format: 'A4', landscape: true, printBackground: true }));
}

test('award and participation certificates each print on one A4 page', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'printing is the same at every width');
  test.setTimeout(300_000);
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  const rules = JSON.parse(readFileSync('contests/presets/wae-2027.json', 'utf8')) as Record<string, unknown>;
  const file = join(dir, `${ID}.json`);
  writeFileSync(file, JSON.stringify({ ...rules, id: ID, title: 'Acceptance Certificates 2027' }));
  cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'acceptance']);
  setRegistrationMode('lists');

  // Two entrants: the bigger log wins the award; the other gets participation only.
  const pages: { call: string; page: Page }[] = [];
  for (const [count, seed] of [
    [400, 71],
    [60, 72],
  ] as const) {
    const call = uniqueCallsign('G');
    sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'acceptance')`);
    const page = await (await browser.newContext()).newPage();
    await useClock(page, NOW);
    await registerViaUi(page, call);
    await useClock(page, NOW);
    const log = join(dir, `${call}.adi`);
    writeFileSync(log, toAdif(makeTestRecords({ count, seed, call })));
    await page.goto('/upload');
    await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
    await page.getByLabel('Log file (ADIF)').setInputFiles(log);
    await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
    await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 60_000 });
    pages.push({ call, page });
  }
  sql(`UPDATE contests SET status = 'judging' WHERE id = '${ID}'`);
  cli('results', ['finalise', ID, '--reason', 'acceptance', '--yes']);

  // The award certificate, as any visitor sees it.
  const visitor = await (await browser.newContext()).newPage();
  await useClock(visitor, NOW);
  await visitor.goto(`/contests/${ID}/results`);
  const winner = visitor.getByRole('region', { name: 'Awards' }).getByRole('link').first();
  const winnerCall = (await winner.textContent())!.trim();
  await winner.click();
  expect(await printPages(visitor, new RegExp(`Certificate of achievement for ${winnerCall}`))).toBe(1);

  // A participation certificate, as its own entrant sees it.
  const other = pages.find((p) => p.call !== winnerCall)!;
  await other.page.goto('/account');
  await other.page.getByRole('link', { name: 'Certificate of participation' }).first().click();
  expect(await printPages(other.page, new RegExp(`Certificate of participation for ${other.call}`))).toBe(1);
});
