/** 004 T045 (US2): a member enters WAE 2027; a non-member is refused in the rules page's words. */
import { expect, test } from '@playwright/test';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign } from './helpers.js';

test.beforeAll(() => {
  cli('refdata', ['contest', 'register', 'contests/presets/wae-2027.json', '--status', 'open', '--reason', 'e2e']);
});

test('a member enters WAE 2027; a non-member is refused', async ({ page, browser }) => {
  const member = uniqueCallsign();
  setRegistrationMode('lists');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${member}', '', 0, 1, 'e2e')`);
  await registerViaUi(page, member, { next: '/contests/wae-2027/enter' });
  await expect(page).toHaveURL(/\/contests\/wae-2027\/enter$/);
  await expect(page.getByText('You can enter if your callsign is on the members or invited list.').first()).toBeVisible();
  await page.getByRole('button', { name: 'Enter', exact: true }).click();
  await expect(page.getByText(/Entered ✓/)).toBeVisible();

  setRegistrationMode('open');
  const outsider = await (await browser.newContext()).newPage();
  await registerViaUi(outsider, uniqueCallsign('G'), { next: '/contests/wae-2027/enter' });
  await expect(outsider.getByText("You can't enter this contest.")).toBeVisible();
  await expect(outsider.getByRole('button', { name: 'Enter', exact: true })).toHaveCount(0);
});
