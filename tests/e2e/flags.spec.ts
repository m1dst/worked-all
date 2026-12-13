/**
 * 028 T030 (quickstart §3; US1–US4, SC-002, SC-005–SC-007): country flags end to end, at desktop and
 * phone widths. The picture is a PNG from this site with a week's cache; flags beside callsigns on
 * the leaderboard, entrant page, results and Hall of Fame, and beside country names in the grid,
 * "What you need next", the rules page and My contacts; none on the map or certificates. axe passes,
 * nothing scrolls sideways at 320 px, and every request stays on this site. (The upload preview's
 * Country column is covered by apps/web/src/pages/custom-values.test.tsx: no preset asks for a
 * custom value in a country contest.)
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { checkPage } from './a11y-helpers.js';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
const dir = mkdtempSync(join(tmpdir(), 'wa-flags-'));

/** Registers this project's own copy of WAE 2027, open. */
function registerCopy(project: string): string {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  const id = `flags-${project.split('-')[0]}`;
  const rules = JSON.parse(readFileSync('contests/presets/wae-2027.json', 'utf8')) as Record<string, unknown>;
  const file = join(dir, `${id}.json`);
  writeFileSync(file, JSON.stringify({ ...rules, id, title: `Flags Test 2027 (${project})` }));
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

/** The flag pictures inside `scope`, once each has loaded, as their paths. */
async function flagsIn(page: Page, selector: string): Promise<string[]> {
  const flags = page.locator(`${selector} img.flag`);
  // Flags load lazily: bring each into view so it loads.
  for (const f of await flags.all()) await f.scrollIntoViewIfNeeded();
  await expect.poll(() => flags.evaluateAll((els) => els.every((el) => (el as HTMLImageElement).complete))).toBe(true);
  const paths = await flags.evaluateAll((els) =>
    els.map((el) => {
      const img = el as HTMLImageElement;
      return img.naturalWidth > 0 ? new URL(img.src).pathname : `broken ${img.src}`;
    }),
  );
  // Back to the top, as a visitor arrives (the sticky header would otherwise cover controls).
  await page.evaluate(() => window.scrollTo(0, 0));
  return paths;
}

async function noSidewaysScroll(page: Page, label: string): Promise<void> {
  await page.setViewportSize({ width: 320, height: 720 });
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sideways, `${label} scrolls sideways at 320 px`).toBeLessThanOrEqual(0);
}

