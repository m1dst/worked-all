/**
 * 024 (quickstart 1–4, without email): the first organiser is made on the command line, sees the
 * Organiser link, approves an alias request, makes another organiser, and saves and publishes a
 * contest from the site. An entrant who isn't an organiser sees no link and no organiser page.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setEditorText } from './editor.js';
import { expect, test } from '@playwright/test';
import { cli, mainNav, ownAddress, registerViaUi, setRegistrationMode, uniqueCallsign } from './helpers.js';

test('an organiser approves an alias, makes an organiser and publishes a contest in the site', async ({ page, browser }) => {
  setRegistrationMode('open');
  const org = uniqueCallsign();
  const other = uniqueCallsign();
  const alias = uniqueCallsign('G');

  // The entrant asks for an alias and sees no organiser link or page.
  const p2 = await (await browser.newContext()).newPage();
  await ownAddress(p2);
  await registerViaUi(p2, other);
  await p2.getByLabel('Ask to link another callsign').fill(alias);
  await p2.getByRole('button', { name: 'Send request' }).click();
  await expect(p2.getByText(alias)).toBeVisible();
  await expect((await mainNav(p2)).getByRole('link', { name: /^Organiser/ })).toHaveCount(0);
  await p2.goto('/organiser');
  await expect(p2.getByText(/This page is for the club's organisers/)).toBeVisible();

  // The first organiser comes from the command line.
  await registerViaUi(page, org);
  cli('admin', ['organisers', 'add', org, '--reason', 'first organiser']);
  await page.goto('/');
  await (await mainNav(page)).getByRole('link', { name: /^Organiser/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Organisers' })).toBeVisible();

  await page.getByRole('button', { name: `Approve ${alias}` }).click();
  const approve = page.getByRole('dialog', { name: `Link ${alias} to ${other}?` });
  await approve.getByLabel('Reason (for the audit trail)').fill('checked with the entrant');
  await approve.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText(`${alias} is now linked to ${other}.`)).toBeVisible();

  await page.getByLabel('Make an organiser (a registered callsign)').fill(other);
  await page.getByRole('button', { name: 'Make an organiser' }).click();
  const grant = page.getByRole('dialog', { name: `Make ${other} an organiser?` });
  await grant.getByLabel('Reason (for the audit trail)').fill('committee');
  await grant.getByLabel(`Type ${other} to confirm`).fill(other);
  await grant.getByRole('button', { name: 'Make organiser' }).click();
  await expect(page.getByText(`${other} is now an organiser.`)).toBeVisible();
  await expect(page.getByText(`${other} was made an organiser by ${org}.`).first()).toBeVisible();

  // A contest from a rules file: check, draft, publish (typed confirmation).
  const id = `e2e-${org.toLowerCase()}`;
  const doc = { ...JSON.parse(readFileSync(resolve('contests/presets/monthly-2028.json'), 'utf8')), id, title: `E2E ${org}` };
  await page.getByRole('link', { name: 'New contest' }).click();
  await setEditorText(page.getByLabel('Rules file (JSON)'), JSON.stringify(doc, null, 2));
  await expect(page.getByText(`Valid: E2E ${org} (${id}).`)).toBeVisible();
  await page.getByRole('button', { name: 'Save as draft' }).click();
  const draft = page.getByRole('dialog', { name: `Save ${id} as a draft?` });
  await draft.getByLabel('Reason (for the audit trail)').fill('next year');
  await draft.getByRole('button', { name: 'Save as draft' }).click();
  await expect(page).toHaveURL(new RegExp(`/organiser/contests/${id}$`));
  await page.getByRole('button', { name: 'Publish…' }).click();
  const pub = page.getByRole('dialog', { name: `Publish E2E ${org}?` });
  await pub.getByLabel('Reason (for the audit trail)').fill('ready');
  await pub.getByLabel(`Type ${id} to confirm`).fill(id);
  await pub.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText(`E2E ${org} is published.`)).toBeVisible();

  // The other organiser's next request sees the organiser page.
  await p2.goto('/organiser');
  await expect(p2.getByRole('heading', { level: 2, name: 'Waiting', exact: true })).toBeVisible();
});
