/**
 * 034 T026, T028 (US1–US4; SC-003, SC-007): a month's table shows contacts, bonus counts and the
 * best contact, and its introduction lists the month's bonuses. A member's upload to a running
 * contest shows in their row with no organiser step. A month with secret bonuses gives nothing
 * about them away, in the page or any board response, until uploads close; then everything shows.
 * At 320 px the table scrolls inside its own box. Axe on each.
 */
import AxeBuilder from '@axe-core/playwright';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { cli, registerViaUi, secretFingerprint, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

const NOW = Date.UTC(2027, 2, 20, 12) / 1000; // March, before uploads close (5 April 2027)
const AFTER = Date.UTC(2027, 3, 6, 12) / 1000;
const ID = 'detail-e2e-2027';
const dir = mkdtempSync(join(tmpdir(), 'wa-detail-'));
const SCOPE = {
  scope: 'mar',
  salt: '1f2e3d4c5b6a79887766a5b4c3d2e1f0',
  rules: [{ when: { weekday: { eq: 'FRI' }, hour: { eq: 17 } }, times: 3, label: 'Friday at five', description: 'Fridays from 17:00 to 17:59 UTC' }],
};
const SECRETS = { format: 'worked-all/secret-bonuses@1', contest: ID, scopes: [SCOPE] };
const SECRET_WORDS = /Friday at five|Fridays from|Secret bonus|secret bonus/;
const VALUES = Object.fromEntries(
  (
    [
      [1, 'AEILNORSTU'],
      [2, 'DG'],
      [3, 'BCMP'],
      [4, 'FHVWY'],
      [5, 'K'],
      [8, 'JX'],
      [10, 'QZ'],
    ] as const
  ).flatMap(([v, l]) => [...l].map((c) => [c, v])),
);

test.beforeAll(() => {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  const contest = {
    schema: 'worked-all/contest@1',
    id: ID,
    title: 'Detail Scrabble 2027',
    period: {
      start: '2027-02-01T00:00:00Z',
      end: '2027-04-01T00:00:00Z',
      uploadsCloseAt: '2027-04-05T00:00:00Z',
      segments: [
        { id: 'feb', title: 'February', start: '2027-02-01T00:00:00Z', end: '2027-03-01T00:00:00Z' },
        { id: 'mar', title: 'March', start: '2027-03-01T00:00:00Z', end: '2027-04-01T00:00:00Z' },
      ],
    },
    entry: { entrants: { callsign: { inList: 'members' } } },
    contacts: { bands: 'all', modes: 'all' },
    entity: { of: 'call', label: 'callsign' },
    countOncePer: ['entity', 'date', 'hour', 'minute', 'band', 'mode'],
    points: {
      value: { fn: 'letterValues', of: 'call', values: VALUES },
      multipliers: [{ when: { weekday: { eq: 'SAT' } }, times: 2, label: 'Saturday' }],
    },
    aggregate: { kind: 'sum' },
    secretBonuses: { multipliers: [2, 3], commitments: [{ scope: 'mar', fingerprint: secretFingerprint(ID, SCOPE) }] },
    leaderboards: [
      { id: 'overall', title: 'Overall' },
      { id: 'feb', title: 'February', segment: 'feb' },
      { id: 'mar', title: 'March', segment: 'mar' },
    ],
  };
  const file = join(dir, `${ID}.json`);
  const secrets = join(dir, `${ID}.secrets.json`);
  writeFileSync(file, JSON.stringify(contest));
  writeFileSync(secrets, JSON.stringify(SECRETS));
  try {
    cli('refdata', ['contest', 'register', file, '--status', 'draft', '--secrets', secrets, '--reason', 'e2e']);
    cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'e2e']);
  } catch {
    /* already registered by an earlier run on this state */
  }
  setRegistrationMode('lists');
});

// Other specs share this database: an extra open contest would change their home page and uploads.
test.afterAll(() => sql(`UPDATE contests SET status = 'draft' WHERE id = '${ID}'`));

