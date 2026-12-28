/**
 * 013 T017 (US2; FR-004–FR-006, SC-002, SC-003): the whole WAE 2027 season, rehearsed on a fresh local
 * installation with the real tools and the site, by the test clock. Expected scores are worked out by
 * hand in fixtures/README.md. Synthetic data only; nothing leaves this computer.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { retryWhileLocked } from '../../scripts/lib/db-busy.js';
import { wranglerBin } from '../../scripts/lib/tool-bins.js';
import { cliAt, CONFIG, registerViaUi, signInViaUi, STATE, useClock } from '../e2e/helpers.js';
import { expected, step, writeReport } from './report.js';

const C = 'wae-2027';
const FIX = 'tests/rehearsal/fixtures';
const T = (iso: string) => Date.parse(iso) / 1000;
const BEFORE = '2026-12-20T12:00:00Z';
const OPENING = '2027-01-01T00:00:01Z';
const FEBRUARY = '2027-02-15T12:00:00Z';
const MARCH = '2027-03-01T12:00:00Z';
const CLOSING = '2027-12-05T00:00:01Z';
const JUDGING = '2027-12-10T12:00:00Z';
const ENTRANTS = ['G4RHA', 'G4RHB', 'M5RHC', 'G4RHD', 'M6RSW', 'M7RAN'];
const OLDER = { G4RHA: 10, M6RSW: 5, G4RHB: 4, M7RAN: 3, M5RHC: 2, G4RHD: 1 };
const NEWER = { ...OLDER, G4RHA: 9 };
const TABLES = ['players', 'entries', 'contacts', 'scores', 'adjustments', 'result_revisions', 'result_rows', 'award_results', 'certificates'];

/** SQL rows (JSON) from a local D1 state folder; read again if the server had the file locked. */
function rows(statement: string, state = STATE): Record<string, unknown>[] {
  const out = retryWhileLocked(() =>
    execFileSync(process.execPath, [wranglerBin(), 'd1', 'execute', 'DB', '-c', CONFIG, '--local', '--persist-to', state, '--json', '--command', statement], {
      encoding: 'utf8',
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: 'true' },
    }),
  );
  return (JSON.parse(out) as { results: Record<string, unknown>[] }[])[0]!.results;
}

/** 015: the season watch's codes for the rehearsal's database, print only (nothing is sent). */
function watchCodes(at: string): string[] {
  const out = retryWhileLocked(() =>
    execFileSync(
      process.execPath,
      [resolve('node_modules/tsx/dist/cli.mjs'), resolve('scripts/watch.ts'), '--local', '--config', CONFIG, '--persist-to', STATE, '--json'],
      { encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WA_TEST_NOW: at } },
    ),
  );
  const json = JSON.parse(out.slice(out.lastIndexOf('\n{') + 1)) as { mode: string; plan: { kind: string }; actions: { code: string }[] };
  expect(json.plan.kind).toBe('print');
  return json.actions.map((a) => a.code);
}

/** SHA-256 of a table's rows, order-independent. */
const digest = (table: string, state?: string) =>
  createHash('sha256')
    .update(
      rows(`SELECT * FROM ${table}`, state)
        .map((r) => JSON.stringify(r))
        .sort()
        .join('\n'),
    )
    .digest('hex');

async function totals(page: Page, board: string): Promise<Record<string, number>> {
  const r = await page.request.get(`/api/v1/contests/${C}/boards/${board}`);
  expect(r.ok(), `board ${board}`).toBe(true);
  const body = (await r.json()) as { rows: { callsign: string; total: number }[] };
  return Object.fromEntries(body.rows.map((x) => [x.callsign, x.total]));
}

async function at(browser: Browser, iso: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await useClock(page, T(iso));
  return page;
}

test.describe.configure({ mode: 'serial' });

test.afterAll(() => {
  const { path } = writeReport();
  console.log(`Rehearsal report: ${resolve(path)}`);
});

