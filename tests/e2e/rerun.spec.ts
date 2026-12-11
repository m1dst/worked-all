/**
 * 025 T031 (quickstart §3 as one journey, synthetic): a finished contest re-run from members' logs.
 * The contest is registered open after its uploads closed, advanced to judging, dry-run, imported
 * and finalised with the organiser's commands; the site shows its leaderboard and the re-run note;
 * a member claims their imported record with a recovery code. The source is the scrabble-2026
 * fixture with fresh callsigns, so it can't meet another spec's accounts.
 */
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { cli, cliAt, ownAddress, sql, uniqueCallsign } from './helpers.js';

const ID = `rerun-e2e-${Date.now().toString(36)}`;
const FIXTURE = 'contests/presets/__fixtures__/scrabble-2026';
const REGISTERED = '2026-12-05T09:00:00Z';
const LATER = '2026-12-05T10:00:00Z';
const dir = mkdtempSync(join(tmpdir(), 'wa-rerun-'));
const source = join(dir, 'source');
const calls: Record<string, string> = {};

test.beforeAll(() => {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  // Fresh five-letter callsigns stand in for the fixture's (the ADIF field lengths stay right).
  for (const old of ['G0TST', 'G4AND', 'M0KYB']) calls[old] = uniqueCallsign('M');
  const swap = (text: string) => Object.entries(calls).reduce((t, [a, b]) => t.replaceAll(a, b), text);
  mkdirSync(source);
  writeFileSync(join(source, 'entrants.json'), swap(readFileSync(join(FIXTURE, 'entrants.json'), 'utf8')));
  for (const old of Object.keys(calls)) writeFileSync(join(source, `log-${calls[old]}.adi`), swap(readFileSync(join(FIXTURE, `log-${old}.adi`), 'utf8')));
  for (const [old, grp, list] of [
    ['G0TST', 'SWINDON', 'members'],
    ['M0KYB', 'SWINDON', 'members'],
    ['G4AND', 'ANDOVER', 'invited'],
  ] as const)
    sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('${list}', '${calls[old]}', '${grp}', 0, 1, 'e2e')`);
  const rules = JSON.parse(readFileSync('contests/presets/scrabble-2026.json', 'utf8')) as Record<string, unknown>;
  const file = join(dir, `${ID}.json`);
  writeFileSync(file, JSON.stringify({ ...rules, id: ID, title: 'Scrabble 2026 (re-run)' }));
  cliAt('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'e2e re-run'], REGISTERED);
  cliAt('results', ['advance', ID, '--reason', 'e2e re-run'], LATER);
});

test('a finished contest re-run from members’ logs, finalised, and claimed', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const dry = JSON.parse(cliAt('admin', ['contest', 'rerun', ID, '--from', source, '--dry-run', '--json'], LATER)) as {
    problems: unknown[];
    entrants: { account: string }[];
    otherContests: string[];
  };
  expect(dry.problems, JSON.stringify(dry.otherContests)).toEqual([]);
  expect(dry.entrants.map((e) => e.account)).toEqual(['new', 'new', 'new']);

  const out = cliAt('admin', ['contest', 'rerun', ID, '--from', source, '--reason', 'e2e re-run', '--yes'], LATER);
  expect(out).toMatch(/Rebuilt .*: 3 entrants scored\./);

  await page.goto(`/contests/${ID}`);
  await expect(page.getByText("Played on the club's earlier scoring service in 2026; re-run on this site from the members' logs.")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.goto(`/contests/${ID}/leaderboards/year`);
  const g0tst = page.getByRole('row').filter({ hasText: calls.G0TST! });
  await expect(g0tst).toContainText('295');
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);

  cliAt('results', ['finalise', ID, '--reason', 'e2e results night', '--yes'], LATER);
  await page.goto(`/contests/${ID}/results`);
  await expect(page.getByText("Played on the club's earlier scoring service in 2026; re-run on this site from the members' logs.")).toBeVisible();
  await expect(page.getByText(calls.G0TST!).first()).toBeVisible();

  // The member claims the imported record: no key existed until the recovery code.
  const code = (JSON.parse(cli('entrants', ['recovery', 'issue', calls.G0TST!, '--reason', 'claiming (e2e)', '--json'])) as { code: string }).code;
  const member = await (await browser.newContext()).newPage();
  await ownAddress(member);
  await member.goto('/recover');
  await member.getByLabel('Callsign', { exact: true }).fill(calls.G0TST!);
  await member.getByLabel('Recovery code').fill(code);
  await member.getByRole('button', { name: 'Get a new key' }).click();
  await expect(member.getByRole('heading', { name: 'Your new access key' })).toBeVisible();
});
