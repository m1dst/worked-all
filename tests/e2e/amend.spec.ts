/**
 * 008 T029 (US4; FR-014): a rules amendment made with the admin command appears on the contest's
 * rules page and changelog. Each browser project amends its own copy of WAE 2027, which is put
 * back to a draft afterwards so the other specs never see it.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { cli, sql } from './helpers.js';

const dir = mkdtempSync(join(tmpdir(), 'wa-amend-'));

test('an amendment shows on the rules page and in the changelog', async ({ page }, info) => {
  test.setTimeout(120_000);
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  const id = `amend-${info.project.name.split('-')[0]}`;
  const rules = JSON.parse(readFileSync('contests/presets/wae-2027.json', 'utf8')) as Record<string, unknown> & { contacts: Record<string, unknown> };
  const original = join(dir, `${id}.json`);
  writeFileSync(original, JSON.stringify({ ...rules, id, title: `Amendment Test 2027 (${info.project.name})` }));
  cli('refdata', ['contest', 'register', original, '--status', 'open', '--reason', 'e2e']);

  try {
    const amended = join(dir, `${id}-amended.json`);
    writeFileSync(
      amended,
      JSON.stringify({ ...rules, id, title: `Amendment Test 2027 (${info.project.name})`, contacts: { ...rules.contacts, bands: ['20m', '2m'] } }),
    );
    const out = cli('admin', ['contest', 'amend', id, amended, '--reason', 'e2e: bands decided at the AGM', '--yes']);
    expect(out).toMatch(/Amended .* \(amendment \d+\)/);

    await page.goto(`/contests/${id}/rules`);
    await expect(page.getByRole('heading', { name: 'Changes' })).toBeVisible();
    await expect(page.getByText('Bands: all → 20m, 2m')).toBeVisible();

    await page.goto(`/contests/${id}/changelog`);
    await expect(page.getByText(/Rules amended: Bands: all → 20m, 2m/)).toBeVisible();
  } finally {
    // Other specs share this database: an extra open contest would change their pages and uploads.
    sql(`UPDATE contests SET status = 'draft' WHERE id = '${id}'`);
  }
});
