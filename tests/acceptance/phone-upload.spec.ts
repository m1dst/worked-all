/**
 * 014 T013 (AC5: "An entrant can upload a 20,000-QSO ADIF on a mid-range phone and see a preview in
 * under 10 s"; FR-007, SC-004; research R4).
 *
 * The phone: 360 × 780 px, touch, and the processor slowed 4× through CDP, as 006's leaderboard
 * check does. The measure runs from choosing the file to the preview heading, three runs on fresh
 * pages each way, judged on the median.
 *
 * CDP's throttle slows the page, but may not reach the Web Worker that builds the preview: 1× gave
 * about 0.3 s, 4× about 1 s and 20× only about 1.8 s (2026-12-03). So the check asserts two things,
 * both under 10 s:
 * - the throttled median;
 * - a conservative bound: 4 × the unthrottled median, as if every part ran four times slower.
 *
 * Server CPU per batch is 005's bench (apps/worker/bench/scoring.bench-test.ts), cited by the register.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type BrowserContext } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from '../e2e/helpers.js';

const NOW = Date.UTC(2027, 5, 15, 12) / 1000;
const RUNS = 3;
const LIMIT_MS = 10_000;
const SLOWDOWN = 4;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

async function previewTimes(context: BrowserContext, file: string, rate: number): Promise<number[]> {
  const times: number[] = [];
  for (let run = 1; run <= RUNS; run++) {
    const page = await context.newPage();
    await useClock(page, NOW);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    await page.goto('/upload');
    const input = page.getByLabel('Log file (ADIF)');
    await expect(input).toBeEnabled({ timeout: 30_000 });
    const t0 = Date.now();
    await input.setInputFiles(file);
    await expect(page.getByRole('heading', { name: 'What this log adds (preview)' })).toBeVisible({ timeout: 60_000 });
    const ms = Date.now() - t0;
    // The preview really covers the whole file.
    await expect(page.getByText(/^20,000 contacts in the file;/)).toBeVisible();
    times.push(ms);
    console.log(`[acceptance] AC5 ${rate}× run ${run}: ${ms} ms`);
    await page.close();
  }
  return times;
}

test('a 20,000-contact log previews in under 10 s on a throttled phone', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-chromium', 'the phone profile only');
  test.setTimeout(600_000);
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  try {
    cli('refdata', ['contest', 'register', 'contests/presets/wae-2027.json', '--status', 'open', '--reason', 'acceptance']);
  } catch {
    /* already registered */
  }
  setRegistrationMode('lists');
  const call = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'acceptance')`);
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  const setup = await context.newPage();
  await useClock(setup, NOW);
  await registerViaUi(setup, call);
  const file = join(mkdtempSync(join(tmpdir(), 'wa-acc-phone-')), 'log-20000.adi');
  writeFileSync(file, toAdif(makeTestRecords({ count: 20_000, seed: 2027, call })));

  const plain = median(await previewTimes(context, file, 1));
  const throttled = median(await previewTimes(context, file, SLOWDOWN));
  const bound = SLOWDOWN * plain;
  console.log(`[acceptance] AC5 median: ${throttled} ms at ${SLOWDOWN}×; bound ${SLOWDOWN} × ${plain} = ${bound} ms (limit ${LIMIT_MS} ms)`);
  test.info().annotations.push({ type: 'acceptance', description: `AC5: ${throttled} ms at ${SLOWDOWN}× CPU; conservative bound ${bound} ms` });
  expect(throttled, 'throttled median').toBeLessThan(LIMIT_MS);
  expect(bound, `${SLOWDOWN} × the unthrottled median`).toBeLessThan(LIMIT_MS);
});
