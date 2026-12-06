/**
 * 019: the checks behind AC8's manual checklist (docs/ACCEPTANCE.md), run on every view by
 * tests/acceptance/a11y-checklist.spec.ts. Each returns what it examined and its failures, so a
 * check that finds nothing to examine can't pass by accident (spec FR-015). See
 * specs/019-a11y-checklist-automation/contracts/checks.md for the step or WCAG criterion each covers.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

export interface CheckResult {
  examined: number;
  failures: string[];
}

const join = (results: CheckResult[]): CheckResult => ({
  examined: results.reduce((n, r) => n + r.examined, 0),
  failures: results.flatMap((r) => r.failures),
});

/** axe rules by id (research R2): examined = nodes axe judged; failures = any violation. */
export async function axeRules(page: Page, label: string, rules: string[]): Promise<CheckResult> {
  const r = await new AxeBuilder({ page }).withRules(rules).analyze();
  return {
    examined: [...r.passes, ...r.violations].reduce((n, v) => n + v.nodes.length, 0),
    failures: r.violations.map(
      (v) =>
        `${label}: ${v.id} (${v.nodes
          .slice(0, 4)
          .map((n) => n.target.join(' '))
          .join('; ')})`,
    ),
  };
}

// ---------------------------------------------------------------------------------------------
// Step 1: the skip link (FR-001). Call right after page.goto.
// ---------------------------------------------------------------------------------------------
export async function skipLink(page: Page, label: string): Promise<CheckResult> {
  await page.keyboard.press('Tab');
  const first = await page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    const r = a?.getBoundingClientRect();
    return {
      skip: !!a && a.tagName === 'A' && /skip to (main )?content/i.test(a.textContent ?? ''),
      visible: !!r && r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight,
      what: a ? a.outerHTML.slice(0, 80) : 'nothing',
    };
  });
  const failures: string[] = [];
  if (!first.skip) failures.push(`${label}: the first Tab focuses ${first.what}, not the skip link`);
  else if (!first.visible) failures.push(`${label}: the skip link isn't visible when focused`);
  if (first.skip) {
    await page.keyboard.press('Enter');
    // The skip link targets <main tabindex="-1">, whose first heading is the h1; either counts.
    const landed = await page.evaluate(() => !!document.activeElement?.matches('main, main h1') && !!document.querySelector('main h1'));
    if (!landed) failures.push(`${label}: Enter on the skip link doesn't move focus to the main content and its heading`);
  }
  return { examined: 1, failures };
}

// ---------------------------------------------------------------------------------------------
// Step 2: the Tab walk (FR-002, FR-003). Call right after page.goto.
// ---------------------------------------------------------------------------------------------
interface Stop {
  index: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
  changed: boolean;
  contrast: number | null;
  obscuredBy: string | null;
  what: string;
}

/** Marks the expected tab stops and records their unfocused look. Returns how many there are. */
async function prepareWalk(page: Page): Promise<number> {
  return page.evaluate(() => {
    const sel = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';
    const seenRadio = new Set<string>();
    const stops = [...document.querySelectorAll<HTMLElement>(sel)].filter((el) => {
      if (el.tabIndex < 0 || (el as HTMLInputElement).disabled || el.closest('[inert], [hidden]')) return false;
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden' || s.display === 'none') return false;
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return false;
      if (el instanceof HTMLInputElement && el.type === 'radio' && el.name) {
        // A radio group is one tab stop.
        const key = `${el.form?.id ?? ''}|${el.name}`;
        if (seenRadio.has(key)) return false;
        seenRadio.add(key);
      }
      return true;
    });
    const look = (el: Element) => {
      const s = getComputedStyle(el);
      return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderColor, s.backgroundColor, s.textDecorationLine].join('|');
    };
    stops.forEach((el, i) => {
      el.setAttribute('data-a11y-stop', String(i));
      el.setAttribute('data-a11y-look', look(el));
      if (el.parentElement) el.setAttribute('data-a11y-parent-look', look(el.parentElement));
    });
    return stops.length;
  });
}

