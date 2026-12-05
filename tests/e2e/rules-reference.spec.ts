/**
 * 022 T017: the rules documentation is served by the site at its public addresses, unchanged from
 * the generated files, and the reference page passes axe in both themes without scrolling sideways.
 */
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { checkPage } from './a11y-helpers.js';

const FILES: [string, RegExp][] = [
  ['/llms.txt', /text\/plain/],
  ['/schema/contest@1.schema.json', /json/],
  ['/schema/list@1.schema.json', /json/],
  ['/schema/registry@1.json', /json/],
  ['/schema/reference@1.json', /json/],
  ['/schema/rules-for-agents.md', /markdown|text\/plain/],
];

test('each public file answers with the generated content', async ({ request }) => {
  for (const [path, type] of FILES) {
    const r = await request.get(path);
    expect(r.status(), path).toBe(200);
    expect(r.headers()['content-type'] ?? '', path).toMatch(type);
    expect(await r.text(), path).toBe(readFileSync(`apps/web/public${path}`, 'utf8'));
  }
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the rules reference passes axe in the ${scheme} scheme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/rules-reference');
    await expect(page.getByRole('heading', { level: 2, name: 'Vocabulary' })).toBeVisible();
    await checkPage(page, `${scheme} /rules-reference`);
  });
}

test('the rules reference does not scroll sideways at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/rules-reference');
  await expect(page.getByRole('heading', { level: 2, name: 'Vocabulary' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
});
