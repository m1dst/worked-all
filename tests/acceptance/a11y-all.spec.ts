/**
 * 014 T012 (AC8 "WCAG 2.2 AA across all views, mobile through desktop; contrast test passes for
 * both themes"; FR-010). Every view in views.ts, at this project's width (desktop, or a 360 px
 * phone), in the light and the dark theme, gets:
 * - axe's WCAG 2.2 AA rules, which include contrast;
 * - the 24 × 24 px target-size check.
 *
 * The data is synthetic; each project sets up its own contests.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { checkPage, measureContrast } from '../e2e/a11y-helpers.js';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from '../e2e/helpers.js';
import { VIEWS, type Setup, type View } from './views.js';

const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
const dir = mkdtempSync(join(tmpdir(), 'wa-acc-a11y-'));

function registerCopy(preset: string, id: string, title: string, extra: Record<string, unknown> = {}): void {
  const rules = JSON.parse(readFileSync(`contests/presets/${preset}.json`, 'utf8')) as Record<string, unknown>;
  const file = join(dir, `${id}.json`);
  writeFileSync(file, JSON.stringify({ ...rules, id, title, ...extra }));
  cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'acceptance']);
}

/** Builds everything the views need, for this project. */
async function setUp(browser: Browser, project: string): Promise<{ s: Setup; signedIn: Page }> {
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
  const contest = `acc-open-${tag}`;
  const final = `acc-final-${tag}`;
  const bingo = `acc-bingo-${tag}`;
  registerCopy('wae-2027', contest, `Acceptance Open 2027 (${tag})`);
  registerCopy('wae-2027', final, `Acceptance Final 2027 (${tag})`);
  registerCopy('bingo-2028', bingo, `Acceptance Bingo 2027 (${tag})`, {
    period: { start: '2027-02-01T00:00:00Z', end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' },
  });
  setRegistrationMode('lists');

  const callsign = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${callsign}', '', 0, 1, 'acceptance')`);
  const signedIn = await (await browser.newContext()).newPage();
  await useClock(signedIn, NOW);
  await registerViaUi(signedIn, callsign);
  await useClock(signedIn, NOW);
  const log = join(dir, `${callsign}.adi`);
  writeFileSync(log, toAdif(makeTestRecords({ count: 300, seed: 14, call: callsign })));
  await signedIn.goto('/upload');
  await expect(signedIn.getByLabel('Log file (ADIF)')).toBeEnabled();
  await signedIn.getByLabel('Log file (ADIF)').setInputFiles(log);
  await signedIn.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(signedIn.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 60_000 });

  sql(`UPDATE contests SET status = 'judging' WHERE id = '${final}'`);
  cli('results', ['finalise', final, '--reason', 'acceptance', '--yes']);
  const results = (await (await signedIn.request.get(`/api/v1/contests/${final}/results`)).json()) as {
    awards: { places: { winners: { certificate: string | null }[] }[] }[];
  };
  const certificate = results.awards.flatMap((a) => a.places.flatMap((p) => p.winners)).find((w) => w.certificate)!.certificate!;
  await signedIn.goto('/account');
  const link = signedIn.getByRole('link', { name: 'Certificate of participation' }).first();
  await expect(link).toBeVisible();
  const participation = /\/certificates\/([0-9A-Z]{12})/.exec((await link.getAttribute('href'))!)![1]!;
  return { s: { contest, final, board: 'overall', callsign, certificate, participation, bingo, archive: 'wac-2015' }, signedIn };
}

async function visit(page: Page, v: View, s: Setup, scheme: string, project: string): Promise<void> {
  await page.goto(v.path(s));
  await checkPage(page, `${project} ${scheme} ${v.name} (${v.path(s)})`);
}

test.describe.configure({ mode: 'serial' });

test('the sweep catches a contrast failure (self-check)', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'once is enough');
  await page.goto('/help');
  // The CSP refuses style tags (style-src 'self'), so set the colour through the DOM.
  await page
    .locator('main p')
    .first()
    .evaluate((p) => p.style.setProperty('color', '#ccc', 'important'));
  await expect(checkPage(page, 'self-check')).rejects.toThrow(/color-contrast/);
  // The fallback measure, for what axe can't decide: #ccc on white is 1.6:1.
  const [m] = await measureContrast(page, ['main p']);
  expect(m?.ratio).toBeCloseTo(1.6, 1);
  expect(await measureContrast(page, ['main h1'])).toEqual([]);
});

test('every view passes WCAG 2.2 AA in both themes at this width', async ({ browser }, info) => {
  test.setTimeout(600_000);
  const { s, signedIn } = await setUp(browser, info.project.name);
  const visitor = await (await browser.newContext()).newPage();
  await useClock(visitor, NOW);
  const failures: string[] = [];
  for (const scheme of ['light', 'dark'] as const) {
    for (const page of [visitor, signedIn]) await page.emulateMedia({ colorScheme: scheme });
    for (const v of VIEWS) {
      const page = v.needs === 'signed-in' || v.needs === 'participation' ? signedIn : visitor;
      try {
        await visit(page, v, s, scheme, info.project.name);
      } catch (e) {
        failures.push((e instanceof Error ? e.message : String(e)).split('\n').slice(0, 8).join('\n'));
      }
    }
  }
  expect(failures, failures.join('\n\n')).toEqual([]);
});
