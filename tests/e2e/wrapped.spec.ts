/**
 * 029 T035 (US1–US5; quickstart §4): Year on the Air end to end. Publishes 2027 on the e2e database
 * through the admin command, then: the home banner, every card in order by keyboard (desktop) or by
 * tapping the card's halves (phone), no automatic advance, reduced motion, axe on every card, the
 * share picture (a 1080 × 1920 PNG, no request to another origin), private and unknown links, the
 * alias redirect, the club card, and the link-preview tags in the served HTML. The edition is turned
 * off at the end so the other specs never see the banner.
 *
 * 033 T014 (US1, US2): each arriving card carries its transition; every entrance ends within 3 s and
 * the leaving card's within 0.7 s; quick moves never queue; with reduced motion nothing animates on
 * any card, the member's or the club's.
 *
 * 033 T028 (US3): with music uploaded through the admin command, the home page never asks for the
 * track; the story's Music button shows on every card; the music starts on the first move, not
 * before; a mute is kept across a reload with nothing downloaded; the track comes in byte ranges.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { axe } from './a11y-helpers.js';
import { reflow } from './a11y-checklist.js';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
const dir = mkdtempSync(join(tmpdir(), 'wa-wrapped-'));

let contestId: string | undefined;

function registerCopy(project: string): string {
  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  const id = `wrap-${project.split('-')[0]}`;
  const rules = JSON.parse(readFileSync('contests/presets/wae-2027.json', 'utf8')) as Record<string, unknown>;
  const file = join(dir, `${id}.json`);
  writeFileSync(file, JSON.stringify({ ...rules, id, title: `Wrapped Test 2027 (${project})` }));
  try {
    cli('refdata', ['contest', 'register', file, '--status', 'open', '--reason', 'e2e']);
  } catch {
    /* registered by an earlier run */
  }
  // Open for this test (an earlier run left it judging); afterAll takes it off the upload page again.
  sql(`UPDATE contests SET status = 'open' WHERE id = '${id}'`);
  contestId = id;
  setRegistrationMode('lists');
  return id;
}

async function entrantWithLog(page: Page, seed: number, count: number): Promise<string> {
  const call = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${call}', '', 0, 1, 'e2e')`);
  await useClock(page, NOW);
  await registerViaUi(page, call);
  await useClock(page, NOW);
  const file = join(dir, `${call}.adi`);
  writeFileSync(file, toAdif(makeTestRecords({ count, seed, call })));
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(file);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 30_000 });
  return call;
}

const cardText = (page: Page) => page.locator('.wrap .visually-hidden', { hasText: /^Card \d+ of \d+$/ });
const cardOf = async (page: Page) => {
  const m = /Card (\d+) of (\d+)/.exec((await cardText(page).textContent()) ?? '');
  return { n: Number(m?.[1]), of: Number(m?.[2]) };
};

/** Waits for the card's entry animations (slide, count-up, pop); looping decorations don't count. */
const settled = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));

/**
 * 033: every animation on the page now, with whether it belongs to the leaving card and when it
 * ends (delay included). The progress bar's Play fill (6 s) is 029's and isn't an entrance.
 */
const animations = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => (a as CSSAnimation).animationName !== 'wrap-fill')
      .map((a) => {
        const target = (a.effect as KeyframeEffect | null)?.target as Element | null;
        return { name: (a as CSSAnimation).animationName, ghost: !!target?.closest('.wrap-ghost'), end: Number(a.effect?.getComputedTiming().endTime) };
      }),
  );
const arriving = (page: Page) => page.locator('.wrap-card:not(.wrap-ghost)');

/** 033: a second of silence as a WAV file (8 kHz, mono, 16-bit). */
function silentWav(): Buffer {
  const data = 16_000;
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0, 'latin1');
  b.writeUInt32LE(36 + data, 4);
  b.write('WAVEfmt ', 8, 'latin1');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(16_000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36, 'latin1');
  b.writeUInt32LE(data, 40);
  return b;
}

/** PNG width and height from its IHDR chunk. */
const pngSize = (b: Buffer) => ({ width: b.readUInt32BE(16), height: b.readUInt32BE(20) });

test.afterAll(() => {
  // Other specs upload in this database: a contest left open would show on their upload pages.
  if (contestId) sql(`UPDATE contests SET status = 'judging' WHERE id = '${contestId}'`);
  try {
    cli('admin', ['wrapped', 'music', 'clear', '--reason', 'e2e done']);
  } catch {
    /* never set */
  }
  try {
    cli('admin', ['wrapped', '2027', 'off', '--reason', 'e2e done']);
  } catch {
    /* never published */
  }
});

