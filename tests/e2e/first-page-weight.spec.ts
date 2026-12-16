/**
 * 036 (FR-001–FR-003, SC-001, SC-002; contracts/build-guard.md): first pages load only the main
 * chunk, and the main chunk is light, because it carries no rules engine. The Results tab adds only
 * its own chunk.
 */
import AxeBuilder from '@axe-core/playwright';
import { gzipSync } from 'node:zlib';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

const NOW = Date.UTC(2027, 5, 2, 12) / 1000;
const ID = 'weight-e2e-2027';
const MAIN_CHUNK_LIMIT_KB = 110;
const dir = mkdtempSync(join(tmpdir(), 'wa-weight-'));

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  // A letter-value contest, so the leaderboard and My Contacts draw callsign tiles.
  const template = JSON.parse(readFileSync('contests/presets/scrabble-template.json', 'utf8')) as Record<string, unknown>;
  const { secretBonuses: _unused, ...rest } = template;
  void _unused;
  const leaderboards = (rest.leaderboards as Record<string, unknown>[]).map((b) => {
    if (!b.callsignTiles) return b;
    const { breakdown: _b, ...plain } = b;
    void _b;
    return plain;
  });
  const file = join(dir, `${ID}.json`);
  writeFileSync(file, JSON.stringify({ ...rest, leaderboards, id: ID, title: 'Weight 2027' }));
  try {
    cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'e2e']);
  } catch {
    /* already registered by an earlier run on this state */
  }
  setRegistrationMode('lists');
});

// Other specs share this database: an extra open contest would change their home page and uploads.
test.afterAll(() => sql(`UPDATE contests SET status = 'draft' WHERE id = '${ID}'`));

/** The site's script files (`/assets/*.js`) requested while `visit` runs. */
async function scriptsDuring(page: Page, visit: () => Promise<void>): Promise<string[]> {
  const seen = new Set<string>();
  const onRequest = (r: { url(): string }) => {
    const { pathname } = new URL(r.url());
    if (pathname.startsWith('/assets/') && pathname.endsWith('.js')) seen.add(pathname.slice('/assets/'.length));
  };
  page.on('request', onRequest);
  await visit();
  await page.waitForLoadState('networkidle');
  page.off('request', onRequest);
  return [...seen].sort();
}

async function mainChunkOf(page: Page): Promise<string> {
  const src = await page.locator('script[type="module"][src]').first().getAttribute('src');
  expect(src, 'index.html loads a module script').toBeTruthy();
  return src!.replace(/^\/assets\//, '');
}

let call = '';

test('first pages load only the main chunk, which carries no rules engine', async ({ page, browser, request }) => {
  test.setTimeout(180_000);
  call = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', 'SWINDON', 0, 1, 'e2e')`);
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  const log = join(dir, `${call}.adi`);
  writeFileSync(log, `<EOH>\n<STATION_CALLSIGN:${call.length}>${call} <CALL:4>QZ1X <QSO_DATE:8>20270310 <TIME_ON:4>1200 <BAND:3>20m <MODE:2>CW <EOR>\n`);
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(log);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts?$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });

  // A visitor with an empty cache: each page in a fresh context, so nothing is cached.
  const visitorPages: [string, string, RegExp | string][] = [
    ['home', '/', /Worked All/],
    ['contest', `/contests/${ID}`, 'Weight 2027'],
    ['leaderboard', `/contests/${ID}/leaderboards/year`, call],
    ['entrant', `/contests/${ID}/entrants/${call}`, call],
  ];
  let main = '';
  for (const [name, path, text] of visitorPages) {
    const ctx = await browser.newContext();
    const visitor = await ctx.newPage();
    await useClock(visitor, NOW);
    const scripts = await scriptsDuring(visitor, async () => {
      await visitor.goto(path);
      await expect(visitor.getByText(text).first()).toBeVisible();
    });
    main = await mainChunkOf(visitor);
    expect(scripts, `${name} (${path}) loads only the main chunk`).toEqual([main]);
    await ctx.close();
  }

  // Signed in: My Contacts draws the tiles too.
  const mine = await scriptsDuring(page, async () => {
    await page.goto(`/contests/${ID}/my-contacts`);
    await expect(page.getByText('QZ1X').first()).toBeVisible();
  });
  expect(
    mine.filter((s) => s !== main),
    'My Contacts loads only the main chunk',
  ).toEqual([]);

  // The Results tab adds its own chunk and nothing else.
  const ctx = await browser.newContext();
  const visitor = await ctx.newPage();
  await useClock(visitor, NOW);
  const results = await scriptsDuring(visitor, async () => {
    await visitor.goto(`/contests/${ID}/results`);
    await expect(visitor.getByRole('heading', { level: 1 })).toBeVisible();
  });
  const extra = results.filter((s) => s !== main);
  expect(extra.length, `Results tab loads one chunk of its own, got: ${extra.join(', ')}`).toBe(1);
  expect(extra[0]).toMatch(/^Results-/);
  await ctx.close();

  // The main chunk is light (SC-001).
  const body = await (await request.get(`/assets/${main}`)).body();
  const kb = gzipSync(body).length / 1024;
  expect(kb, `main chunk ${main} is ${kb.toFixed(1)} KB gzipped`).toBeLessThanOrEqual(MAIN_CHUNK_LIMIT_KB);
});

test("a page whose chunk won't load says so, with a Reload button, after one automatic reload", async ({ browser }) => {
  for (const width of [320, 1280]) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 } });
    const page = await ctx.newPage();
    await useClock(page, NOW);
    // As after a deploy: the old tab's chunk file is gone.
    await page.route('**/assets/Playground-*.js', (r) => r.fulfill({ status: 404, body: 'gone' }));
    let loads = 0;
    page.on('load', () => (loads += 1));
    await page.goto('/playground');
    await expect(page.getByRole('heading', { name: "This page didn't load" })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
    expect(loads, 'the page reloaded once by itself, then stopped').toBe(2);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
    await ctx.close();
  }
});