/** What the focused element looks like now: changed from unfocused, the indicator's contrast, cover. */
async function focusedStop(page: Page): Promise<Stop | null> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body || !el.hasAttribute('data-a11y-stop')) return null;
    const look = (e: Element) => {
      const s = getComputedStyle(e);
      return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderColor, s.backgroundColor, s.textDecorationLine].join('|');
    };
    const changed =
      look(el) !== el.getAttribute('data-a11y-look') || (!!el.parentElement && look(el.parentElement) !== el.getAttribute('data-a11y-parent-look'));
    // Indicator contrast (WCAG 2.4.11/1.4.11): a solid outline against what's behind it.
    const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
    const lum = (c: number[]) => {
      const v = c.slice(0, 3).map((x) => {
        const y = x / 255;
        return y <= 0.03928 ? y / 12.92 : ((y + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!;
    };
    const behind = (e: Element | null): number[] => {
      for (let x = e; x; x = x.parentElement) {
        const c = rgb(getComputedStyle(x).backgroundColor);
        if (c.length >= 3 && (c[3] ?? 1) > 0) return c;
      }
      return [255, 255, 255];
    };
    const s = getComputedStyle(el);
    let contrast: number | null = null;
    if (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 1) {
      const o = rgb(s.outlineColor);
      if ((o[3] ?? 1) === 1) {
        const [a, b] = [lum(o), lum(behind(el.parentElement))].sort((x, y) => y - x) as [number, number];
        contrast = (a + 0.05) / (b + 0.05);
      }
    }
    // Focus not obscured (2.4.11): no fixed or sticky element covers the whole focused box.
    const r = el.getBoundingClientRect();
    let obscuredBy: string | null = null;
    for (const c of document.querySelectorAll<HTMLElement>('body *')) {
      const cs = getComputedStyle(c);
      if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
      if (c.contains(el) || el.contains(c) || cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
      const k = c.getBoundingClientRect();
      if (k.left <= r.left && k.right >= r.right && k.top <= r.top && k.bottom >= r.bottom) {
        obscuredBy = c.outerHTML.slice(0, 60);
        break;
      }
    }
    // Where the element starts: a link that wraps onto a second line starts on its first line.
    const first = el.getClientRects()[0] ?? r;
    // 024: only the part a reader can see. An editor's text runs on inside its scrolling box, out
    // of sight, and must not count as sitting beside the controls below the box.
    let top = first.top;
    let bottom = first.bottom;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const o = getComputedStyle(a).overflowY;
      if (o === 'auto' || o === 'scroll' || o === 'hidden') {
        const box = a.getBoundingClientRect();
        top = Math.max(top, box.top);
        bottom = Math.min(bottom, box.bottom);
        break;
      }
    }
    if (bottom < top) bottom = top;
    return {
      index: Number(el.getAttribute('data-a11y-stop')),
      top: top + scrollY,
      bottom: bottom + scrollY,
      left: first.left + scrollX,
      right: first.right + scrollX,
      changed,
      contrast,
      obscuredBy,
      what: el.outerHTML.replace(/ data-a11y-[a-z-]+="[^"]*"/g, '').slice(0, 80),
    };
  });
}

/** The focused element's description mentions how to leave with Escape (WCAG 2.1.2). */
async function saysEscape(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const el = document.activeElement;
    const ids = (el?.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    return /escape|esc\b/i.test(ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ') + (el?.getAttribute('aria-description') ?? ''));
  });
}

export async function tabWalk(page: Page, label: string): Promise<CheckResult> {
  // Wait for content loaded after the heading (account data, an entry's buttons) to arrive.
  await page.waitForLoadState('networkidle');
  const n = await prepareWalk(page);
  const failures: string[] = [];
  const seen = new Set<number>();
  let prev: Stop | null = null;
  let repeats = 0;
  for (let budget = 3 * n + 20; budget > 0; budget--) {
    await page.keyboard.press('Tab');
    let stop = await focusedStop(page);
    if (!stop) {
      const where = await page.evaluate(() =>
        document.activeElement === document.body || !document.activeElement ? 'body' : document.activeElement.outerHTML.slice(0, 80),
      );
      if (where === 'body') {
        if (seen.size) break; // past the last stop: focus has gone round to the browser
        continue;
      }
      failures.push(`${label}: Tab reached an element that isn't a visible tab stop: ${where}`);
      continue;
    }
    if (prev && stop.index === prev.index) {
      // Tab moving within one control (a time field's hour and minute) is normal; stuck isn't.
      if (++repeats <= 4) continue;
      const documented = await saysEscape(page);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Tab');
      stop = await focusedStop(page);
      if (!stop || stop.index === prev.index) {
        failures.push(`${label}: focus is trapped in ${prev.what}`);
        break;
      }
      if (!documented) failures.push(`${label}: ${prev.what} keeps Tab and leaves only with Escape, without saying so`);
    }
    repeats = 0;
    if (seen.has(stop.index)) break; // back at a stop already seen: the walk has gone round
    seen.add(stop.index);
    if (!stop.changed) failures.push(`${label}: no visible focus indicator on ${stop.what}`);
    if (stop.contrast !== null && stop.contrast < 3) failures.push(`${label}: focus outline contrast ${stop.contrast.toFixed(2)}:1 < 3:1 on ${stop.what}`);
    if (stop.obscuredBy) failures.push(`${label}: focused ${stop.what} is hidden under ${stop.obscuredBy}`);
    // Reading order: never entirely above the previous stop; within a shared row, left to right.
    if (prev) {
      // Moving up is reading order only when it starts the next column of a grid (card by card).
      const nextColumn = stop.left >= prev.right - 8;
      const above = stop.bottom < prev.top - 8 && !nextColumn;
      const sameRow = stop.top < prev.bottom && stop.bottom > prev.top;
      if (above || (sameRow && stop.left < prev.left - 8)) failures.push(`${label}: Tab order goes back from ${prev.what} to ${stop.what}`);
    }
    prev = stop;
  }
  if (seen.size < n) {
    const missed = await page.evaluate(
      (s) =>
        [...document.querySelectorAll('[data-a11y-stop]')]
          .filter((e) => !s.includes(Number(e.getAttribute('data-a11y-stop'))))
          .map((e) => e.outerHTML.replace(/ data-a11y-[a-z-]+="[^"]*"/g, '').slice(0, 60)),
      [...seen],
    );
    failures.push(`${label}: Tab never reached ${n - seen.size} stop(s), so focus is stuck or they're unreachable: ${missed.slice(0, 3).join('; ')}`);
  }
  return { examined: n, failures };
}

// ---------------------------------------------------------------------------------------------
// Step 3: headings and landmarks (FR-004); step 4: names (FR-005).
// ---------------------------------------------------------------------------------------------
export async function structure(page: Page, label: string): Promise<CheckResult> {
  const a = await axeRules(page, label, [
    'page-has-heading-one',
    'heading-order',
    'landmark-one-main',
    'landmark-no-duplicate-banner',
    'landmark-no-duplicate-contentinfo',
    'landmark-no-duplicate-main',
    'region',
  ]);
  const c = await page.evaluate(() => {
    const shown = (e: Element) => getComputedStyle(e).display !== 'none' && !e.closest('[hidden]');
    const sectioning = 'article, aside, main, nav, section';
    const top = (sel: string, role: string) =>
      [...document.querySelectorAll(sel)].filter((e) => shown(e) && !e.parentElement?.closest(sectioning)).length +
      document.querySelectorAll(`[role="${role}"]`).length;
    return {
      h1: [...document.querySelectorAll('h1')].filter(shown).length,
      banner: top('header', 'banner'),
      nav: document.querySelectorAll('nav, [role="navigation"]').length,
      main: document.querySelectorAll('main, [role="main"]').length,
      footer: top('footer', 'contentinfo'),
    };
  });
  const f: string[] = [];
  if (c.h1 !== 1) f.push(`${label}: ${c.h1} h1 headings (one expected)`);
  if (c.banner !== 1) f.push(`${label}: ${c.banner} banner landmarks (one expected)`);
  if (c.nav < 1) f.push(`${label}: no navigation landmark`);
  if (c.main !== 1) f.push(`${label}: ${c.main} main landmarks (one expected)`);
  if (c.footer !== 1) f.push(`${label}: ${c.footer} contentinfo landmarks (one expected)`);
  return join([a, { examined: 5, failures: f }]);
}

export async function names(page: Page, label: string): Promise<CheckResult> {
  return axeRules(page, label, [
    'label',
    'button-name',
    'select-name',
    'link-name',
    'input-button-name',
    'aria-input-field-name',
    'aria-dialog-name',
    'aria-toggle-field-name',
  ]);
}

/** How many named-able controls a view has (a form view must have some, data-model validation). */
export async function controlCount(page: Page): Promise<number> {
  return page.locator('main input, main select, main textarea').count();
}

// ---------------------------------------------------------------------------------------------
// Step 4: errors announced (FR-006); the dialog keeps focus (FR-007).
// ---------------------------------------------------------------------------------------------
/** After a submit with a mistake: is the error announced (research R4)? */
export async function errorAnnounced(page: Page, label: string): Promise<CheckResult> {
  const found = await page
    .waitForFunction(
      () => {
        const live = [...document.querySelectorAll('[role="alert"], [role="status"], [aria-live]')].some(
          (e) => (e.textContent ?? '').trim().length > 0 && getComputedStyle(e).display !== 'none' && e.getAttribute('aria-live') !== 'off',
        );
        const described = [...document.querySelectorAll('[aria-invalid="true"]')].some((f) =>
          (f.getAttribute('aria-describedby') ?? '').split(/\s+/).some((id) => (document.getElementById(id)?.textContent ?? '').trim().length > 0),
        );
        const native = document.querySelector('form:not([novalidate]) :invalid') !== null;
        return live || described || native ? true : null;
      },
      undefined,
      { timeout: 15_000 },
    )
    .then(
      () => true,
      () => false,
    );
  return { examined: 1, failures: found ? [] : [`${label}: the error isn't announced (no live region, no aria-invalid field described by it)`] };
}

/** Focus stays in the open dialog for 2 × M Tabs each way, and returns to main when it closes. */
export async function dialogTrap(page: Page, label: string, close: () => Promise<void>): Promise<CheckResult> {
  const dialog = page.locator('dialog[open], [role="dialog"], [role="alertdialog"]').first();
  const m = Math.max(2, await dialog.locator('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])').count());
  const failures: string[] = [];
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let i = 0; i < 2 * m; i++) {
      await page.keyboard.press(key);
      const inside = await page.evaluate(() => {
        const a = document.activeElement;
        // The browser's own UI (body) is outside the page; a modal dialog makes the rest inert.
        return !a || a === document.body || !!a.closest('dialog[open], [role="dialog"], [role="alertdialog"]');
      });
      if (!inside) {
        failures.push(`${label}: ${key} moved focus out of the open dialog`);
        break;
      }
    }
  }
  await close();
  // The page may change route on closing; the router moves focus on the next frame.
  await page
    .waitForFunction(() => !!document.activeElement && document.activeElement !== document.body && !!document.activeElement.closest('main'), undefined, {
      timeout: 3000,
    })
    .catch(() => undefined);
  const back = await page.evaluate(() => {
    const a = document.activeElement;
    return {
      ok: !!a && a !== document.body && !!a.closest('main'),
      what: a && a !== document.body ? a.outerHTML.slice(0, 80) : 'the page itself (body)',
      url: location.pathname,
    };
  });
  if (!back.ok) failures.push(`${label}: closing the dialog doesn't return focus to the main content (focus is on ${back.what}, at ${back.url})`);
  return { examined: m, failures };
}

