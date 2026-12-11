/**
 * 026 T031 (US3, US4, US6; SC-004, SC-005): a contest finalised with fun awards on. The Results tab's
 * "Fun awards" section, a fun certificate on one A4 landscape page, the print-all page with one
 * certificate per page, verification, axe, and no sideways scroll at 320 px. Each browser project
 * uses its own copy of WAE 2027, so the shared e2e database's other contests are untouched.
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
const dir = mkdtempSync(join(tmpdir(), 'wa-fun-'));

function registerCopy(project: string): string {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  const id = `fun-${project.split('-')[0]}`;
  const rules = JSON.parse(readFileSync('contests/presets/wae-2027.json', 'utf8')) as Record<string, unknown>;
  const file = join(dir, `${id}.json`);
  writeFileSync(file, JSON.stringify({ ...rules, id, title: `Fun Test 2027 (${project})` }));
  cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'e2e']);
  setRegistrationMode('lists');
  return id;
}

async function entrantWithLog(page: Page, seed: number, count: number): Promise<string> {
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

const pdfPages = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;

test('fun awards: the Results section, a fun certificate, the print-all page and verification', async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  const contestId = registerCopy(info.project.name);
  await entrantWithLog(page, 41, 300);
  const other = await (await browser.newContext()).newPage();
  await entrantWithLog(other, 42, 120);

  sql(`UPDATE contests SET status = 'judging' WHERE id = '${contestId}'`);
  expect(cli('results', ['fun', contestId])).toMatch(/Fun awards/);
  cli('results', ['fun', contestId, 'on', '--reason', 'e2e fun', '--yes']);
  expect(cli('results', ['finalise', contestId, '--reason', 'e2e results night', '--yes'])).toMatch(/fun certificate/);

  const visitor = await (await browser.newContext()).newPage();
  await useClock(visitor, NOW);
  await visitor.goto(`/contests/${contestId}/results`);
  const fun = visitor.getByRole('region', { name: 'Fun awards' });
  await expect(fun.getByText('Unofficial: for fun; these don’t affect the results.')).toBeVisible();
  await expect(fun.getByRole('heading', { name: 'THE GRINDER' })).toBeVisible();
  await axe(visitor, 'results with fun awards');

  // A fun certificate: one A4 landscape page, marked unofficial.
  const winner = fun
    .getByRole('listitem')
    .filter({ has: visitor.getByRole('heading', { name: 'THE GRINDER' }) })
    .getByRole('link')
    .first();
  const call = (await winner.textContent())!.trim();
  await winner.click();
  const cert = visitor.getByRole('article', { name: `Unofficial fun award for ${call}` });
  await expect(cert).toBeVisible();
  await expect(cert.getByText(/Unofficial/).first()).toBeVisible();
  const ref = /\/certificates\/([0-9A-Z]{12})$/.exec(visitor.url())![1]!;
  await axe(visitor, 'fun certificate');
  expect(pdfPages(await visitor.pdf({ format: 'A4', landscape: true, printBackground: true }))).toBe(1);

  // The print-all page: every fun certificate, one to a page.
  await visitor.goto(`/contests/${contestId}/fun-certificates`);
  await expect(visitor.getByRole('button', { name: 'Print all' })).toBeVisible();
  const n = await visitor.getByRole('article').count();
  expect(n).toBeGreaterThan(1);
  await axe(visitor, 'print all fun certificates');
  expect(pdfPages(await visitor.pdf({ format: 'A4', landscape: true, printBackground: true }))).toBe(n);

  // Verification names it as an unofficial fun award.
  await visitor.goto(`/verify/${ref}`);
  await expect(visitor.getByRole('status')).toContainText(`Valid: unofficial fun award, THE GRINDER, for ${call}`);

  // Nothing scrolls sideways at 320 px.
  await visitor.setViewportSize({ width: 320, height: 800 });
  for (const path of [`/contests/${contestId}/results`, `/certificates/${ref}`, `/contests/${contestId}/fun-certificates`]) {
    await visitor.goto(path);
    await expect(visitor.locator('h1').first()).toBeAttached();
    await expect(
      visitor
        .getByRole('article')
        .first()
        .or(visitor.getByRole('region', { name: 'Fun awards' })),
    ).toBeVisible();
    expect((await reflow(visitor, path)).failures).toEqual([]);
  }
});
