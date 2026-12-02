/**
 * 004 T081 (SC-006, SC-001): the WAE 2027 dress rehearsal on a phone. Two members, a Swindon member
 * and an Andover member register and enter, each journey timed (scripted; T084 adds a walk-through
 * on a real phone); a non-member is refused; each club's entrants are exactly that club's.
 */
import { expect, test } from '@playwright/test';
import { cli, ownAddress, registerViaUi, setRegistrationMode, sql, uniqueCallsign } from './helpers.js';

test('WAE 2027 dress rehearsal', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-chromium', 'run once, at phone width');
  cli('refdata', ['contest', 'register', 'contests/presets/wae-2027.json', '--status', 'open', '--reason', 'dress rehearsal']);
  setRegistrationMode('lists');
  const people = [
    { call: uniqueCallsign(), list: 'members', group: '' },
    { call: uniqueCallsign('G'), list: 'members', group: '' },
    { call: uniqueCallsign(), list: 'invited', group: 'SWINDON' },
    { call: uniqueCallsign(), list: 'invited', group: 'ANDOVER' },
  ];
  for (const p of people)
    sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('${p.list}', '${p.call}', '${p.group}', 0, 1, 'e2e')`);

  for (const p of people) {
    const page = await (await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })).newPage();
    const started = Date.now();
    await page.goto('/');
    await page.getByRole('link', { name: /Enter Worked All Europe 2027/ }).click();
    await expect(page).toHaveURL(/\/signin\?next=/);
    await page.getByRole('link', { name: 'Register your callsign' }).click();
    await registerViaUi(page, p.call, { next: '/contests/wae-2027/enter' });
    await page.getByRole('button', { name: 'Enter', exact: true }).click();
    await expect(page.getByText(/Entered ✓/)).toBeVisible();
    if (p.group) await expect(page.getByText(`Club: ${p.group}`)).toBeVisible();
    const seconds = (Date.now() - started) / 1000;
    expect(seconds, `${p.call} took ${seconds}s`).toBeLessThan(120);
  }

  // A non-member can't register in "lists" mode; in open mode they can, but can't enter.
  const outsider = await (await browser.newContext()).newPage();
  await ownAddress(outsider);
  await outsider.goto('/register');
  const g9 = uniqueCallsign('G');
  await outsider.getByLabel('Your callsign').fill(g9);
  await outsider.getByRole('button', { name: 'Register' }).click();
  await expect(outsider.getByRole('alert')).toContainText('Registration is open to members of Test Club and invited clubs');
  setRegistrationMode('open');
  await registerViaUi(outsider, g9, { next: '/contests/wae-2027/enter' });
  await expect(outsider.getByText("You can't enter this contest.")).toBeVisible();

  const entries = JSON.parse(cli('entrants', ['entrants', 'list', '--contest', 'wae-2027', '--json'])) as {
    callsign: string;
    group: string | null;
    status: string;
  }[];
  const mine = entries.filter((e) => people.some((p) => p.call === e.callsign));
  expect(mine.filter((e) => e.group === 'SWINDON').map((e) => e.callsign)).toEqual([people[2]!.call]);
  expect(mine.filter((e) => e.group === 'ANDOVER').map((e) => e.callsign)).toEqual([people[3]!.call]);
  expect(
    mine
      .filter((e) => e.group === null)
      .map((e) => e.callsign)
      .sort(),
  ).toEqual([people[0]!.call, people[1]!.call].sort());
  expect(entries.some((e) => e.callsign === g9)).toBe(false);
});
