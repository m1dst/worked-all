/**
 * Accessibility checks shared by the e2e suite and the acceptance sweep (004 T052; 014 T012):
 * - axe finds no serious or critical WCAG 2.2 AA violation;
 * - every control is at least 24 × 24 px (WCAG 2.5.8).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  // 014: contrast axe couldn't decide counts too, so "contrast passes" never rests on an undecided check.
  // A decorative symbol axe can't measure (non-BMP, aria-hidden, its meaning given as text) is
  // outside WCAG 1.4.3. Anything else undecided is measured here instead (measureContrast).
  const reasons = (n: { any: { data?: unknown }[] }) => n.any.map((a) => (a.data as { messageKey?: string } | null)?.messageKey ?? '');
  const undecided = r.incomplete
    .filter((v) => v.id === 'color-contrast')
    .flatMap((v) => v.nodes)
    .filter((n) => !(reasons(n).every((k) => k === 'nonBmp') && n.html.includes('aria-hidden="true"')))
    .map((n) => n.target.join(' '));
  const measured = await measureContrast(page, undecided);
  expect([
    ...bad.map((v) => `${label}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join('; ')})`),
    ...measured.map((m) => `${label}: color-contrast ${m.ratio.toFixed(2)}:1 < ${m.needed}:1 (${m.target})`),
  ]).toEqual([]);
}

/**
 * Contrast for elements axe couldn't decide (for example partly covered in a scrolling table, or
 * one-letter headings): the text colour against the first solid background behind it. WCAG
 * 1.4.3: 4.5:1, or 3:1 for large text (≥ 24 px, or ≥ 18.66 px bold). Returns the failures.
 */
export async function measureContrast(page: Page, selectors: readonly string[]): Promise<{ target: string; ratio: number; needed: number }[]> {
  if (!selectors.length) return [];
  return page.evaluate((sels) => {
    const rgba = (s: string) => (s.match(/[\d.]+/g) ?? []).map(Number);
    const lum = ([r, g, b]: number[]) => {
      const c = [r!, g!, b!].map((v) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    };
    const background = (el: Element | null): number[] => {
      for (let e = el; e; e = e.parentElement) {
        const c = rgba(getComputedStyle(e).backgroundColor);
        if (c.length >= 3 && (c[3] ?? 1) > 0) return c;
      }
      return [255, 255, 255];
    };
    const out: { target: string; ratio: number; needed: number }[] = [];
    for (const target of sels) {
      const el = document.querySelector(target);
      if (!el) continue;
      const s = getComputedStyle(el);
      const fg = rgba(s.color);
      const bg = background(el);
      const a = fg[3] ?? 1;
      const mixed = [0, 1, 2].map((i) => fg[i]! * a + bg[i]! * (1 - a));
      const [l1, l2] = [lum(mixed), lum(bg)].sort((x, y) => y - x) as [number, number];
      const ratio = (l1 + 0.05) / (l2 + 0.05);
      const size = parseFloat(s.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
      const needed = large ? 3 : 4.5;
      if (ratio < needed) out.push({ target, ratio, needed });
    }
    return out;
  }, selectors);
}

export async function checkPage(page: Page, label: string) {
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