test('a flag picture is a PNG from this site, cached for a week', async ({ request }) => {
  const r = await request.get('/flags/gb-eng.png');
  expect(r.status()).toBe(200);
  expect(r.headers()['content-type']).toBe('image/png');
  expect(r.headers()['cache-control']).toContain('max-age=604800');
  expect([...(await r.body()).subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  expect((await request.get('/licences/flag-icons-MIT.txt')).status()).toBe(200);
});

test('flags beside callsigns and country names, none on the map or certificates', async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  const contestId = registerCopy(info.project.name);
  const call = await entrantWithLog(page, 41);
  const other = await (await browser.newContext()).newPage();
  await entrantWithLog(other, 42);

  const visitor = await (await browser.newContext()).newPage();
  const origins = new Set<string>();
  visitor.on('request', (r) => origins.add(new URL(r.url()).origin));
  await useClock(visitor, NOW);

  // The leaderboard: the flag after the avatar, outside the callsign link (US2).
  await visitor.goto(`/contests/${contestId}/leaderboards/overall`);
  const row = visitor.getByRole('row').filter({ hasText: call });
  await expect(row.getByRole('link', { name: call, exact: true })).toBeVisible();
  expect(await flagsIn(visitor, `tr:has(a:text-is("${call}")) .league__call`)).toEqual(['/flags/gb-eng.png']);
  await checkPage(visitor, 'leaderboard with flags');

  // The entrant page: the heading, the grid's country rows; no flags on the map (US1, US2, US4).
  await visitor.goto(`/contests/${contestId}/entrants/${call}`);
  // The loading banner has the same heading: wait for the page itself.
  await expect(visitor.getByRole('table', { name: new RegExp(`${call}'s progress`) })).toBeVisible();
  expect(await flagsIn(visitor, 'main h1')).toEqual(['/flags/gb-eng.png']);
  const grid = await flagsIn(visitor, '.grid');
  expect(grid.length).toBeGreaterThan(5);
  expect(grid).toContain('/flags/de.png');
  expect(grid.filter((g) => g.startsWith('broken'))).toEqual([]);
  await expect(visitor.getByRole('img', { name: /map/ }).locator('image, img')).toHaveCount(0);
  await checkPage(visitor, 'entrant page with flags');

  // The rules page: the countries that count, each with its flag (US1).
  await visitor.goto(`/contests/${contestId}/rules`);
  const countries = visitor.locator('details.countries');
  await expect(countries.locator('summary')).toHaveText(/^The \d+ countries that count$/);
  // A short list starts open; a long one closed (opened here to load its flags).
  await countries.evaluate((d) => ((d as HTMLDetailsElement).open = true));
  expect((await flagsIn(visitor, 'details.countries')).length).toBeGreaterThan(5);
  await checkPage(visitor, 'rules page with countries');
  await noSidewaysScroll(visitor, 'rules page');
  await visitor.goto(`/contests/${contestId}/entrants/${call}`);
  await noSidewaysScroll(visitor, 'entrant page');
  await visitor.goto(`/contests/${contestId}/leaderboards/overall`);
  await noSidewaysScroll(visitor, 'leaderboard');

  // The entrant's own page: "What you need next"; My contacts' Country column (US1, US3).
  await page.goto(`/contests/${contestId}/entrants/${call}`);
  await expect(page.getByRole('heading', { name: 'What you need next' })).toBeVisible();
  await expect(page.locator('section[aria-labelledby="next-heading"] li').first()).toBeVisible();
  expect((await flagsIn(page, 'section[aria-labelledby="next-heading"]')).length).toBeGreaterThan(0);
  await page.goto(`/contests/${contestId}/my-contacts`);
  const contacts = page.getByRole('table', { name: 'Your contacts and whether each counts' });
  await expect(contacts.getByRole('columnheader', { name: 'Country' })).toBeVisible();
  expect((await flagsIn(page, 'main table')).length).toBeGreaterThan(0);
  await checkPage(page, 'my contacts with countries');
  await noSidewaysScroll(page, 'my contacts');

  // Results, a certificate and the Hall of Fame (US2; FR-011).
  sql(`UPDATE contests SET status = 'judging' WHERE id = '${contestId}'`);
  expect(cli('results', ['finalise', contestId, '--reason', 'e2e flags', '--yes'])).toMatch(/Published .* revision 1/);
  await visitor.setViewportSize({ width: 1280, height: 800 });
  await visitor.goto(`/contests/${contestId}/results`);
  await expect(visitor.getByRole('table', { name: /Overall final table/ })).toBeVisible();
  expect(await flagsIn(visitor, 'table .results__call')).toEqual(['/flags/gb-eng.png', '/flags/gb-eng.png']);
  expect((await flagsIn(visitor, '[aria-labelledby="awards-heading"]')).length).toBeGreaterThan(0);
  await checkPage(visitor, 'results with flags');
  const winner = visitor.getByRole('region', { name: 'Awards' }).getByRole('link').first();
  await winner.click();
  await expect(visitor.getByRole('article', { name: /^Certificate of achievement for / })).toBeVisible();
  await expect(visitor.locator('img.flag')).toHaveCount(0);
  await visitor.goto('/hall-of-fame');
  await expect(visitor.getByRole('heading', { name: 'Hall of Fame', level: 1 })).toBeVisible();
  const hof = visitor.locator('li').filter({ has: visitor.getByRole('link', { name: `${call} on QRZ.com (opens in a new tab)` }) });
  if (await hof.count()) expect(await hof.first().locator('img.flag').count()).toBe(1);

  const own = new URL(visitor.url()).origin;
  expect([...origins].filter((o) => o !== own)).toEqual([]);
});
