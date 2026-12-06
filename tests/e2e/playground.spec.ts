/**
 * 010 T029: the rules playground in a real browser, desktop and phone. A preset, a mistake and
 * its fix, sample logs scored, an explanation, a comparison, a share link, a download that 008's
 * `contest check` accepts; keyboard use; axe in both themes; and no request carrying log data
 * (SC-005) or changing the site (FR-018).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Request } from '@playwright/test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { editorSelection, editorText, setEditorText } from './editor.js';
import { cli } from './helpers.js';

test.beforeAll(() => {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported by another spec */
  }
});

const editor = (page: Page) => page.getByLabel('Rules document (JSON)');
const status = (page: Page) => page.locator('#playground-status');

async function openPreset(page: Page) {
  await page.goto('/playground');
  await expect(page.getByRole('heading', { level: 1, name: 'Rules playground' })).toBeVisible();
  await page.getByLabel('Start from').selectOption({ label: 'Worked All Europe 2027' });
  await expect(status(page)).toContainText('Valid');
}

async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${label}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join('; ')})`)).toEqual([]);
}

test('from a preset to scored sample logs, an explanation and a comparison; nothing sent but GETs', async ({ page }) => {
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));
  await openPreset(page);
  await expect(page.getByRole('heading', { name: /Who can enter/i })).toBeVisible();

  // A mistake: an award on a leaderboard that doesn't exist; its issue jumps to the place; then fixed.
  const doc = JSON.parse(await editorText(editor(page))) as { awards: { leaderboard: string }[] };
  const good = JSON.stringify(doc, null, 2);
  doc.awards[0]!.leaderboard = 'nope';
  const started = Date.now();
  await setEditorText(editor(page), JSON.stringify(doc, null, 2));
  await expect(status(page)).toContainText('1 error');
  expect(Date.now() - started, 'validation within a second (SC-003)').toBeLessThan(1500);
  await page.getByRole('button', { name: /Error · Line \d+ · \/awards\/0\/leaderboard/ }).click();
  await expect(editor(page)).toBeFocused();
  expect(await editorSelection(editor(page))).toBe('"nope"');
  await expect(page.getByText('This is the last valid version; the document now has errors.')).toBeVisible();
  await setEditorText(editor(page), good);
  await expect(status(page)).toContainText('Valid');

  // Sample logs.
  await page.getByRole('button', { name: 'Add sample logs' }).click();
  const results = page.locator('section', { has: page.getByRole('heading', { name: 'Results' }) });
  await expect(results.getByRole('table', { name: /Overall: standings/ })).toContainText('G0TST');
  await results.getByText(/^G0TST: \d+ contacts/).click();
  const panel = results.locator('details', { hasText: /^G0TST:/ });
  await panel.getByLabel('Contact').selectOption({ index: 1 });
  await panel.getByRole('button', { name: 'Explain' }).click();
  await expect(panel.getByText(/Counted|Not counted/).first()).toBeVisible();

  // Compare with the loaded version after a change.
  const changed = JSON.parse(good) as Record<string, unknown>;
  changed.title = 'Worked All Europe 2027 (draft)';
  changed.countOncePer = ['entity'];
  await setEditorText(editor(page), JSON.stringify(changed, null, 2));
  await expect(
    page.getByRole('heading', { level: 1, name: 'Worked All Europe 2027 (draft)' }).or(page.getByText('Worked All Europe 2027 (draft)').first()),
  ).toBeVisible();
  await page.waitForTimeout(800);
  await page.getByLabel('Compare with…').selectOption('loaded');
  const compared = page.locator('section', { has: page.getByRole('heading', { name: 'Compared with the version first loaded' }) });
  await expect(compared.getByText('+ added: # Worked All Europe 2027 (draft)')).toBeVisible();

  // Nothing but GETs, and no log content or log callsign in any request (SC-005, FR-018).
  const sent = requests.map((r) => `${r.method()} ${r.url()} ${r.postData() ?? ''}`);
  expect(sent.filter((s) => !s.startsWith('GET '))).toEqual([]);
  // The site's own static files (the sample logs are chunks named after their callsigns) are
  // downloads, not data sent: every other request is checked.
  const outgoing = sent.filter((s) => !new URL(s.split(' ')[1]!).pathname.startsWith('/assets/'));
  expect(outgoing.length).toBeGreaterThan(0);
  for (const leak of ['G0TST', 'G4AND', 'DL9XX', 'DL1ABC', 'QSO_DATE', '<EOR>']) expect(outgoing.join('\n')).not.toContain(leak);
  expect(requests.every((r) => new URL(r.url()).origin === new URL(page.url()).origin)).toBe(true);
});

test('a share link opens the same draft; the download passes contest check unchanged', async ({ page, context }) => {
  await openPreset(page);
  await page.getByRole('button', { name: 'Copy share link' }).click();
  const link = await page.getByLabel(/Share link/).inputValue();
  expect(link).toMatch(/\/playground#d=[A-Za-z0-9_-]+$/);
  const other = await context.newPage();
  await other.evaluate(() => localStorage.clear()).catch(() => undefined);
  await other.goto(link);
  await expect(other.getByText('Started from a shared link.')).toBeVisible();
  expect(JSON.parse(await editorText(editor(other)))).toEqual(JSON.parse(await editorText(editor(page))));

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('wae-2027.json');
  const file = join(mkdtempSync(join(tmpdir(), 'wa-playground-dl-')), 'wae-2027.json');
  await download.saveAs(file);
  expect(readFileSync(file, 'utf8').endsWith('\n')).toBe(true);
  expect(cli('admin', ['contest', 'check', file])).toMatch(/valid/i);
});

test('keyboard: Tab indents in the editor, Escape then Tab moves on; an issue is reachable', async ({ page }) => {
  await openPreset(page);
  await editor(page).focus();
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('Tab');
  expect((await editorText(editor(page))).startsWith('  ')).toBe(true);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(editor(page)).not.toBeFocused();
  await setEditorText(editor(page), '{ "a": 1 ');
  await expect(status(page)).toContainText('Not JSON');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the playground passes axe in the ${scheme} scheme, with results showing`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openPreset(page);
    await page.getByRole('button', { name: 'Add sample logs' }).click();
    await expect(page.getByRole('heading', { name: 'Results' })).toBeVisible();
    await axe(page, `${scheme} playground`);
  });
}

test('024: the editor suggests settings from the schema and explains them', async ({ page }) => {
  await openPreset(page);
  await setEditorText(editor(page), '{\n  \n}');
  await editor(page).focus();
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await page.keyboard.type('"tag');
  const list = page.getByRole('listbox');
  await expect(list.getByRole('option', { name: /tagline/ })).toBeVisible();
  await page.keyboard.type('l');
  await expect(list.getByRole('option', { name: /tagline/, selected: true })).toBeVisible();
  // CodeMirror ignores Enter for 75 ms after the list changes (so fast typing doesn't accept by accident).
  await page.waitForTimeout(200);
  await page.keyboard.press('Enter');
  expect(await editorText(editor(page))).toContain('"tagline": ');
});
