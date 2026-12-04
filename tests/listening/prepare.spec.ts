/**
 * Seeds the listening site (playwright.listening.config.ts) around today's date, because a person's
 * browser can't send the test clock header: an open contest taking uploads, a finalised one with
 * results and certificates, and a registered entrant with an uploaded synthetic log. Writes the
 * pages for the AC8 listening pass and the entrant's sign-in details to
 * test-results/listening/site.md. Synthetic data only.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { makeTestRecords, toAdif } from '../../scripts/make-test-log.js';
import { registerCopy } from '../acceptance/sweep-setup.js';
import { cli, registerViaUi, setRegistrationMode, sql, uniqueCallsign } from '../e2e/helpers.js';

const OUT = join('test-results', 'listening');

test('prepare the listening site', async ({ page, baseURL }) => {
  mkdirSync(OUT, { recursive: true });
  const now = Date.now();
  const day = 86_400_000;
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10) + 'T00:00:00Z';
  const period = { start: iso(now - 60 * day), end: iso(now + 60 * day), uploadsCloseAt: iso(now + 65 * day) };
  const tag = new Date(now).toISOString().slice(0, 10).replace(/-/g, '');
  const open = `listen-open-${tag}`;
  const final = `listen-final-${tag}`;

  try {
    cli('refdata', ['country', 'import', 'packages/refdata/test/fixtures/cty-newer.dat']);
  } catch {
    /* already imported */
  }
  registerCopy('wae-2027', open, 'Listening Open (synthetic)', { period });
  registerCopy('wae-2027', final, 'Listening Final (synthetic)', { period });
  setRegistrationMode('lists');

  const callsign = uniqueCallsign('G');
  sql(`INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${callsign}', '', 0, 1, 'listening')`);
  const key = await registerViaUi(page, callsign);

  // A synthetic log dated over the last three weeks, so it counts in both contests.
  const records = makeTestRecords({ count: 120, seed: 19, call: callsign }).map((r, i) => {
    const d = new Date(now - (1 + (i % 21)) * day - (i % 600) * 60_000);
    const p2 = (n: number) => String(n).padStart(2, '0');
    return {
      ...r,
      QSO_DATE: `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}`,
      TIME_ON: `${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}00`,
    };
  });
  const log = join(OUT, `${callsign}.adi`);
  writeFileSync(log, toAdif(records));
  await page.goto('/upload');
  await expect(page.getByLabel('Log file (ADIF)')).toBeEnabled();
  await page.getByLabel('Log file (ADIF)').setInputFiles(log);
  await page.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }).click();
  await expect(page.getByRole('heading', { name: 'Uploaded' })).toBeVisible({ timeout: 120_000 });

  sql(`UPDATE contests SET status = 'judging' WHERE id = '${final}'`);
  cli('results', ['finalise', final, '--reason', 'listening', '--yes']);
  const results = (await (await page.request.get(`/api/v1/contests/${final}/results`)).json()) as {
    awards: { places: { winners: { certificate: string | null }[] }[] }[];
  };
  const certificate = results.awards.flatMap((a) => a.places.flatMap((p) => p.winners)).find((w) => w.certificate)?.certificate ?? null;

  const pages: [string, string][] = [
    ['Home', '/'],
    ['Register', '/register'],
    ['Upload a log (signed in)', '/upload'],
    ['A leaderboard', `/contests/${final}/leaderboards/overall`],
    ['A certificate', certificate ? `/certificates/${certificate}` : '(none issued: see the account page)'],
  ];
  const text = [
    '# AC8 listening pass: the local site',
    '',
    `Site: ${baseURL} (synthetic data; this computer only). Seeded ${new Date(now).toISOString()}.`,
    '',
    `Test entrant: ${callsign}, access key ${key}. Sign in at ${baseURL}/signin before the Upload page.`,
    `A synthetic log to upload (for the progress announcements): ${join(process.cwd(), log)}`,
    '',
    '| Page | Address |',
    '|---|---|',
    ...pages.map(([n, p]) => `| ${n} | ${p.startsWith('/') ? baseURL + p : p} |`),
    '',
    'What to listen for: docs/ACCEPTANCE.md, "The manual pass (listening with a screen reader)".',
    '',
  ].join('\n');
  writeFileSync(join(OUT, 'site.md'), text);
  console.log(text);
});