// ---------------------------------------------------------------------------------------------
// Step 5: tables (FR-008); step 7: the certificate's name (FR-010).
// ---------------------------------------------------------------------------------------------
export async function tables(page: Page, label: string): Promise<CheckResult> {
  const a = await axeRules(page, label, ['td-has-header', 'th-has-data-cells', 'td-headers-attr', 'scope-attr-valid']);
  const t = await page.evaluate(() =>
    [...document.querySelectorAll('table')]
      .filter((e) => e.getAttribute('role') !== 'presentation' && e.getAttribute('role') !== 'none' && getComputedStyle(e).display !== 'none')
      .map((e) => {
        const ids = (e.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
        const named =
          (e.querySelector('caption')?.textContent ?? '').trim() ||
          (e.getAttribute('aria-label') ?? '').trim() ||
          ids
            .map((id) => document.getElementById(id)?.textContent ?? '')
            .join('')
            .trim();
        const headers = e.querySelectorAll('th').length;
        return { named: !!named, headers, what: e.outerHTML.slice(0, 60) };
      }),
  );
  const f = t.flatMap((x) => [
    ...(x.named ? [] : [`${label}: a table without a caption or name: ${x.what}`]),
    ...(x.headers ? [] : [`${label}: a table without header cells: ${x.what}`]),
  ]);
  return join([a, { examined: t.length, failures: f }]);
}

export async function tableCount(page: Page): Promise<number> {
  return page.locator('table:not([role="presentation"]):not([role="none"])').count();
}

export async function certificateName(page: Page, label: string): Promise<CheckResult> {
  const names = await page.locator('article.certificate, [role="document"], figure.certificate').evaluateAll((els) =>
    els.map((e) => {
      const ids = (e.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
      return ((e.getAttribute('aria-label') ?? '') || ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ')).trim();
    }),
  );
  const failures = !names.length
    ? [`${label}: no certificate region`]
    : names.filter((n) => !/certificate/i.test(n)).map(() => `${label}: the certificate has no name saying what it is`);
  return { examined: names.length, failures };
}

// ---------------------------------------------------------------------------------------------
// Step 6: live regions (FR-009). `act` starts the work; `done` is the final message.
// ---------------------------------------------------------------------------------------------
/** The upload page's status messages (apps/web/src/pages/Upload.tsx). */
export const UPLOAD_MESSAGES = /^(Reading |Preview ready|Sending|Working out|Updating your score|Upload complete)/;

export async function liveRegions(page: Page, label: string, act: () => Promise<void>, done: RegExp, messages = UPLOAD_MESSAGES): Promise<CheckResult> {
  await page.evaluate(() => {
    const w = window as unknown as { __a11yLive: { text: string; live: boolean; existed: boolean }[] };
    w.__a11yLive = [];
    const isLive = (n: Node | null): Element | null => {
      for (let e = n instanceof Element ? n : (n?.parentElement ?? null); e; e = e.parentElement)
        if (e.matches('[aria-live="polite"], [role="status"], [role="log"], [aria-live="assertive"], [role="alert"]')) return e;
      return null;
    };
    const regions = new Set(document.querySelectorAll('[aria-live], [role="status"], [role="log"], [role="alert"]'));
    new MutationObserver((ms) => {
      for (const m of ms) {
        const target = m.target;
        const text = (target.textContent ?? '').trim();
        if (!text) continue;
        const r = isLive(target);
        w.__a11yLive.push({ text: text.slice(0, 120), live: !!r, existed: !!r && regions.has(r) });
      }
    }).observe(document.querySelector('main')!, { subtree: true, childList: true, characterData: true });
  });
  const before = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80) ?? 'body');
  await act();
  await page.waitForFunction((src) => new RegExp(src).test(document.querySelector('main')?.textContent ?? ''), done.source, { timeout: 120_000 });
  const log = await page.evaluate(() => (window as unknown as { __a11yLive: { text: string; live: boolean; existed: boolean }[] }).__a11yLive);
  const after = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80) ?? 'body');
  const progress = log.filter((l) => messages.test(l.text));
  const failures = progress.filter((l) => !l.live || !l.existed).map((l) => `${label}: "${l.text}" isn't in a live region that was there before it changed`);
  if (!progress.some((l) => done.test(l.text))) failures.push(`${label}: "${done.source}" was never announced`);
  if (after !== before) failures.push(`${label}: focus moved during the upload (from ${before} to ${after})`);
  return { examined: progress.length, failures };
}

