/**
 * 014 T012 (AC8 "WCAG 2.2 AA across all views, mobile through desktop; contrast test passes for
 * both themes"; FR-010). Every view in views.ts, at this project's width (desktop, or a 360 px
 * phone), in the light and the dark theme, gets:
 * - axe's WCAG 2.2 AA rules, which include contrast;
 * - the 24 × 24 px target-size check.
 *
 * The data is synthetic; each project sets up its own contests.
 */
import { expect, test, type Page } from '@playwright/test';
import { checkPage, measureContrast } from '../e2e/a11y-helpers.js';
import { useClock } from '../e2e/helpers.js';
import { NOW, setUp } from './sweep-setup.js';
import { VIEWS, type Setup, type View } from './views.js';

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
  // The fallback measure, for what axe can't decide: #ccc is 1.6:1 on white, about 1.5:1 on the
  // page's tint (021); either way far below 4.5:1.
  const [m] = await measureContrast(page, ['main p']);
  expect(m?.ratio).toBeGreaterThan(1.3);
  expect(m?.ratio).toBeLessThan(1.7);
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