test('the WAE 2027 season, end to end', async ({ browser }) => {
  const dir = mkdtempSync(join(tmpdir(), 'wa-rehearsal-'));
  /** Each entrant's access key (synthetic; kept in memory only). */
  const keys = new Map<string, string>();

  await step(1, async () => {
    const page = await at(browser, BEFORE);
    const config = (await (await page.request.get('/api/v1/config')).json()) as { clubName: string };
    expect(config.clubName).toBe(expected(1, 'Test Club'));
    expect(rows('SELECT COUNT(*) AS n FROM contests')[0]!.n).toBe(0);
  });

  await step(2, async () => {
    cliAt('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-older.dat'], BEFORE);
    cliAt('refdata', ['members', 'sync', '--file', `${FIX}/members.csv`], BEFORE);
    for (const [club, file] of [
      ['swindon', 'invited-swindon.txt'],
      ['andover', 'invited-andover.txt'],
    ])
      cliAt('refdata', ['list', 'import', 'invited', '--group', club!, `${FIX}/${file}`, '--reason', `Rehearsal: ${club} list`], BEFORE);
    cliAt('entrants', ['registration', 'mode', 'lists', '--reason', 'Rehearsal: members and invited clubs', '--yes'], BEFORE);
    const invited = cliAt('refdata', ['list', 'show', 'invited'], BEFORE);
    expect(invited).toMatch(/M6RSW\s+SWINDON/);
    expect(invited).toMatch(/M7RAN\s+ANDOVER/);
    const members = cliAt('refdata', ['list', 'show', 'members'], BEFORE);
    for (const call of ['G4RHA', 'G4RHB', 'M5RHC', 'G4RHD']) expect(members).toContain(call);
    expect(rows('SELECT COUNT(*) AS n FROM list_periods WHERE valid_to IS NULL')[0]!.n).toBe(expected(2, 6));
  });

  await step(3, async () => {
    cliAt('admin', ['contest', 'draft', 'contests/presets/wae-2027.json', '--reason', 'Rehearsal: WAE 2027 rules'], BEFORE);
    cliAt('admin', ['contest', 'publish', C, '--reason', 'Rehearsal: publish WAE 2027', '--yes'], BEFORE);
    expect(rows(`SELECT status FROM contests WHERE id = '${C}'`)[0]!.status).toBe(expected(3, 'published'));
  });

  await step(4, async () => {
    cliAt('results', ['advance', C, '--reason', 'Rehearsal: opening day', '--yes'], OPENING);
    expect(rows(`SELECT status FROM contests WHERE id = '${C}'`)[0]!.status).toBe('open');
    const page = await at(browser, OPENING);
    await page.goto('/');
    await expect(page.getByRole('link', { name: expected(4, /Enter Worked All Europe 2027/) })).toBeVisible();
    // 015: on opening day the season watch has one thing to say: no backup yet.
    expect(watchCodes(OPENING)).toEqual(['backup-none']);
  });

  await step(5, async () => {
    for (const call of ENTRANTS) {
      const page = await at(browser, FEBRUARY);
      keys.set(call, await registerViaUi(page, call, { next: `/contests/${C}/enter` }));
      await useClock(page, T(FEBRUARY));
      await page.getByRole('button', { name: 'Enter', exact: true }).click();
      await expect(page.getByText(/Entered ✓/)).toBeVisible();
      await page.goto('/upload');
      await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
      await page.getByLabel('Log file (ADIF)').setInputFiles(`${FIX}/${call}.adi`);
      await page.getByRole('button', { name: /^Upload [\d,]+ contacts?$/ }).click();
      await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
      await page.context().close();
    }
    expect(rows(`SELECT COUNT(*) AS n FROM entries WHERE contest_id = '${C}'`)[0]!.n).toBe(expected(5, 6));
  });

  await step(6, async () => {
    const page = await at(browser, FEBRUARY);
    expect(await totals(page, 'overall')).toEqual(expected(6, OLDER));
    expect(await totals(page, 'swindon')).toEqual({ M6RSW: 5 });
    expect(await totals(page, 'andover')).toEqual({ M7RAN: 3 });
    await page.goto(`/contests/${C}/leaderboards/overall`);
    await expect(page.getByRole('row').nth(1)).toContainText('G4RHA');
    await page.goto(`/contests/${C}/entrants/G4RHA`);
    await expect(page.getByRole('heading', { name: /G4RHA/ }).first()).toBeVisible();
  });

  await step(7, async () => {
    cliAt('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat'], MARCH);
    for (let i = 0; i < 20; i++) {
      cliAt('scoring', ['step'], MARCH);
      const pending = rows(
        "SELECT (SELECT COUNT(*) FROM rescore_requests WHERE done_at IS NULL) + (SELECT COUNT(*) FROM scoring_jobs WHERE status IN ('pending', 'running')) AS n",
      )[0]!.n;
      if (pending === 0) break;
    }
    const page = await at(browser, MARCH);
    expect(await totals(page, 'overall')).toEqual(expected(7, NEWER));
  });

  await step(8, async () => {
    cliAt('results', ['advance', C, '--reason', 'Rehearsal: uploads close', '--yes'], CLOSING);
    expect(rows(`SELECT status FROM contests WHERE id = '${C}'`)[0]!.status).toBe('judging');
    const page = await at(browser, '2027-12-06T12:00:00Z');
    await signInViaUi(page, 'G4RHA', keys.get('G4RHA')!);
    await page.goto('/upload');
    await expect(page.getByText(expected(8, 'There are no contests taking uploads at the moment.'))).toBeVisible();
    // 015: closing went as scheduled, so still only the backup.
    expect(watchCodes('2027-12-06T12:00:00Z')).toEqual(['backup-none']);
  });

  await step(9, async () => {
    cliAt(
      'results',
      ['adjust', C, 'points', 'G4RHA', 'overall', '-3', '--public', 'Rehearsal: a judges’ adjustment', '--reason', 'Rehearsal', '--yes'],
      JUDGING,
    );
    const page = await at(browser, JUDGING);
    expect((await totals(page, 'overall')).G4RHA).toBe(6);
    const preview = cliAt('results', ['awards', C], JUDGING);
    for (const [award, call] of [
      ['Overall Winner', 'G4RHA'],
      ['Swindon Club Winner', 'M6RSW'],
      ['Andover Club Winner', expected(9, 'M7RAN')],
    ])
      expect(preview).toMatch(new RegExp(`${award}[\\s\\S]*?${call}`));
  });

  await step(10, async () => {
    const out = cliAt('results', ['finalise', C, '--reason', 'Rehearsal: results night', '--yes'], JUDGING);
    expect(out).toMatch(/Published .* revision 1/);
    const page = await at(browser, JUDGING);
    await page.goto(`/contests/${C}/results`);
    await expect(page.getByRole('region', { name: 'Awards' }).getByRole('heading', { name: expected(10, 'Overall Winner') })).toBeVisible();
  });

  await step(11, async () => {
    const page = await at(browser, JUDGING);
    const results = (await (await page.request.get(`/api/v1/contests/${C}/results`)).json()) as {
      awards: { title: string; places: { winners: { callsign: string; certificate: string | null }[] }[] }[];
    };
    const winners = results.awards.flatMap((a) => a.places.flatMap((p) => p.winners));
    expect(winners.map((w) => w.callsign).sort()).toEqual(expected(11, ['G4RHA', 'M6RSW', 'M7RAN']));
    for (const w of winners) {
      expect(w.certificate, w.callsign).toBeTruthy();
      await page.goto(`/certificates/${w.certificate}`);
      await expect(page.getByRole('article', { name: `Certificate of achievement for ${w.callsign}` })).toBeVisible();
    }
  });

  await step(12, async () => {
    expect(cliAt('scoring', ['rebuild', C], JUDGING)).toMatch(new RegExp(`${C}: identical`));
    cliAt('admin', ['backup', '--out', join(dir, 'backups')], JUDGING);
    const file = readdirSync(join(dir, 'backups')).find((f) => f.endsWith('.sql'))!;
    const fresh = join(dir, 'restored');
    execFileSync(
      process.execPath,
      [
        resolve('node_modules/tsx/dist/cli.mjs'),
        resolve('scripts/admin.ts'),
        'restore',
        '--file',
        join(dir, 'backups', file),
        '--config',
        CONFIG,
        '--persist-to',
        fresh,
        '--as',
        'e2e',
      ],
      { encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } },
    );
    const differ = TABLES.filter((t) => digest(t) !== digest(t, fresh));
    expect(differ).toEqual(expected(12, []));
    for (const t of TABLES) expect(rows(`SELECT COUNT(*) AS n FROM ${t}`, fresh)[0]!.n, t).toBeGreaterThan(0);
    // 015: the backup is recorded in the database, so the season watch has nothing left to say.
    expect(watchCodes(JUDGING)).toEqual([]);
  });

  await step(13, async () => {
    // 029 T036: the year's figures are published offline, then read by members and visitors.
    expect(cliAt('admin', ['wrapped', '2027', 'publish', '--reason', 'Rehearsal: Year on the Air'], JUDGING)).toMatch(/Year on the Air 2027/);
    const page = await at(browser, JUDGING);
    await page.goto('/wrapped/2027/G4RHA');
    await expect(page.getByRole('region', { name: "G4RHA's 2027 on the air" })).toBeVisible();
    await page.goto('/wrapped/2027');
    await expect(page.getByRole('region', { name: "Test Club's 2027 on the air" })).toBeVisible();
    await page.keyboard.press('End');
    const members = page.getByRole('list', { name: 'Members who shared their year' });
    await expect(members.getByRole('link', { name: expected(13, 'G4RHA') })).toBeVisible();
  });

  await step(14, async () => {
    // 030 T033 (SC-002): an organiser's Activity page, each headline figure against SQL.
    cliAt('admin', ['organisers', 'add', 'G4RHA', '--reason', 'Rehearsal: an organiser'], JUDGING);
    const page = await at(browser, JUDGING);
    await signInViaUi(page, 'G4RHA', keys.get('G4RHA')!);
    await page.goto('/organiser/activity');
    await expect(page.getByText(expected(14, 'The most recent season, ended 1 December 2027'))).toBeVisible();
    const figure = async (term: string) =>
      Number(
        (await page
          .locator('.activity-figure', { has: page.getByText(term, { exact: true }) })
          .locator('.activity-figure-value')
          .textContent())!.replace(/,/g, ''),
      );
    const n = (sql: string) => Number(rows(sql)[0]!.n);
    const now = T(JUDGING);
    const taking = `FROM entries e JOIN players p ON p.id = e.player_id AND p.status = 'active' WHERE e.status = 'active' AND e.contest_id = '${C}'`;
    const uploadedSince = (t: number) =>
      n(
        `SELECT COUNT(DISTINCT e.player_id) AS n ${taking} AND EXISTS (SELECT 1 FROM imports i WHERE i.player_id = e.player_id AND i.status = 'completed' AND i.completed_at >= ${t})`,
      );
    expect(await figure('Members taking part')).toBe(n(`SELECT COUNT(DISTINCT e.player_id) AS n ${taking}`));
    expect(await figure('Members taking part')).toBe(6);
    expect(await figure('Uploaded in the last 7 days')).toBe(uploadedSince(now - 7 * 86_400));
    expect(await figure('Uploaded in the last 30 days')).toBe(uploadedSince(now - 30 * 86_400));
    expect(await figure('Entered, never uploaded')).toBe(n(`SELECT COUNT(*) AS n ${taking} AND e.first_upload_at IS NULL`));
    expect(await figure('New members this month')).toBe(
      n(`SELECT COUNT(*) AS n FROM players WHERE status = 'active' AND created_at >= ${T('2027-12-01T00:00:00Z')}`),
    );
    // Every upload was folded into the summaries: the scheme's weeks hold all six.
    expect(n(`SELECT COALESCE(SUM(uploads), 0) AS n FROM activity_weeks WHERE contest_id = '${C}'`)).toBe(
      n(`SELECT COUNT(*) AS n FROM imports WHERE status = 'completed' AND (source IS NULL OR source <> 'hand')`),
    );
    const scheme = page.getByRole('region', { name: 'Schemes', exact: true }).getByRole('row').filter({ hasText: 'Worked All Europe 2027' });
    await expect(scheme.getByRole('cell').nth(1)).toHaveText(String(n(`SELECT COUNT(*) AS n ${taking} AND e.first_upload_at IS NOT NULL`)));
  });
});
