/**
 * 031 T029 (quickstart § 2): the newsletter page in a real browser. The e2e site has no email
 * binding, so sending is covered by the Worker tests (the guarded send, the job); here an organiser
 * sets the list address and quiet weeks, writes a note that appears in the preview frame at once,
 * holds and releases the issue, and the page passes axe at 320 px and on a desktop.
 */
import { expect, test } from '@playwright/test';
import { axe } from './a11y-helpers.js';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign, useClock } from './helpers.js';

/** Sunday 7 March 2027, 21:00 UTC: the issue for 2027-W09 has been gathered. */
const NOW = Date.UTC(2027, 2, 7, 21) / 1000;
const WEEK = '2027-W09';

test('an organiser sets up the newsletter, notes, holds and releases the issue', async ({ page }) => {
  setRegistrationMode('open');
  const org = uniqueCallsign();
  await useClock(page, NOW);
  await registerViaUi(page, org);
  cli('admin', ['organisers', 'add', org, '--reason', 'newsletter test']);
  const facts = {
    week: WEEK,
    from: '2027-03-01',
    to: '2027-03-07',
    gatheredAt: NOW - 3600,
    quiet: false,
    numbers: { contacts: { now: 4321, before: 4000 }, uploaders: { now: 12, before: 10 }, uploads: { now: 30, before: 25 } },
    leaderboards: [{ title: 'Monthly 2027', path: '/contests/monthly-2027' }],
  };
  sql(
    `INSERT OR REPLACE INTO newsletter_issues (week, state, facts_json, gathered_at, updated_at) VALUES ('${WEEK}', 'prepared', '${JSON.stringify(facts)}', ${NOW - 3600}, ${NOW - 3600})`,
  );

  await page.goto('/organiser');
  const section = page.getByRole('region', { name: 'Weekly newsletter' });
  await expect(section.getByText(/Email isn't set up on this site/)).toBeVisible();

  await page.goto('/organiser/newsletter');
  await expect(page.getByRole('heading', { level: 1, name: 'Weekly newsletter' })).toBeVisible();
  const address = page.getByRole('region', { name: 'Mailing list address' });
  const form = address.locator('form.form');
  await form.getByLabel('List address', { exact: true }).fill('club@groups.example');
  await form.getByLabel('Reason (for the audit trail)').fill('the club list');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(address.getByText(/Now: c…@groups.example/)).toBeVisible();

  const quiet = page.getByRole('region', { name: 'Quiet weeks' });
  await quiet.getByLabel(/Send a short issue/).check();
  await quiet.getByLabel('Reason (for the audit trail)').fill('keep in touch');
  await quiet.getByRole('button', { name: 'Save' }).click();
  await expect(quiet.getByText('Saved.')).toBeVisible();

  // The note re-renders the gathered issue at once; the preview frame shows it and the figures.
  const note = page.getByRole('region', { name: "Note for this week's issue" });
  await note.getByLabel(`Note (${WEEK})`).fill('Field Day on Saturday!');
  await expect(note.getByText('22 of 1,000 characters')).toBeVisible();
  await note.getByLabel('Reason (for the audit trail)').fill('news');
  await note.getByRole('button', { name: 'Save note' }).click();
  await expect(note.getByText(/Saved/)).toBeVisible();

  const issue = page.getByRole('region', { name: "This week's issue" });
  await expect(issue.getByText(/This week’s issue is ready/)).toBeVisible();
  const preview = page.frameLocator('iframe[title="Preview of this week\'s newsletter"]');
  await expect(preview.getByText('Field Day on Saturday!')).toBeVisible();
  await expect(preview.getByText('4,321', { exact: true })).toBeVisible();
  await issue.getByText('Plain text').click();
  await expect(issue.locator('pre')).toContainText('THE WEEK IN NUMBERS');

  await issue.getByRole('button', { name: 'Hold' }).click();
  const hold = page.getByRole('dialog', { name: "Hold this week's issue?" });
  await hold.getByLabel('Reason (for the audit trail)').fill('a wrong figure');
  await hold.getByRole('button', { name: 'Hold' }).click();
  await expect(issue.getByText(`Held by ${org}: a wrong figure`)).toBeVisible();

  await axe(page, 'newsletter page (desktop)');
  await page.setViewportSize({ width: 320, height: 800 });
  await axe(page, 'newsletter page (320 px)');

  await issue.getByRole('button', { name: 'Release' }).click();
  const release = page.getByRole('dialog', { name: "Release this week's issue?" });
  await release.getByLabel('Reason (for the audit trail)').fill('fixed');
  await release.getByRole('button', { name: 'Release' }).click();
  await expect(issue.getByText(/This week’s issue is ready/)).toBeVisible();
});