async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${label}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join('; ')})`)).toEqual([]);
}

/** Opens a board's page and returns the text of every board response it read. */
async function openBoard(page: Page, board: string): Promise<string[]> {
  const bodies: Promise<string>[] = [];
  const listen = (r: import('@playwright/test').Response) => {
    if (r.url().includes(`/contests/${ID}/boards/`)) bodies.push(r.text());
  };
  page.on('response', listen);
  await page.goto(`/contests/${ID}/leaderboards/${board}`);
  await expect(page.getByRole('table').first()).toBeVisible();
  page.off('response', listen);
  return Promise.all(bodies);
}

const rowOf = (page: Page, call: string) => page.getByRole('row').filter({ hasText: call });

test('month tables show the detail; a secret month shows none of it until uploads close', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const call = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', 'SWINDON', 0, 1, 'e2e')`);
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  // Saturday 6 February: W1AW 10 × 2. Monday 8 February: QZ1X, no bonus (February's best).
  // Friday 5 March at 17:30: K1ABC 13 × 3 = 39, in March's secret ×3.
  const log = join(dir, `${call}.adi`);
  const rec = (c: string, d: string, t: string) =>
    `<STATION_CALLSIGN:${call.length}>${call} <CALL:${c.length}>${c} <QSO_DATE:8>${d} <TIME_ON:4>${t} <BAND:3>20m <MODE:2>CW <EOR>`;
  writeFileSync(log, `<EOH>\n${rec('W1AW', '20270206', '1200')}\n${rec('QZ1X', '20270208', '1200')}\n${rec('K1ABC', '20270305', '1730')}\n`);
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(log);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts?$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });

  // February (public bonuses): the introduction, the columns and the member's row, with no organiser step.
  const visitor = await (await browser.newContext()).newPage();
  await useClock(visitor, NOW);
  const febBodies = await openBoard(visitor, 'feb');
  await expect(visitor.getByText('February’s bonuses:')).toBeVisible();
  await expect(visitor.locator('.period-intro')).toContainText('×2 On a Saturday');
  for (const h of ['Contacts', 'Doubles (×2)', 'Best contact']) await expect(visitor.getByRole('columnheader', { name: h })).toBeVisible();
  const feb = rowOf(visitor, call);
  await expect(feb.getByRole('cell').filter({ hasText: /^QZ1X(?: on QRZ\.com \(opens in a new tab\))? · \d+ pts$/ })).toBeVisible();
  const mine = febBodies.flatMap((b) => (JSON.parse(b) as { rows: { callsign: string; detail?: unknown }[] }).rows).find((r) => r.callsign === call);
  expect(mine?.detail).toMatchObject({ contacts: 2, bonuses: { '2': 1 }, best: { call: 'QZ1X', times: 1 } });
  await axe(visitor, 'February table');

  // At 320 px the table scrolls inside its box; the page itself doesn't.
  await visitor.setViewportSize({ width: 320, height: 800 });
  await visitor.reload();
  await expect(visitor.getByRole('columnheader', { name: 'Best contact' })).toBeAttached();
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await axe(visitor, 'February table at 320 px');

  // March before the reveal: nothing about its bonuses, in the page or any board response.
  const before = await (await browser.newContext()).newPage();
  await useClock(before, NOW);
  const bodies = await openBoard(before, 'mar');
  await expect(before.getByText('March’s bonuses are secret until 5 April 2027. Scores already include them.')).toBeVisible();
  await expect(rowOf(before, call).getByRole('cell', { name: 'K1ABC on QRZ.com (opens in a new tab) · 39 pts', exact: true })).toBeVisible();
  await expect(before.getByRole('columnheader', { name: /Triples|Doubles/ })).toHaveCount(0);
  expect(await before.locator('main').innerText()).not.toMatch(SECRET_WORDS);
  expect(bodies.length).toBeGreaterThan(0);
  for (const b of bodies) expect(b).not.toMatch(SECRET_WORDS);
  await axe(before, 'March table (secret)');

  // After uploads close: the revealed bonus, its count and its name.
  const after = await (await browser.newContext()).newPage();
  await useClock(after, AFTER);
  await openBoard(after, 'mar');
  await expect(after.locator('.period-intro')).toContainText('×3 Friday at five');
  await expect(after.getByRole('columnheader', { name: 'Triples (×3)' })).toBeVisible();
  await expect(rowOf(after, call).getByRole('cell', { name: 'K1ABC on QRZ.com (opens in a new tab) · 39 pts · ×3 Friday at five', exact: true })).toBeVisible();
  await axe(after, 'March table (revealed)');
});
