/**
 * 027 T034 (quickstart §2; US1–US5, SC-007): photos end to end in a real browser, at desktop and
 * phone widths. A new entrant's badge, choosing and framing a photo (pointer and keyboard), saving
 * it to wait, an organiser rejecting then approving it, the photo across the site, and removal.
 * Also: Chromium's own encoder output is accepted by the server, a sideways phone photo opens as a
 * portrait, axe passes on the account (editor open) and organiser pages, and 320 px works.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { checkPage } from './a11y-helpers.js';
import { cli, ownAddress, registerViaUi, setRegistrationMode, sql, uniqueCallsign } from './helpers.js';

const FIXTURES = resolve('tests/fixtures/avatars');

test.beforeAll(() => {
  // The entrant page reads the country file.
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  cli('refdata', ['contest', 'register', 'contests/presets/wae-2027.json', '--status', 'open', '--reason', 'e2e']);
});

/** An entry and a score for `call`, so they appear on the WAE leaderboard and have an entrant page. */
function onLeaderboard(call: string): void {
  sql(
    `INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at) SELECT 'wae-2027', id, 'active', 0, 'entrant', 0 FROM players WHERE callsign = '${call}'`,
  );
  sql(
    `INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at)
     SELECT 'wae-2027', 'overall', id, 7, 7, 7, 1, NULL, '{}', '[]', '{}', 'e2e', 'e2e', 0 FROM players WHERE callsign = '${call}'`,
  );
}

/**
 * The avatar beside `call` on its entrant page and the leaderboard, as a new visitor sees them
 * (public pages may be reused by a browser for 30 seconds), and in the entrant's own header.
 */
async function avatarsOf(page: Page, browser: Browser, call: string) {
  const visitor = await (await browser.newContext()).newPage();
  await ownAddress(visitor);
  await visitor.goto(`/contests/wae-2027/entrants/${call}`);
  const entrant = visitor.locator('.entrant-head .avatar').first();
  await expect(entrant).toBeVisible();
  await expect.poll(() => entrant.evaluate((el) => el.tagName !== 'IMG' || (el as HTMLImageElement).complete)).toBe(true);
  const entrantPhoto = await entrant.evaluate((el) => el.tagName === 'IMG' && (el as HTMLImageElement).naturalWidth > 0);
  const badgeText = entrantPhoto ? null : (await entrant.textContent())?.trim();
  await visitor.goto('/contests/wae-2027/leaderboards/overall');
  const row = visitor.getByRole('row').filter({ hasText: call }).locator('.avatar').first();
  await expect(row).toBeAttached();
  const rowPhoto = await row.evaluate((el) => el.tagName === 'IMG');
  await visitor.context().close();
  // The header's version comes from /me/roles, fetched after the page loads.
  await Promise.all([page.waitForResponse((r) => r.url().includes('/api/v1/me/roles')), page.goto('/account')]);
  const header = page.locator('header .avatar').first();
  await expect(header).toBeAttached();
  const headerPhoto = await header.evaluate((el) => el.tagName === 'IMG');
  return { entrantPhoto, headerPhoto, rowPhoto, badgeText };
}

async function choose(page: Page, file: string) {
  const label = page.getByLabel(/^(Choose a photo|Change photo)$/);
  await label.setInputFiles(resolve(FIXTURES, file));
  await expect(page.getByRole('group', { name: 'Photo frame' })).toBeVisible();
}

