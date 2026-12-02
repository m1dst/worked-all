/**
 * 004 T052 (US3, FR-033, FR-038, FR-040, SC-011): every page, in both colour schemes, at the
 * project's width (desktop and a 360 px phone): axe finds no serious or critical WCAG 2.2 AA
 * violations; nothing scrolls sideways at 320 px; controls are at least 24 × 24 px; pages carry the
 * CSP; and every request stays on this site.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { cli, ownAddress, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

test.beforeAll(() => {
  cli('refdata', ['contest', 'register', 'contests/presets/wae-2027.json', '--status', 'open', '--reason', 'e2e']);
});

async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${label}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join('; ')})`)).toEqual([]);
}

async function checkPage(page: Page, label: string) {
  await expect(page.locator('main h1')).toBeVisible();
  await axe(page, label);
  // Target size (WCAG 2.5.8): buttons, fields and navigation; links inside sentences are exempt.
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, input, select, nav a, .btn')]
      .filter((el) => el.offsetParent !== null)
      .map((el) => ({ el: el.outerHTML.slice(0, 80), r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width < 24 || r.height < 24)
      .map(({ el }) => el),
  );
  expect(small, `${label}: controls smaller than 24×24`).toEqual([]);
}

const ROUTES_SIGNED_OUT = ['/', '/register', '/signin', '/recover', '/no-such-page'];
const ROUTES_SIGNED_IN = ['/account', '/contests/wae-2027/enter'];

for (const scheme of ['light', 'dark'] as const) {
  test(`every page passes axe in the ${scheme} scheme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    for (const path of ROUTES_SIGNED_OUT) {
      await page.goto(path);
      await checkPage(page, `${scheme} ${path}`);
    }
    const call = uniqueCallsign();
    setRegistrationMode('lists');
    sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
    // The key dialog itself, open.
    await ownAddress(page);
    await page.goto('/register');
    await page.getByLabel('Your callsign').fill(call);
    await page.getByRole('button', { name: 'Register' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await axe(page, `${scheme} key dialog`);
    await page.getByRole('checkbox', { name: /I have saved my access key/ }).check();
    await page.getByRole('button', { name: 'Continue' }).click();
    for (const path of ROUTES_SIGNED_IN) {
      await page.goto(path);
      await checkPage(page, `${scheme} ${path}`);
    }
  });
}

// 005 T053: the upload journey (choose, preview, result), my contacts and the hand-entry form.
for (const scheme of ['light', 'dark'] as const) {
  test(`the 005 pages pass axe in the ${scheme} scheme`, async ({ page }) => {
    test.setTimeout(90_000);
    try {
      cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
    } catch {
      /* already imported */
    }
    await page.emulateMedia({ colorScheme: scheme });
    const call = uniqueCallsign('G');
    setRegistrationMode('lists');
    sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
    const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
    await useClock(page, NOW);
    await registerViaUi(page, call);
    await useClock(page, NOW);
    const file = join(mkdtempSync(join(tmpdir(), 'wa-a11y-')), 'log.adi');
    writeFileSync(file, toAdif(makeTestRecords({ count: 300, seed: 9, call })));

    await page.goto('/upload');
    await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
    await checkPage(page, `${scheme} /upload (choose)`);
    await page.getByLabel('Log file (ADIF)').setInputFiles(file);
    await expect(page.getByRole('heading', { name: 'What this log adds (preview)' })).toBeVisible({ timeout: 20_000 });
    await page.getByRole('radio', { name: /Replace my earlier contacts/ }).check();
    await expect(page.getByRole('group', { name: 'Contests to replace' })).toBeVisible();
    await checkPage(page, `${scheme} /upload (preview, replace)`);
    await page.getByRole('radio', { name: "Add to what I've uploaded" }).check();
    await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
    await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
    await checkPage(page, `${scheme} /upload (result)`);
    for (const path of ['/contests/wae-2027/my-contacts', '/contacts/new', '/account']) {
      await page.goto(path);
      await checkPage(page, `${scheme} ${path}`);
    }
  });
}