test('Year on the Air: publish, watch, share, privacy, the club card and link previews', async ({ page, browser, request }, info) => {
  test.setTimeout(240_000);
  const phone = info.project.name.startsWith('phone');
  registerCopy(info.project.name);
  const me = await entrantWithLog(page, 51, 260);
  const shy = await (await browser.newContext()).newPage();
  const shyCall = await entrantWithLog(shy, 52, 120);
  const third = await (await browser.newContext()).newPage();
  await entrantWithLog(third, 53, 90);
  const alias = uniqueCallsign('M');
  sql(`INSERT INTO player_aliases (player_id, callsign, status, created_at) SELECT id, '${alias}', 'approved', 0 FROM players WHERE callsign = '${me}'`);
  sql(`UPDATE players SET wrapped_choice = 'private' WHERE callsign = '${shyCall}'`);

  await test.step('publish 2027 through the admin command', () => {
    const out = cli('admin', ['wrapped', '2027', 'publish', '--reason', 'e2e']);
    expect(out).toMatch(/Year on the Air 2027/);
  });

  await test.step('033: music for the stories, through the admin command', () => {
    const file = join(dir, 'tune.wav');
    writeFileSync(file, silentWav());
    const out = cli('admin', [
      'wrapped',
      'music',
      'set',
      file,
      '--title',
      'Test tune',
      '--artist',
      'Test band',
      '--licence',
      'Test licence',
      '--reason',
      'e2e',
    ]);
    expect(out).toMatch(/Stories now play "Test tune"/);
  });
  const music: { url: string; status: number }[] = [];
  page.on('response', (r) => {
    if (r.url().includes('/api/v1/wrapped/music')) music.push({ url: page.url(), status: r.status() });
  });

  // The share picture is a download here: no share sheet, and every request stays on the site.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });
  const origins = new Set<string>();
  page.on('request', (r) => origins.add(new URL(r.url()).origin));

  await test.step('the home banner leads to the story', async () => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Your 2027 on the air is here' })).toBeVisible();
    expect(music, 'the home page never asks for the track').toEqual([]);
    await page.getByRole('link', { name: 'Your 2027 on the air is here' }).click();
    await expect(page).toHaveURL(new RegExp(`/wrapped/2027/${me}$`));
    await expect(page.getByRole('region', { name: `${me}'s 2027 on the air` })).toBeVisible();
  });

  const story = page.getByRole('region', { name: `${me}'s 2027 on the air` });
  await test.step('nothing moves on by itself, and no music plays before the first move', async () => {
    expect((await cardOf(page)).n).toBe(1);
    await expect(page.getByRole('button', { name: 'Music on' })).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(6_500);
    expect((await cardOf(page)).n).toBe(1);
    await expect(story).toHaveAttribute('data-sound', 'idle');
  });

  await test.step('every card in order, each passing axe, focus on its heading', async () => {
    const { of } = await cardOf(page);
    expect(of).toBeGreaterThanOrEqual(5);
    for (let i = 1; i <= of; i++) {
      expect((await cardOf(page)).n).toBe(i);
      await settled(page);
      await axe(page, `story card ${i}`);
      if (phone) expect((await reflow(page, `story card ${i} at 360 px`)).failures).toEqual([]);
      if (i === of) break;
      if (phone) await page.locator('.wrap-card:not(.wrap-ghost) .wrap-half--next').tap();
      else await page.keyboard.press('ArrowRight');
      await expect(page.locator('h2.wrap-title')).toBeFocused();
      // 033: the music started with the first move and plays on, the last card included.
      await expect(story).toHaveAttribute('data-sound', 'playing');
      await expect(page.getByRole('button', { name: /^Music/ })).toBeVisible();
      // 033: the new card arrives with its transition; nothing runs past 3 s, the old card past 0.7 s.
      await expect(arriving(page)).toHaveAttribute('data-transition', /^(zoom|sweep|wipe|flip|rise|slide)$/);
      await expect(arriving(page)).toHaveAttribute('data-direction', 'forward');
      for (const a of await animations(page)) expect(a.end, `${a.name} on card ${i + 1}`).toBeLessThanOrEqual(a.ghost ? 700 : 3000);
    }
    if (phone) await page.locator('.wrap-card:not(.wrap-ghost) .wrap-half--back').tap();
    else await page.keyboard.press('ArrowLeft');
    expect((await cardOf(page)).n).toBe(of - 1);
    await expect(arriving(page)).toHaveAttribute('data-direction', 'back');
    await page.getByRole('button', { name: 'Next' }).click();
  });

  await test.step('033: the Music button, a mute kept across a reload, the track in byte ranges', async () => {
    expect(music.some((m) => m.status === 206)).toBe(true);
    const button = page.getByRole('button', { name: /^Music/ });
    // The music plays on through the last card (owner, 2026-12-13), so it is still on here.
    await expect(story).toHaveAttribute('data-sound', 'playing');
    await expect(button).toHaveText('Music on');
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(story).toHaveAttribute('data-sound', 'off');
    await expect(button).toHaveText('Music off');
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    const before = music.length;
    await page.reload();
    await expect(story).toHaveAttribute('data-sound', 'off');
    await page.keyboard.press('ArrowRight');
    await expect(story).toHaveAttribute('data-sound', 'off');
    expect(music.length, 'muted: nothing downloaded').toBe(before);
    await axe(page, 'story with the Music button');
    await page.getByRole('button', { name: 'Music off' }).click();
    await expect(story).toHaveAttribute('data-sound', /^(playing|loading)$/);
  });

  await test.step('quick moves never queue: every card in turn, focus on the last heading', async () => {
    const { of } = await cardOf(page);
    await page.keyboard.press('Home');
    for (let i = 1; i < of; i++) await page.keyboard.press('ArrowRight');
    expect((await cardOf(page)).n).toBe(of);
    await expect(page.locator('h2.wrap-title')).toBeFocused();
    await expect(page.locator('.wrap-ghost')).toHaveCount(0, { timeout: 2_000 });
  });

  await test.step('the share picture: a 1080 × 1920 PNG made on the page', async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Share my year' }).click()]);
    expect(download.suggestedFilename()).toBe(`${me.toLowerCase()}-2027.png`);
    const png = readFileSync((await download.path())!);
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    expect(pngSize(png)).toEqual({ width: 1080, height: 1920 });
    const base = new URL(page.url()).origin;
    expect([...origins].filter((o) => o !== base && !o.startsWith('blob:') && o !== 'null')).toEqual([]);
  });

  await test.step('reduced motion: nothing moves on any card', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await expect(page.getByRole('region', { name: `${me}'s 2027 on the air` })).toBeVisible();
    await expect(page.locator('.wrap--animate')).toHaveCount(0);
    const { of } = await cardOf(page);
    for (let i = 1; i <= of; i++) {
      expect(await animations(page), `card ${i}`).toEqual([]);
      await expect(page.locator('.wrap-ghost')).toHaveCount(0);
      if (i < of) await page.keyboard.press('ArrowRight');
    }
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  });

  const visitor = await (await browser.newContext()).newPage();
  await useClock(visitor, NOW);

  await test.step('a visitor opens the link, an alias link, a private one and an unknown one', async () => {
    await visitor.goto(`/wrapped/2027/${me}`);
    await expect(visitor.getByRole('region', { name: `${me}'s 2027 on the air` })).toBeVisible();
    await visitor.goto(`/wrapped/2027/${alias}`);
    await expect(visitor).toHaveURL(new RegExp(`/wrapped/2027/${me}$`));
    await visitor.goto(`/wrapped/2027/${shyCall}`);
    await expect(visitor.getByRole('heading', { name: "This one's private" })).toBeVisible();
    await axe(visitor, 'private story');
    await visitor.goto('/wrapped/2027/G9ZZZ');
    await expect(visitor.getByRole('heading', { name: 'Nothing to see here' })).toBeVisible();
  });

  await test.step('the club card', async () => {
    await visitor.goto('/wrapped/2027');
    const club = visitor.getByRole('region', { name: /'s 2027 on the air$/ });
    await expect(club).toBeVisible();
    await axe(visitor, 'club card');
    // 033: the club's cards have their transitions too.
    for (let i = 1; i < (await cardOf(visitor)).of; i++) {
      await visitor.keyboard.press('ArrowRight');
      await expect(arriving(visitor)).toHaveAttribute('data-transition', /^(zoom|sweep|wipe|flip|rise|slide)$/);
    }
    await expect(arriving(visitor)).toHaveClass(/wrap-card--finale/);
    await visitor.emulateMedia({ reducedMotion: 'reduce' });
    await visitor.keyboard.press('Home');
    for (let i = 1; i <= (await cardOf(visitor)).of; i++) {
      expect(await animations(visitor), `club card ${i}`).toEqual([]);
      await visitor.keyboard.press('ArrowRight');
    }
    await visitor.emulateMedia({ reducedMotion: 'no-preference' });
    await visitor.keyboard.press('End');
    const members = visitor.getByRole('list', { name: 'Members who shared their year' });
    await expect(members.getByRole('link', { name: me })).toBeVisible();
    await expect(members.getByRole('link', { name: shyCall })).toHaveCount(0);
  });

  await test.step('link previews in the served HTML', async () => {
    const html = await (await request.get(`/wrapped/2027/${me}`)).text();
    expect(html).toContain(`<meta property="og:title" content="${me}'s 2027 on the air">`);
    expect(html).toMatch(/<meta property="og:image" content="http[^"]+\/api\/v1\/wrapped\/2027\/preview\.png\?v=\d+">/);
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    const priv = await (await request.get(`/wrapped/2027/${shyCall}`)).text();
    // A private link's preview names only the club (its og:url is just the address already shared).
    expect(priv).toMatch(/<meta property="og:title" content="[^"]+'s 2027 on the air">/);
    expect(priv).not.toContain(`content="${shyCall}'s`);
    expect(priv.match(/og:description" content="([^"]*)"/)![1]).not.toContain(shyCall);
    const img = await request.get(html.match(/og:image" content="([^"]+)"/)![1]!);
    expect(img.headers()['content-type']).toBe('image/png');
  });
});
