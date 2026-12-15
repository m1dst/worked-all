/**
 * 023 T055 (FR-021, constitution IX): callsigns as Scrabble tiles on a letter-value contest's
 * leaderboard. The tiles show each letter's value; the link's accessible name is the callsign, once;
 * no horizontal scroll at the phone project's 360 px; axe finds nothing serious.
 */
import AxeBuilder from '@axe-core/playwright';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

const NOW = Date.UTC(2027, 5, 2, 12) / 1000;
const ID = 'tiles-e2e-2027';
const dir = mkdtempSync(join(tmpdir(), 'wa-tiles-'));

test.beforeAll(() => {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  const template = JSON.parse(readFileSync('contests/presets/scrabble-template.json', 'utf8')) as Record<string, unknown>;
  // Tiles only: no secret bonuses (their draw is tested elsewhere).
  const { secretBonuses: _unused, ...rest } = template;
  void _unused;
  const file = join(dir, `${ID}.json`);
  // Tiles show only on a table without breakdown columns (owner, 2026-12-14), so this year table has none.
  const leaderboards = (rest.leaderboards as Record<string, unknown>[]).map((b) => {
    if (!b.callsignTiles) return b;
    const { breakdown: _b, ...plain } = b;
    void _b;
    return plain;
  });
  writeFileSync(file, JSON.stringify({ ...rest, leaderboards, id: ID, title: 'Tiles 2027' }));
  try {
    cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'e2e']);
  } catch {
    /* already registered by an earlier run on this state */
  }
  setRegistrationMode('lists');
});

// Other specs share this database: an extra open contest would change their home page and uploads.
test.afterAll(() => sql(`UPDATE contests SET status = 'draft' WHERE id = '${ID}'`));

test('the year board shows callsigns as tiles, read once by a screen reader, without sideways scrolling', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const call = uniqueCallsign('G');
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

  const visitor = await (await browser.newContext()).newPage();
  await useClock(visitor, NOW);
  await visitor.goto(`/contests/${ID}/leaderboards/year`);
  const link = visitor.getByRole('link', { name: call, exact: true });
  await expect(link).toBeVisible();
  const tiles = link.locator('.tile');
  await expect(tiles).toHaveCount(call.length);
  await expect(link.locator('.tiles')).toHaveAttribute('aria-hidden', 'true');
  // G scores 2 on its tile.
  await expect(tiles.first()).toHaveText('G2');
  const overflow = await visitor.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'no sideways scroll').toBeLessThanOrEqual(0);
  const r = await new AxeBuilder({ page: visitor }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
});