// ---------------------------------------------------------------------------------------------
// WCAG 1.4.10 reflow, 1.4.12 text spacing, 1.4.4 resize (FR-011–FR-013).
// ---------------------------------------------------------------------------------------------
/** The page doesn't scroll sideways; only tables in their own scroll area are wider (call at 320 px). */
export async function reflow(page: Page, label: string): Promise<CheckResult> {
  const r = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const scrolls = (e: Element | null) => {
      for (let x = e; x && x !== document.body; x = x.parentElement)
        if (/auto|scroll/.test(getComputedStyle(x).overflowX) && x.clientWidth < x.scrollWidth + 1) return true;
      return false;
    };
    const wide = [...document.querySelectorAll<HTMLElement>('body *')].filter((e) => {
      const b = e.getBoundingClientRect();
      if (!(b.width > 0 && b.height > 0) || getComputedStyle(e).position === 'fixed') return false;
      if (e.closest('.visually-hidden, .skip-link')) return false;
      return b.right > w + 1 || b.left < -1;
    });
    const bad = wide.filter((e) => !(e.closest('table') && scrolls(e.closest('table')!.parentElement)));
    return {
      width: w,
      scroll: document.documentElement.scrollWidth,
      checked: document.querySelectorAll('body *').length,
      bad: bad.slice(0, 3).map((e) => e.outerHTML.slice(0, 70)),
    };
  });
  const f: string[] = [];
  if (r.scroll > r.width + 1) f.push(`${label}: the page scrolls sideways at ${r.width} px (content ${r.scroll} px wide)`);
  for (const b of r.bad) f.push(`${label}: wider than ${r.width} px outside a scrolling table: ${b}`);
  return { examined: r.checked, failures: f };
}