/** Drags horizontally by `dx`: with the mouse on desktop, with a finger (real touch events) on the phone. */
async function drag(page: Page, x: number, y: number, dx: number, touch: boolean) {
  if (!touch) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y, { steps: 4 });
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const at = (px: number) => [{ x: px, y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(x) });
  for (let i = 1; i <= 4; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(x + (dx * i) / 4) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

async function previewPixels(page: Page): Promise<string> {
  return page.getByRole('img', { name: 'As beside your callsign' }).evaluate((c) => (c as HTMLCanvasElement).toDataURL());
}

test('an entrant frames and saves a photo; an organiser rejects, approves and removes it', async ({ page, browser, isMobile }) => {
  setRegistrationMode('open');
  const call = uniqueCallsign();
  const org = uniqueCallsign('G');

  // 1. A new entrant has their badge everywhere.
  await registerViaUi(page, call);
  onLeaderboard(call);
  const before = await avatarsOf(page, browser, call);
  expect(before).toEqual({ entrantPhoto: false, headerPhoto: false, rowPhoto: false, badgeText: call.slice(-3) });

  // A phone photo held sideways opens the right way up in this browser (FR-006).
  await page.goto('/account');
  const portrait = await page.evaluate(
    async (b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }), { imageOrientation: 'from-image' });
      return bitmap.height > bitmap.width;
    },
    readFileSync(resolve(FIXTURES, 'rotated-exif.jpg')).toString('base64'),
  );
  expect(portrait).toBe(true);

  // 2. Choose a wide photo; drag, zoom and turn change the previews; Cancel stores nothing.
  await choose(page, 'wide.jpg');
  const start = await previewPixels(page);
  const frame = page.getByRole('group', { name: 'Photo frame' });
  await frame.scrollIntoViewIfNeeded();
  const box = (await frame.boundingBox())!;
  await drag(page, box.x + box.width / 2, box.y + box.height / 2, 40, isMobile);
  const dragged = await previewPixels(page);
  expect(dragged).not.toBe(start);
  await page.getByLabel('Zoom').fill('2');
  await page.getByRole('button', { name: 'Turn' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Turned a quarter' })).toBeVisible();
  expect(await previewPixels(page)).not.toBe(dragged);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(frame).toBeHidden();

  // 7 (keyboard-only): every control reachable and focused visibly; the frame moves with the keys.
  await choose(page, 'wide.jpg');
  await page.getByLabel('Zoom').focus();
  await page.keyboard.press('Shift+Tab');
  await expect(frame).toBeFocused();
  const outline = await frame.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe('none');
  const k0 = await previewPixels(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('+');
  await expect(page.getByRole('status').filter({ hasText: 'Zoom 110%' })).toBeVisible();
  await page.keyboard.press('r');
  expect(await previewPixels(page)).not.toBe(k0);
  for (const name of ['Zoom', 'Turn', 'Reset', 'Save photo', 'Cancel']) {
    await page.keyboard.press('Tab');
    await expect(page.locator(':focus')).toHaveAccessibleName(name);
  }
  await checkPage(page, 'account with the photo editor');

  // 3. Save: it waits; the public pages still show the badge. Chromium's output passes the server's check.
  await page.getByRole('button', { name: 'Save photo' }).click();
  await expect(page.getByText(/waiting for an organiser to approve it/)).toBeVisible();
  const waitingImg = page.getByRole('img', { name: 'Your new photo, waiting for approval' });
  await expect(waitingImg).toBeVisible();
  await expect.poll(() => waitingImg.evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBe(256);
  expect((await avatarsOf(page, browser, call)).entrantPhoto).toBe(false);

  // 4. An organiser sees it waiting and rejects it with a reason; the entrant sees the reason.
  const o = await (await browser.newContext()).newPage();
  await registerViaUi(o, org);
  cli('admin', ['organisers', 'add', org, '--reason', 'e2e']);
  await o.goto('/organiser');
  await o.getByRole('link', { name: /photos? waiting for approval/ }).click();
  await expect(o.getByRole('img', { name: `Photo sent by ${call}` })).toBeVisible();
  await checkPage(o, 'organiser with a photo waiting');
  await o.getByRole('button', { name: `Reject ${call}'s photo` }).click();
  const reject = o.getByRole('dialog', { name: `Reject ${call}'s photo?` });
  await reject.getByLabel('Reason (for the audit trail)').fill('Please use a photo of yourself.');
  await reject.getByRole('button', { name: 'Reject' }).click();
  await expect(o.getByText(`${call}'s photo was rejected; they'll see your reason.`)).toBeVisible();
  await page.goto('/account');
  await expect(page.getByText(/An organiser rejected your photo .*Please use a photo of yourself\./)).toBeVisible();

  // 5. Save again (straight from the editor); the organiser approves; the photo shows everywhere.
  await choose(page, 'large.png');
  await page.getByRole('button', { name: 'Save photo' }).click();
  await expect(page.getByText(/waiting for an organiser to approve it/)).toBeVisible();
  await expect(page.getByText(/An organiser rejected your photo/)).toBeHidden();
  await o.reload();
  await o.getByRole('button', { name: `Approve ${call}'s photo` }).click();
  await expect(o.getByText(`${call}'s photo is approved and now shows across the site.`)).toBeVisible();
  await page.reload();
  expect(await avatarsOf(page, browser, call)).toEqual({ entrantPhoto: true, headerPhoto: true, rowPhoto: true, badgeText: null });

  // 6. The organiser removes it; the badge returns and the entrant sees why.
  await o.getByLabel('Callsign whose photo to remove').fill(call);
  await o.getByRole('button', { name: 'Remove photo' }).click();
  const remove = o.getByRole('dialog', { name: `Remove ${call}'s photo?` });
  await remove.getByLabel('Reason (for the audit trail)').fill('Not a photo of you.');
  await remove.getByRole('button', { name: 'Remove photo' }).click();
  await expect(o.getByText(`${call}'s photo was removed; they'll see your reason.`)).toBeVisible();
  await page.goto('/account');
  await expect(page.getByText(/An organiser removed your photo .*Not a photo of you\./)).toBeVisible();
  expect((await avatarsOf(page, browser, call)).entrantPhoto).toBe(false);
});

test('the account page and the photo editor work at 320 px', async ({ page }) => {
  setRegistrationMode('open');
  await page.setViewportSize({ width: 320, height: 720 });
  await ownAddress(page);
  await registerViaUi(page, uniqueCallsign());
  await page.goto('/account');
  await choose(page, 'wide.jpg');
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sideways).toBeLessThanOrEqual(0);
  for (const name of ['Turn', 'Reset', 'Save photo', 'Cancel']) {
    const box = (await page.getByRole('button', { name }).boundingBox())!;
    expect(box.x, name).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, name).toBeLessThanOrEqual(320);
  }
});
