/**
 * 011 T036 (SC-007): Callsign Bingo in the browser, desktop and phone. An open Bingo contest, two
 * entrants' logs, the card and its lines on the entrant page, axe in both themes, the keyboard to the
 * card region, and the card checker before and after the seed is revealed (test clock).
 */
import AxeBuilder from '@axe-core/playwright';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

const NOW = Date.UTC(2027, 11, 2, 12) / 1000; // before uploads close (5 Dec 2027)
const AFTER = Date.UTC(2027, 11, 6, 12) / 1000;
// Starts after WAE 2027 (and sorts after it), so the other specs' "first contest" stays WAE.
const ID = 'bingo-e2e-2027';
const dir = mkdtempSync(join(tmpdir(), 'wa-bingo-'));
const INITIALS = [...'123456789ABCDEFGHIJKLMNOPRSTUVWXYZ'];

test.beforeAll(() => {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  const preset = JSON.parse(readFileSync('contests/presets/bingo-2028.json', 'utf8')) as Record<string, unknown>;
  const doc = {
    ...preset,
    id: ID,
    title: 'Callsign Bingo 2027',
    period: { start: '2027-02-01T00:00:00Z', end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' },
  };
  const file = join(dir, `${ID}.json`);
  writeFileSync(file, JSON.stringify(doc));
  try {
    cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'e2e']);
  } catch {
    /* already registered by an earlier run on this state */
  }
  setRegistrationMode('lists');
});

const adif = (call: string, initials: string[]) =>
  '<EOH>\n' +
  initials
    .map((x, i) => {
      const worked = `${x}A1ABC`;
      const day = String(1 + (i % 28)).padStart(2, '0');
      return `<STATION_CALLSIGN:${call.length}>${call} <CALL:${worked.length}>${worked} <QSO_DATE:8>202706${day} <TIME_ON:4>${String(1000 + i).padStart(4, '0')} <BAND:3>20m <MODE:2>CW <EOR>`;
    })
    .join('\n');

async function entrantWithLog(page: Page, initials: string[]): Promise<string> {
  const call = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', 'SWINDON', 0, 1, 'e2e')`);
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  const file = join(dir, `${call}.adi`);
  writeFileSync(file, adif(call, initials));
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(file);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
  return call;
}

async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${label}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join('; ')})`)).toEqual([]);
}

test('the card on the entrant page, axe in both themes, the keyboard, and the checker before and after the reveal', async ({ page, browser }) => {
  test.setTimeout(120_000);
  // Every prefix initial: whatever the card, it is a full house.
  const full = await entrantWithLog(page, INITIALS);
  const other = await (await browser.newContext()).newPage();
  await entrantWithLog(other, ['D', 'F', 'I']);

  const visitor = await (await browser.newContext()).newPage();
  await useClock(visitor, NOW);
  await visitor.goto(`/contests/${ID}/entrants/${full}`);
  const card = visitor.getByRole('table', { name: `${full}'s Bingo card` });
  await expect(card).toBeVisible();
  await expect(card.getByRole('columnheader', { name: 'Column 5' })).toBeVisible();
  await expect(card.getByRole('rowheader', { name: 'Row 5' })).toBeVisible();
  await expect(card.getByRole('cell', { name: 'Free' })).toBeVisible();
  await expect(card.getByRole('cell', { name: /^✓ \w, 20m$/ })).toHaveCount(24);
  await expect(visitor.getByText(/^Lines: Row 1, Row 2, Row 3, Row 4, Row 5, Column 1/)).toBeVisible();
  await expect(visitor.getByText('Full house!')).toBeVisible();
  // Never a worked callsign on the public card.
  await expect(visitor.getByText(/A1ABC/)).toHaveCount(0);

  // The keyboard reaches the card's scrollable region.
  let reached = false;
  for (let i = 0; i < 60 && !reached; i++) {
    await visitor.keyboard.press('Tab');
    reached = (await visitor.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '')).endsWith('Bingo card, scrollable');
  }
  expect(reached, 'Tab reaches the card region').toBe(true);

  for (const scheme of ['light', 'dark'] as const) {
    await visitor.emulateMedia({ colorScheme: scheme });
    await visitor.goto(`/contests/${ID}/entrants/${full}`);
    await expect(card).toBeVisible();
    await axe(visitor, `${scheme} entrant card`);
    await visitor.goto(`/contests/${ID}/cards`);
    await expect(visitor.getByText(/The seed is revealed when uploads close on 5 Dec 2027/)).toBeVisible();
    await axe(visitor, `${scheme} card checker (before)`);
  }

  // After uploads close: the seed is public, and it matches the fingerprint published at the start.
  const later = await (await browser.newContext()).newPage();
  await useClock(later, AFTER);
  await later.goto(`/contests/${ID}/cards`);
  await later.getByRole('button', { name: 'Check the fingerprint' }).click();
  await expect(later.getByRole('status')).toHaveText(/^✓ The seed matches the fingerprint published on /);
  await later.getByLabel('Callsign').fill(full);
  await later.getByRole('button', { name: 'Show the card' }).click();
  await expect(later.getByRole('table', { name: `${full}'s card` })).toBeVisible();
  await axe(later, 'card checker (after)');
});
