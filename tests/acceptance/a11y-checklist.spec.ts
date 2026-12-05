/**
 * 019 (AC8; spec FR-001–FR-019): AC8's manual keyboard and screen-reader checklist, automated where
 * a machine can judge, on every view in views.ts, plus WCAG 2.2 AA's reflow, text spacing and
 * resize. contracts/checks.md lists each check, its step or criterion, its themes and widths.
 * Each check is proven first by a planted failure (the self-checks). Synthetic data throughout.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import {
  certificateName,
  controlCount,
  dialogTrap,
  errorAnnounced,
  liveRegions,
  names,
  noClippedText,
  reflow,
  skipLink,
  structure,
  tableCount,
  tables,
  TEXT_SPACING,
  tabWalk,
  visibleControls,
  type CheckResult,
} from '../e2e/a11y-checklist.js';
import { registerViaUi, sql, uniqueCallsign, useClock } from '../e2e/helpers.js';
import { FORMS } from './forms.js';
import { NOW, setUp } from './sweep-setup.js';
import { VIEWS, type Setup, type View } from './views.js';

const dir = mkdtempSync(join(tmpdir(), 'wa-acc-checklist-'));
const SELF = '/help';

/** Runs a check expected to fail on a planted problem, and returns its failures. */
async function planted(page: Page, plant: (p: Page) => Promise<void>, check: (p: Page) => Promise<CheckResult>, path = SELF): Promise<string[]> {
  await page.goto(path);
  await expect(page.locator('main h1')).toBeVisible();
  await plant(page);
  return (await check(page)).failures;
}