test('nothing scrolls sideways at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  setRegistrationMode('open');
  await registerViaUi(page, uniqueCallsign());
  for (const path of [...ROUTES_SIGNED_OUT, ...ROUTES_SIGNED_IN]) {
    await page.goto(path);
    await expect(page.locator('main h1')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} overflows by ${overflow}px`).toBeLessThanOrEqual(0);
  }
});

test('pages carry the CSP and security headers; every request stays on this site', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const foreign: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.origin !== origin && u.protocol !== 'data:') foreign.push(r.url());
  });
  const res = await page.goto('/');
  const csp = res!.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toContain("'unsafe-eval'");
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  expect(res!.headers()['x-content-type-options']).toBe('nosniff');
  setRegistrationMode('open');
  await registerViaUi(page, uniqueCallsign());
  for (const path of ['/register', '/signin', '/recover', '/account', '/contests/wae-2027/enter']) {
    await page.goto(path);
    await expect(page.locator('main h1')).toBeVisible();
  }
  expect(foreign).toEqual([]);
});

// 006 T036: the public pages (home, contest tabs, leaderboard, entrant pages, Hall of Fame, Help),
// in both schemes, signed out and as the entrant, and at 320 px.
const PUBLIC_ROUTES = (call: string) => [
  '/',
  '/contests/wae-2027',
  '/contests/wae-2027/rules',
  '/contests/wae-2027/leaderboards',
  '/contests/wae-2027/leaderboards/overall',
  '/contests/wae-2027/activity',
  '/contests/wae-2027/changelog',
  `/contests/wae-2027/entrants/${call}`,
  '/hall-of-fame',
  '/hall-of-fame/wac-2015',
  '/help',
];

async function entrantWithLog006(page: Page, seed: number): Promise<string> {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  try {
    cli('archive', ['import', 'apps/worker/test/fixtures/archive/wac-2015.json', '--reason', 'e2e']);
  } catch {
    /* already imported */
  }
  const call = uniqueCallsign('G');
  setRegistrationMode('lists');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
  const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  const file = join(mkdtempSync(join(tmpdir(), 'wa-a11y6-')), 'log.adi');
  writeFileSync(file, toAdif(makeTestRecords({ count: 300, seed, call })));
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(file);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
  return call;
}

for (const scheme of ['light', 'dark'] as const) {
  test(`the 006 public pages pass axe in the ${scheme} scheme`, async ({ page, browser }) => {
    test.setTimeout(120_000);
    const call = await entrantWithLog006(page, scheme === 'light' ? 31 : 32);
    await page.emulateMedia({ colorScheme: scheme });
    for (const path of PUBLIC_ROUTES(call)) {
      await page.goto(path);
      await checkPage(page, `${scheme} signed in ${path}`);
    }
    const visitor = await (await browser.newContext()).newPage();
    await visitor.emulateMedia({ colorScheme: scheme });
    for (const path of PUBLIC_ROUTES(call)) {
      await visitor.goto(path);
      await checkPage(visitor, `${scheme} signed out ${path}`);
    }
  });
}

test('the 006 public pages do not scroll sideways at 320 px', async ({ page }) => {
  test.setTimeout(90_000);
  const call = await entrantWithLog006(page, 33);
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of PUBLIC_ROUTES(call)) {
    await page.goto(path);
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.getByText('Loading…')).toHaveCount(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} overflows by ${overflow}px`).toBeLessThanOrEqual(0);
  }
});

// 007 T045: the Results tab, a certificate, verification and "Your certificates", in both schemes
// and at 320 px. Each test finalises its own copy of WAE 2027 with the organiser's command.
async function finalisedContest(page: Page, id: string, seed: number): Promise<{ id: string; ref: string }> {
  const rules = JSON.parse(readFileSync('contests/presets/wae-2027.json', 'utf8')) as Record<string, unknown>;
  const file = join(mkdtempSync(join(tmpdir(), 'wa-a11y7-')), `${id}.json`);
  writeFileSync(file, JSON.stringify({ ...rules, id, title: `Results ${id}` }));
  cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'e2e']);
  await entrantWithLog006(page, seed);
  sql(`UPDATE contests SET status = 'judging' WHERE id = '${id}'`);
  cli('results', ['finalise', id, '--reason', 'e2e', '--yes']);
  await page.goto(`/contests/${id}/results`);
  const link = page.getByRole('region', { name: 'Awards' }).getByRole('link').first();
  await expect(link).toBeVisible();
  const ref = /\/certificates\/([0-9A-Z]{12})$/.exec((await link.getAttribute('href'))!)![1]!;
  return { id, ref };
}

const RESULTS_ROUTES = (r: { id: string; ref: string }) => [`/contests/${r.id}/results`, `/certificates/${r.ref}`, '/verify', `/verify/${r.ref}`, '/account'];

for (const scheme of ['light', 'dark'] as const) {
  test(`the 007 results pages pass axe in the ${scheme} scheme`, async ({ page }, info) => {
    test.setTimeout(120_000);
    const r = await finalisedContest(page, `r7-${info.project.name}-${scheme}`, scheme === 'light' ? 41 : 42);
    await page.emulateMedia({ colorScheme: scheme });
    for (const path of RESULTS_ROUTES(r)) {
      await page.goto(path);
      await expect(page.getByText('Loading…')).toHaveCount(0);
      await checkPage(page, `${scheme} ${path}`);
    }
  });
}

test('the 007 results pages do not scroll sideways at 320 px', async ({ page }, info) => {
  test.setTimeout(120_000);
  const r = await finalisedContest(page, `r7-${info.project.name}-narrow`, 43);
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of RESULTS_ROUTES(r)) {
    await page.goto(path);
    await expect(page.locator('main h1')).toBeAttached();
    await expect(page.getByText('Loading…')).toHaveCount(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} overflows by ${overflow}px`).toBeLessThanOrEqual(0);
  }
});
