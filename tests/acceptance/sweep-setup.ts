/**
 * 014's sweep setup (AC8), shared by `a11y-all.spec.ts` and 019's `a11y-checklist.spec.ts`: open,
 * final and Bingo contests, a signed-in entrant with an upload, results with certificates, an
 * archive. Synthetic data; each Playwright project sets up its own contests.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Browser, type Page } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { cli, registerViaUi, secretFingerprint, setRegistrationMode, sql, uniqueCallsign, useClock } from '../e2e/helpers.js';
import type { Setup } from './views.js';

export const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
const dir = mkdtempSync(join(tmpdir(), 'wa-acc-a11y-'));

export function registerCopy(preset: string, id: string, title: string, extra: Record<string, unknown> = {}): void {
  const rules = JSON.parse(readFileSync(`contests/presets/${preset}.json`, 'utf8')) as Record<string, unknown>;
  const file = join(dir, `${id}.json`);
  writeFileSync(file, JSON.stringify({ ...rules, id, title, ...extra }));
  cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'acceptance']);
}

/** 023: a copy of scrabble-template with one whole-contest secret bonus, registered with its secrets. */
export function registerSecretCopy(id: string, title: string): void {
  const rules = JSON.parse(readFileSync('contests/presets/scrabble-template.json', 'utf8')) as Record<string, unknown>;
  const scope = {
    scope: '*',
    salt: '0f1e2d3c4b5a69788796a5b4c3d2e1f0',
    rules: [{ when: { weekday: { eq: 'FRI' }, hour: { eq: 17 } }, times: 3, label: 'Friday at five', description: 'Fridays from 17:00 to 17:59 UTC' }],
  };
  const doc = {
    ...rules,
    id,
    title,
    secretBonuses: { multipliers: [2, 3], stack: false, commitments: [{ scope: '*', fingerprint: secretFingerprint(id, scope) }] },
  };
  const file = join(dir, `${id}.json`);
  const secrets = join(dir, `${id}.secrets.json`);
  writeFileSync(file, JSON.stringify(doc));
  writeFileSync(secrets, JSON.stringify({ format: 'worked-all/secret-bonuses@1', contest: id, scopes: [scope] }));
  cli('refdata', ['contest', 'register', file, '--status', 'draft', '--secrets', secrets, '--reason', 'acceptance']);
  cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'acceptance']);
}

/** Builds everything the views need, for this project. */
/** `prefix` keeps two sweeps' contests apart when they share one server (019). */
export async function setUp(browser: Browser, project: string, prefix = 'acc'): Promise<{ s: Setup; signedIn: Page }> {
  const tag = project.split('-')[0]!;
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported by the other project */
  }
  try {
    cli('archive', ['import', 'apps/worker/test/fixtures/archive/wac-2015.json', '--reason', 'acceptance']);
  } catch {
    /* already imported */
  }
  const contest = `${prefix}-open-${tag}`;
  const final = `${prefix}-final-${tag}`;
  const bingo = `${prefix}-bingo-${tag}`;
  registerCopy('wae-2027', contest, `Acceptance Open 2027 (${tag})`);
  registerCopy('wae-2027', final, `Acceptance Final 2027 (${tag})`);
  registerCopy('bingo-2028', bingo, `Acceptance Bingo 2027 (${tag})`, {
    period: { start: '2027-02-01T00:00:00Z', end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' },
  });
  const secrets = `${prefix}-secrets-${tag}`;
  registerSecretCopy(secrets, `Acceptance Secrets 2027 (${tag})`);
  setRegistrationMode('lists');

  const callsign = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${callsign}', '', 0, 1, 'acceptance')`);
  const signedIn = await (await browser.newContext()).newPage();
  await useClock(signedIn, NOW);
  await registerViaUi(signedIn, callsign);
  // 024: the signed-in entrant is also an organiser, so the sweep reaches the organiser pages.
  cli('admin', ['organisers', 'add', callsign, '--reason', 'acceptance']);
  await useClock(signedIn, NOW);
  const log = join(dir, `${callsign}.adi`);
  writeFileSync(log, toAdif(makeTestRecords({ count: 300, seed: 14, call: callsign })));
  await signedIn.goto('/upload');
  await expect(signedIn.getByLabel('Log file (ADIF)')).toBeEnabled();
  await signedIn.getByLabel('Log file (ADIF)').setInputFiles(log);
  await signedIn.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(signedIn.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 60_000 });

  sql(`UPDATE contests SET status = 'judging' WHERE id = '${final}'`);
  // 026: fun awards on, so the results and print-all views include them.
  cli('results', ['fun', final, 'on', '--reason', 'acceptance', '--yes']);
  cli('results', ['finalise', final, '--reason', 'acceptance', '--yes']);
  const results = (await (await signedIn.request.get(`/api/v1/contests/${final}/results`)).json()) as {
    awards: { places: { winners: { certificate: string | null }[] }[] }[];
  };
  const certificate = results.awards.flatMap((a) => a.places.flatMap((p) => p.winners)).find((w) => w.certificate)!.certificate!;
  await signedIn.goto('/account');
  const link = signedIn.getByRole('link', { name: 'Certificate of participation' }).first();
  await expect(link).toBeVisible();
  const participation = /\/certificates\/([0-9A-Z]{12})/.exec((await link.getAttribute('href'))!)![1]!;
  return { s: { contest, final, board: 'overall', callsign, certificate, participation, bingo, secrets, archive: 'wac-2015' }, signedIn };
}