/** No text clipped in an overflow-hidden box (text spacing and resize). */
export async function noClippedText(page: Page, label: string): Promise<CheckResult> {
  const r = await page.evaluate(() => {
    const texts = [...document.querySelectorAll<HTMLElement>('body *')].filter((e) =>
      [...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim()),
    );
    const boxes = [...document.querySelectorAll<HTMLElement>('body *')].filter((e) => {
      if (/^(INPUT|SELECT|TEXTAREA|OPTION|svg|path|IMG)$/i.test(e.tagName)) return false;
      const s = getComputedStyle(e);
      if (!/hidden|clip/.test(s.overflowX + s.overflowY)) return false;
      if (e.clientWidth <= 1 || e.clientHeight <= 1) return false; // visually hidden text
      return [...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim()) || e.querySelector('p, span, a, li, td, th, strong, em') !== null;
    });
    const clipped = boxes.filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1);
    return { n: texts.length, clipped: clipped.slice(0, 3).map((e) => e.outerHTML.slice(0, 70)) };
  });
  return { examined: r.n, failures: r.clipped.map((c) => `${label}: text is clipped: ${c}`) };
}

/** WCAG 1.4.12's values, with !important (needs a context with bypassCSP). */
export const TEXT_SPACING = `* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
p { margin-bottom: 2em !important; }`;

/** Visible controls, by role and name, to compare 100% with 200% (resize: nothing lost). */
export async function visibleControls(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // 021: a control behind a closed disclosure (a visible button with aria-expanded="false" whose
    // aria-controls names its container, like a narrow-width menu) is still available: reflowing
    // into a menu doesn't lose it (WCAG 1.4.4, 1.4.10).
    const collapsed = [...document.querySelectorAll<HTMLElement>('button[aria-expanded="false"][aria-controls]')]
      .filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden';
      })
      .map((b) => document.getElementById(b.getAttribute('aria-controls')!))
      .filter((x): x is HTMLElement => x !== null);
    return [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea')]
      .filter((e) => {
        if (e.closest('.skip-link')) return false;
        if (collapsed.some((c) => c.contains(e))) return true;
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
      })
      .map((e) => `${e.tagName.toLowerCase()}:${(e.getAttribute('aria-label') ?? e.textContent ?? (e as HTMLInputElement).name ?? '').trim().slice(0, 40)}`)
      .sort();
  });
}
