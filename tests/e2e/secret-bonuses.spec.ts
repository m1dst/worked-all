/**
 * 023 T043 (ADR-0024): secret bonuses in the browser. An open contest with a secret ×3 on Fridays
 * from 17:00 UTC, an entrant's upload inside it; their contacts say "secret bonus", the rules page
 * says secret bonuses exist and links the checker, which shows the rules and checks them once
 * uploads close (test clock); the playground checks a pasted secrets file. Axe in both themes.
 */
import AxeBuilder from '@axe-core/playwright';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

const NOW = Date.UTC(2027, 11, 2, 12) / 1000; // before uploads close (5 Dec 2027)
const AFTER = Date.UTC(2027, 11, 6, 12) / 1000;
const ID = 'secret-e2e-2027';
const dir = mkdtempSync(join(tmpdir(), 'wa-secrets-'));
/**
 * The fingerprint, computed here as the engine does (ADR-0024): Playwright can't load the engine's
 * TypeScript from node_modules. Keys are sorted as radio-kit's canonicalJson sorts them; registering
 * the contest checks the result, so a drift would fail this test.
 */
const sortKeys = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(sortKeys)
    : v !== null && typeof v === 'object'
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]),
        )
      : v;
const fingerprint = (contest: string, s: { scope: string; salt: string; rules: unknown }) =>
  createHash('sha256')
    .update(`worked-all-secret-bonuses|${contest}|${s.scope}|${s.salt}|${JSON.stringify(sortKeys(s.rules))}`)
    .digest('hex');

const SCOPE = {
  scope: '*',
  salt: '0f1e2d3c4b5a69788796a5b4c3d2e1f0',
  rules: [{ when: { weekday: { eq: 'FRI' }, hour: { eq: 17 } }, times: 3, label: 'Friday at five', description: 'Fridays from 17:00 to 17:59 UTC' }],
};
const SECRETS = { format: 'worked-all/secret-bonuses@1', contest: ID, scopes: [SCOPE] };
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
let contest: Record<string, unknown>;

test.beforeAll(() => {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  contest = {
    schema: 'worked-all/contest@1',
    id: ID,
    title: 'Secret Scrabble 2027',
    period: { start: '2027-02-01T00:00:00Z', end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' },
    entry: { entrants: { callsign: { inList: 'members' } } },
    contacts: { bands: 'all', modes: 'all' },
    entity: { of: 'call', label: 'callsign' },
    countOncePer: ['entity', 'date', 'hour', 'minute', 'band', 'mode'],
    points: { value: { fn: 'letterValues', of: 'call', values: VALUES } },
    aggregate: { kind: 'sum' },
    secretBonuses: { multipliers: [2, 3], commitments: [{ scope: '*', fingerprint: fingerprint(ID, SCOPE) }] },
    leaderboards: [{ id: 'overall', title: 'Overall' }],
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

async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${label}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join('; ')})`)).toEqual([]);
}

test('scores with the secret bonus, keeps it secret until uploads close, then checks it', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const call = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', 'SWINDON', 0, 1, 'e2e')`);
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  // 5 March 2027 is a Friday: 17:30 is inside the secret ×3.
  const log = join(dir, `${call}.adi`);
  writeFileSync(log, `<EOH>\n<STATION_CALLSIGN:${call.length}>${call} <CALL:5>K1ABC <QSO_DATE:8>20270305 <TIME_ON:4>1730 <BAND:3>20m <MODE:2>CW <EOR>\n`);
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(log);
  await expect(page.getByText("Secret bonuses may add to these scores. They're applied when your log is uploaded.")).toBeVisible();
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts?$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });

  await page.goto(`/contests/${ID}/my-contacts`);
  await expect(page.getByText(/13 × 3 \(secret bonus\) = 39/)).toBeVisible();
  await expect(page.getByText(/Friday at five/)).toHaveCount(0);

  const visitor = await (await browser.newContext()).newPage();
  await useClock(visitor, NOW);
  await visitor.goto(`/contests/${ID}/rules`);
  await expect(visitor.getByText(/^This contest has secret bonuses\./)).toBeVisible();
  await expect(visitor.getByText(/Friday at five/)).toHaveCount(0);
  await visitor.getByRole('link', { name: 'Check the secret bonuses' }).click();
  await expect(visitor.getByRole('heading', { name: 'Check the secret bonuses', level: 1 })).toBeVisible();
  await expect(visitor.getByText(/Revealed when uploads close on 5 Dec 2027/)).toBeVisible();
  for (const scheme of ['light', 'dark'] as const) {
    await visitor.emulateMedia({ colorScheme: scheme });
    await visitor.reload();
    await expect(visitor.getByRole('heading', { name: 'The whole contest' })).toBeVisible();
    await axe(visitor, `${scheme} secret checker (before)`);
  }

  const later = await (await browser.newContext()).newPage();
  await useClock(later, AFTER);
  await later.goto(`/contests/${ID}/secrets`);
  await expect(later.getByText('×3 Friday at five: Fridays from 17:00 to 17:59 UTC')).toBeVisible();
  await later.getByRole('button', { name: 'Check The whole contest' }).click();
  await expect(later.getByRole('status')).toHaveText(/^✓ These rules match the fingerprint published with the contest\./);
  await axe(later, 'secret checker (after)');
  await later.goto(`/contests/${ID}/rules`);
  await expect(later.getByText('Friday at five (×3): Fridays from 17:00 to 17:59 UTC.')).toBeVisible();
});

test('the playground checks a pasted secrets file against the rules', async ({ page }) => {
  await page.goto('/playground');
  await page.getByLabel('Rules document (JSON)').fill(JSON.stringify(contest, null, 2));
  await page.getByLabel('Secret bonuses file (optional)').fill(JSON.stringify(SECRETS));
  await expect(page.getByText('✓ The whole contest: matches its fingerprint')).toBeVisible();
  await page.getByLabel('Secret bonuses file (optional)').fill(JSON.stringify({ ...SECRETS, scopes: [{ ...SCOPE, salt: 'f'.repeat(32) }] }));
  await expect(page.getByText(/^✗ The whole contest: /)).toBeVisible();
});
