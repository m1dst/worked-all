/**
 * 039 T022 (US1, SC-001): an organiser's change shows on the public board within a minute, with no
 * cron run: the disallowance's request wakes the scoring runner, which re-scores the entrant. Each
 * browser project uses its own copy of WAE 2027, so the shared e2e database's other contests are
 * untouched.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { axe } from './a11y-helpers.js';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
const dir = mkdtempSync(join(tmpdir(), 'wa-runner-'));

function registerCopy(project: string): string {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  const id = `run-${project.split('-')[0]}`;
  const rules = JSON.parse(readFileSync('contests/presets/wae-2027.json', 'utf8')) as Record<string, unknown>;
  const file = join(dir, `${id}.json`);
  writeFileSync(file, JSON.stringify({ ...rules, id, title: `Runner Test 2027 (${project})` }));
  cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'e2e']);
  setRegistrationMode('lists');
  return id;
}

/** The first object in a JSON document, depth first, that passes `ok`. */
function find(json: unknown, ok: (o: Record<string, unknown>) => boolean): Record<string, unknown> | null {
  if (Array.isArray(json)) {
    for (const v of json) {
      const f = find(v, ok);
      if (f) return f;
    }
  } else if (json && typeof json === 'object') {
    const o = json as Record<string, unknown>;
    if (ok(o)) return o;
    for (const v of Object.values(o)) {
      const f = find(v, ok);
      if (f) return f;
    }
  }
  return null;
}

async function boardTotal(page: Page, contestId: string, call: string): Promise<number | null> {
  const r = await page.request.get(`/api/v1/contests/${contestId}/boards/overall`);
  expect(r.ok()).toBe(true);
  const row = find(await r.json(), (o) => o.callsign === call && typeof o.total === 'number');
  return row ? (row.total as number) : null;
}

test("an organiser's disallowance is applied within a minute, with no cron run", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(150_000);
  const contestId = registerCopy(info.project.name);

  // The entrant uploads a log.
  const call = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  const file = join(dir, `${call}.adi`);
  writeFileSync(file, toAdif(makeTestRecords({ count: 300, seed: 39, call })));
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(file);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });

  const counted = await page.request.get(`/api/v1/contests/${contestId}/me/contacts?filter=counted`);
  expect(counted.ok()).toBe(true);
  const contact = find(await counted.json(), (o) => typeof o.fingerprint === 'string');
  expect(contact, 'a counted contact').not.toBeNull();
  const fingerprint = contact!.fingerprint as string;

  sql(`UPDATE contests SET status = 'judging' WHERE id = '${contestId}'`);
  const before = await boardTotal(page, contestId, call);
  expect(before).toBeGreaterThan(0);

  // The organiser disallows one of its contacts, through the site's API.
  const org = await (await browser.newContext()).newPage();
  const orgCall = uniqueCallsign();
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${orgCall}', '', 0, 1, 'e2e')`);
  await useClock(org, NOW);
  await registerViaUi(org, orgCall);
  cli('admin', ['organisers', 'add', orgCall, '--reason', 'e2e runner']);
  const made = await org.request.post(`/api/v1/organiser/contests/${contestId}/adjustments`, {
    headers: { Origin: new URL(baseURL!).origin, 'X-WA-Test-Now': String(NOW) },
    data: { kind: 'disallow', callsign: call, fingerprint, publicReason: 'Not in the other station log', reason: 'e2e runner' },
  });
  expect(made.status(), await made.text()).toBeLessThan(300);

  // No cron trigger is sent: the request woke the runner. Within 60 s it has re-scored the entrant:
  // the contact no longer counts, and the board's total is the re-scored one. (Another contact may
  // take its place for the same points, so the total need not fall.)
  const asked = Date.now();
  const stillCounted = async () => {
    const r = await page.request.get(`/api/v1/contests/${contestId}/me/contacts?filter=counted`);
    return find(await r.json(), (o) => o.fingerprint === fingerprint) !== null;
  };
  await expect.poll(stillCounted, { timeout: 60_000, intervals: [1_000] }).toBe(false);
  expect(Date.now() - asked).toBeLessThan(60_000);
  expect(await boardTotal(page, contestId, call)).toBeLessThanOrEqual(before!);

  await page.goto(`/contests/${contestId}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await axe(page, 'contest board after a disallowance');
});