// ── Self-checks (FR-014): each check catches a planted failure ─────────────────────────────────
test.describe('self-checks', () => {
  test.beforeEach(({ browserName }, info) => test.skip(browserName !== 'chromium' || info.project.name !== 'desktop-chromium', 'once is enough'));

  test('skip link: a skip link that is not first, or whose target is gone, fails', async ({ page }) => {
    expect(
      await planted(
        page,
        (p) => p.evaluate(() => document.querySelector('.skip-link')!.remove()),
        (p) => skipLink(p, 'self'),
      ),
    ).toEqual([expect.stringMatching(/first Tab focuses .* not the skip link/)]);
    expect(
      await planted(
        page,
        (p) => p.evaluate(() => document.querySelector('main')!.removeAttribute('id')),
        (p) => skipLink(p, 'self'),
      ),
    ).toEqual([expect.stringMatching(/doesn't move focus to the main content/)]);
  });

  test('Tab walk: no focus indicator, a covered focus, a backwards order and a trap each fail', async ({ page }) => {
    const noRing = await planted(
      page,
      (p) =>
        p.evaluate(() => {
          for (const a of document.querySelectorAll<HTMLElement>('main a')) {
            a.style.setProperty('outline', 'none', 'important');
            a.style.setProperty('text-decoration', 'none', 'important');
          }
        }),
      (p) => tabWalk(p, 'self'),
    );
    expect(noRing.join('\n')).toMatch(/no visible focus indicator/);
    const covered = await planted(
      page,
      (p) =>
        p.evaluate(() => {
          const cover = document.createElement('div');
          Object.assign(cover.style, { position: 'fixed', inset: '0', background: 'transparent', pointerEvents: 'none' });
          document.body.append(cover);
        }),
      (p) => tabWalk(p, 'self'),
    );
    expect(covered.join('\n')).toMatch(/is hidden under <div/);
    const backwards = await planted(
      page,
      (p) =>
        p.evaluate(() => {
          const links = [...document.querySelectorAll<HTMLElement>('main a')];
          links.at(-1)!.tabIndex = 1; // jumps to the front of the order, from far down the page
        }),
      (p) => tabWalk(p, 'self'),
    );
    expect(backwards.join('\n')).toMatch(/Tab order goes back/);
    const trapped = await planted(
      page,
      (p) =>
        p.evaluate(() => {
          const b = document.querySelector<HTMLElement>('main a')!;
          b.addEventListener('keydown', (e) => {
            if (e.key === 'Tab') e.preventDefault();
          });
        }),
      (p) => tabWalk(p, 'self'),
    );
    expect(trapped.join('\n')).toMatch(/never reached .* stop/);
  });

  test('structure and names: a second h1, a missing footer and an unnamed field fail', async ({ page }) => {
    const h1 = await planted(
      page,
      (p) => p.evaluate(() => document.querySelector('main')!.append(Object.assign(document.createElement('h1'), { textContent: 'Second' }))),
      (p) => structure(p, 'self'),
    );
    expect(h1.join('\n')).toMatch(/2 h1 headings/);
    const foot = await planted(
      page,
      (p) => p.evaluate(() => document.querySelector('footer')!.remove()),
      (p) => structure(p, 'self'),
    );
    expect(foot.join('\n')).toMatch(/0 contentinfo/);
    const unnamed = await planted(
      page,
      (p) => p.evaluate(() => document.querySelector('label[for]')!.remove()),
      (p) => names(p, 'self'),
      '/register',
    );
    expect(unnamed.join('\n')).toMatch(/label|aria-input-field-name/);
  });

  test('errors and dialogs: a silent error and a dialog that lets focus out fail', async ({ page }) => {
    const silent = await planted(
      page,
      async (p) => {
        await p.evaluate(() => {
          // A visible error that nothing announces.
          const e = Object.assign(document.createElement('p'), { textContent: 'Something is wrong.' });
          document.querySelector('main')!.append(e);
          for (const r of document.querySelectorAll('[role="alert"], [role="status"], [aria-live]')) r.remove();
        });
      },
      (p) => errorAnnounced(p, 'self'),
    );
    expect(silent).toEqual([expect.stringMatching(/isn't announced/)]);
    const leaky = await planted(
      page,
      (p) =>
        p.evaluate(() => {
          const d = document.createElement('div');
          d.setAttribute('role', 'dialog');
          d.setAttribute('aria-label', 'Planted');
          d.append(Object.assign(document.createElement('button'), { textContent: 'Inside' }));
          document.querySelector('main')!.prepend(d);
          d.querySelector('button')!.focus();
        }),
      (p) => dialogTrap(p, 'self', async () => p.evaluate(() => document.querySelector('[role="dialog"]')!.remove())),
    );
    expect(leaky.join('\n')).toMatch(/moved focus out of the open dialog/);
  });

  test('tables, live regions and certificates: a bare table, an unannounced status and an unnamed certificate fail', async ({ page }) => {
    const bare = await planted(
      page,
      (p) =>
        p.evaluate(() => {
          const t = document.createElement('table');
          t.innerHTML = '<tr><td>a</td><td>1</td></tr><tr><td>b</td><td>2</td></tr>';
          document.querySelector('main')!.append(t);
        }),
      (p) => tables(p, 'self'),
    );
    expect(bare.join('\n')).toMatch(/without a caption or name[\s\S]*without header cells/);
    await page.goto(SELF);
    const quiet = await liveRegions(
      page,
      'self',
      () =>
        page.evaluate(() => {
          const p = document.createElement('p');
          document.querySelector('main')!.append(p);
          setTimeout(() => (p.textContent = 'Preview ready'), 50);
        }),
      /Preview ready/,
    );
    expect(quiet.failures.join('\n')).toMatch(/"Preview ready" isn't in a live region/);
    const unnamed = await planted(
      page,
      (p) => p.evaluate(() => document.querySelector('main')!.append(Object.assign(document.createElement('article'), { className: 'certificate' }))),
      (p) => certificateName(p, 'self'),
    );
    expect(unnamed).toEqual([expect.stringMatching(/no name saying what it is/)]);
  });

  test('reflow and clipping: a wide block and clipped text fail', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const wide = await planted(
      page,
      (p) => p.evaluate(() => document.querySelector('main')!.append(Object.assign(document.createElement('div'), { style: 'width: 500px; height: 10px' }))),
      (p) => reflow(p, 'self'),
    );
    expect(wide.join('\n')).toMatch(/scrolls sideways|wider than 320 px/);
    const clipped = await planted(
      page,
      (p) =>
        p.evaluate(() => {
          const box = Object.assign(document.createElement('p'), { textContent: 'A sentence long enough to need more than one line at this narrow width.' });
          box.style.cssText = 'height: 1.2em; overflow: hidden'; // through the CSSOM: the CSP refuses style attributes
          document.querySelector('main')!.append(box);
        }),
      (p) => noClippedText(p, 'self'),
    );
    expect(clipped.join('\n')).toMatch(/text is clipped/);
  });

  test('resize: a link behind a closed menu button still counts; a link simply hidden is lost (021)', async ({ page }) => {
    await open(page, '/');
    // A collapsed disclosure: a visible button whose aria-controls names a hidden panel holding a link.
    await page.evaluate(() => {
      const panel = document.createElement('div');
      panel.id = 'planted-menu';
      panel.hidden = true;
      panel.append(Object.assign(document.createElement('a'), { href: '/planted', textContent: 'Planted link' }));
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Planted menu' });
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-controls', 'planted-menu');
      document.querySelector('main')!.append(button, panel);
    });
    expect(await visibleControls(page)).toContain('a:Planted link');
    await page.evaluate(() => document.querySelector('[aria-controls="planted-menu"]')!.removeAttribute('aria-controls'));
    expect(await visibleControls(page)).not.toContain('a:Planted link');
  });
});

// ── The sweep ─────────────────────────────────────────────────────────────────────────────────────
const totals = new Map<string, number>();
const failures: string[] = [];
function add(check: string, r: CheckResult): void {
  totals.set(check, (totals.get(check) ?? 0) + r.examined);
  failures.push(...r.failures);
}
const label = (project: string, scheme: string, v: View, s: Setup) => `${project} ${scheme} ${v.name} (${v.path(s)})`;
const pageFor = (v: View, visitor: Page, signedIn: Page) => (v.needs === 'signed-in' || v.needs === 'participation' ? signedIn : visitor);

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator('main h1')).toBeVisible();
  await page.waitForLoadState('networkidle'); // content loaded after the heading
}

/** A page in a new context with the same session (and, optionally, the CSP bypassed for text spacing). */
async function twin(
  browser: Browser,
  from: Page,
  opts: { bypassCSP?: boolean; viewport?: { width: number; height: number }; deviceScaleFactor?: number } = {},
): Promise<Page> {
  const ctx = await browser.newContext({ ...opts, storageState: await from.context().storageState() });
  const p = await ctx.newPage();
  await useClock(p, NOW);
  return p;
}

test('every view passes the checklist at this width', async ({ browser }, info) => {
  test.setTimeout(1_800_000);
  const project = info.project.name;
  const desktop = project === 'desktop-chromium';
  const { s, signedIn } = await setUp(browser, project, 'chk');
  const visitor = await (await browser.newContext()).newPage();
  await useClock(visitor, NOW);

  // Steps 1–2 (keyboard), in both themes: focus colours differ by theme.
  for (const scheme of ['light', 'dark'] as const) {
    for (const p of [visitor, signedIn]) await p.emulateMedia({ colorScheme: scheme });
    for (const v of VIEWS) {
      const page = pageFor(v, visitor, signedIn);
      const l = label(project, scheme, v, s);
      await open(page, v.path(s));
      add('skipLink', await skipLink(page, l));
      await open(page, v.path(s));
      add('tabWalk', await tabWalk(page, l));
    }
  }
  for (const p of [visitor, signedIn]) await p.emulateMedia({ colorScheme: 'light' });

  // Steps 3–5 and 7: structure, names, tables, certificates (theme-independent).
  for (const v of VIEWS) {
    const page = pageFor(v, visitor, signedIn);
    const l = label(project, 'light', v, s);
    await open(page, v.path(s));
    if (desktop) add('structure', await structure(page, l));
    const n = await names(page, l);
    if ((await controlCount(page)) > 0 && n.examined === 0) n.failures.push(`${l}: names examined nothing on a view with fields`);
    add('names', n);
    if (desktop) {
      const t = await tables(page, l);
      if (['A leaderboard', 'Contest results', 'A results revision'].includes(v.name) && (await tableCount(page)) === 0)
        t.failures.push(`${l}: no table found where one is expected`);
      add('tables', t);
      if (v.needs === 'certificate' || v.needs === 'participation')
        if (v.route.startsWith('/certificates')) add('certificateName', await certificateName(page, l));
    }
  }

  // WCAG 1.4.10 reflow at 320 px (desktop project; once).
  if (desktop) {
    for (const p of [visitor, signedIn]) await p.setViewportSize({ width: 320, height: 640 });
    for (const v of VIEWS) {
      const page = pageFor(v, visitor, signedIn);
      await open(page, v.path(s));
      add('reflow', await reflow(page, label(project, '320px', v, s)));
    }
    for (const p of [visitor, signedIn]) await p.setViewportSize({ width: 1280, height: 720 });
  }

  // WCAG 1.4.12 text spacing (both widths) and 1.4.4 resize to 200% (desktop).
  const spacedVisitor = await twin(browser, visitor, { bypassCSP: true, viewport: page0(visitor) });
  const spacedSigned = await twin(browser, signedIn, { bypassCSP: true, viewport: page0(signedIn) });
  const zoomVisitor = desktop ? await twin(browser, visitor, { viewport: { width: 640, height: 360 }, deviceScaleFactor: 2 }) : null;
  const zoomSigned = desktop ? await twin(browser, signedIn, { viewport: { width: 640, height: 360 }, deviceScaleFactor: 2 }) : null;
  for (const v of VIEWS) {
    const spaced = pageFor(v, spacedVisitor, spacedSigned);
    await open(spaced, v.path(s));
    await spaced.addStyleTag({ content: TEXT_SPACING });
    add('textSpacing', await noClippedText(spaced, label(project, 'spaced', v, s)));
    if (zoomVisitor && zoomSigned) {
      const normal = pageFor(v, visitor, signedIn);
      await open(normal, v.path(s));
      const before = await visibleControls(normal);
      const zoomed = pageFor(v, zoomVisitor, zoomSigned);
      await open(zoomed, v.path(s));
      const l = label(project, '200%', v, s);
      const r = await noClippedText(zoomed, l);
      const sideways = await zoomed.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      if (sideways) r.failures.push(`${l}: the page scrolls sideways at 200%`);
      const after = new Set(await visibleControls(zoomed));
      const lost = before.filter((c) => !after.has(c));
      if (lost.length) r.failures.push(`${l}: controls lost at 200%: ${lost.slice(0, 3).join('; ')}`);
      add('resize200', r);
    }
  }

  console.log(`[${project}] ${VIEWS.length} views; elements examined: ${[...totals].map(([k, n]) => `${k} ${n}`).join(', ')}; failures ${failures.length}`);
  expect(failures, failures.join('\n')).toEqual([]);
});

/** The viewport a page was created with (text spacing runs at each project's own width). */
function page0(p: Page): { width: number; height: number } {
  return p.viewportSize() ?? { width: 1280, height: 720 };
}

test('every form announces its errors at this width', async ({ browser }, info) => {
  test.setTimeout(600_000);
  const project = info.project.name;
  const { s, signedIn } = await setUp(browser, project, 'frm');
  const visitor = await (await browser.newContext()).newPage();
  await useClock(visitor, NOW);
  const found: string[] = [];
  for (const f of FORMS) {
    const page = f.signedIn ? signedIn : visitor;
    await open(page, f.path(s));
    await f.provoke(page, dir);
    found.push(...(await errorAnnounced(page, `${project} ${f.name}`)).failures);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
  expect(found, found.join('\n')).toEqual([]);
});

test('the access-key dialog keeps focus and gives it back', async ({ page }, info) => {
  await useClock(page, NOW);
  const call = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'acceptance')`);
  await page.goto('/register');
  await page.getByLabel('Your callsign').fill(call);
  await page.getByRole('button', { name: 'Register' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const r = await dialogTrap(page, `${info.project.name} access-key dialog`, async () => {
    await page.getByRole('checkbox', { name: /I have saved my access key/ }).check();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  });
  expect(r.failures, r.failures.join('\n')).toEqual([]);
  expect(r.examined).toBeGreaterThan(1);
  void registerViaUi; // the same steps as the e2e helper, with the dialog checked in between
});

test('upload progress and the result are announced without moving focus', async ({ browser }, info) => {
  test.setTimeout(300_000);
  const { s, signedIn } = await setUp(browser, info.project.name, 'upl');
  void s;
  await open(signedIn, '/upload');
  await expect(signedIn.getByLabel('Log file (ADIF)')).toBeEnabled();
  const log = join(dir, `upl-${info.project.name}.adi`);
  const { writeFileSync } = await import('node:fs');
  writeFileSync(log, toAdif(makeTestRecords({ count: 300, seed: 19, call: 'G0SYN' })));
  const r = await liveRegions(
    signedIn,
    `${info.project.name} upload`,
    async () => {
      await signedIn.getByLabel('Log file (ADIF)').setInputFiles(log);
    },
    /Preview ready/,
  );
  expect(r.failures, r.failures.join('\n')).toEqual([]);
});
