/** 015 T013, T024: the notice and summary texts (contracts/notice.md) and the personal-data scan. */
import { describe, expect, it } from 'vitest';
import { scrub } from '../../apps/worker/src/refdata/jobs.js';
import type { StatusAction } from '../admin/status.js';
import type { SummaryReport } from '../admin/summary.js';
import { readCodes } from './notice.js';
import {
  assertNoPersonalData,
  PersonalDataFound,
  renderNewComment,
  renderNotice,
  renderResolved,
  renderSummary,
  unreadableAction,
  WITHHELD_ACTION,
  WITHHELD_SUMMARY,
} from './render.js';

const AT = Date.UTC(2027, 2, 14, 6, 2) / 1000;

/** One of every action the watch can send, with status's real texts (contracts/status-actions.md). */
export const EVERY_ACTION: StatusAction[] = [
  { code: 'jobs-stopped', text: 'scheduled jobs have not run since 13 March 2027 at 04:00 UTC', command: 'npm run doctor' },
  {
    code: 'job-failing:members-sync',
    text: `members-sync has failed 3 runs in a row: ${scrub('fetch https://docs.example/members.csv failed for G4ABC')}`,
    command: 'npm run refdata -- status --env remote',
  },
  {
    code: 'bingo-seed:bingo-2028',
    text: 'bingo-2028 is a Bingo contest with no seed (BINGO_SEED_MISSING), so no card can be drawn: register it again with --status open to create one',
    command: 'npm run refdata -- contest register <file> --status open --reason "…" --env remote',
  },
  {
    code: 'contest-overdue:wae-2027:open',
    text: 'wae-2027 should have become open on 1 January 2027 at 00:00 UTC (results advance wae-2027)',
    command: 'npm run admin -- results advance wae-2027 --env remote',
  },
  { code: 'uploads-paused', text: 'uploads are paused until midnight UTC: 70,012 rows written today', command: '' },
  {
    code: 'country-staged:VER20270310',
    text: 'a country file update (VER20270310) is staged at "diffed" and waiting (country versions; country check)',
    command: 'npm run admin -- country versions --env remote',
  },
  { code: 'country-none', text: 'no country file yet (country check or country import <file>)', command: 'npm run refdata -- country check --env remote' },
  {
    code: 'members-held',
    text: '1 members sync held for confirmation (members confirm <run>)',
    command: 'npm run admin -- members confirm <run> --env remote',
  },
  { code: 'aliases-waiting', text: '2 alias requests waiting (aliases pending)', command: 'npm run admin -- aliases pending --env remote' },
  { code: 'backup-none', text: 'no backup yet (backup)', command: 'npm run admin -- backup --env remote --encrypt' },
  { code: 'backup-stale', text: 'the last backup is older than 30 days (backup)', command: 'npm run admin -- backup --env remote --encrypt' },
];

describe('renderNotice', () => {
  it('has a counted title, the two markers, each action with its command, and the time checked', () => {
    const n = renderNotice(EVERY_ACTION.slice(4, 6), AT);
    expect(n.title).toBe('Season watch: 2 things need you');
    expect(readCodes(n.body)).toEqual(['country-staged:VER20270310', 'uploads-paused']);
    expect(n.body).toContain('## Things that need you');
    expect(n.body).toContain('- uploads are paused until midnight UTC: 70,012 rows written today.\n  Nothing to do: it clears by itself.');
    expect(n.body).toContain('  `npm run admin -- country versions --env remote`');
    expect(n.body).toContain('Checked 14 March 2027 at 06:02 UTC');
    expect(renderNotice([EVERY_ACTION[0]!], AT).title).toBe('Season watch: 1 thing needs you');
  });

  it('a new-actions comment lists only those, and the resolved comment gives the time', () => {
    const c = renderNewComment([EVERY_ACTION[4]!], AT);
    expect(c).toMatch(/^New: 1 more thing needs you/);
    expect(c).toContain('uploads are paused');
    expect(c).not.toContain('country');
    expect(renderResolved(AT)).toBe('Resolved: nothing needs you as of 14 March 2027 at 06:02 UTC.');
  });

  it('an unreadable site is an action with the scrubbed error and doctor', () => {
    const u = unreadableAction(new Error('fetch https://api.example/x failed for M0XYZ'));
    expect(u).toEqual({ code: 'site-unreadable', text: "The watch couldn't read the site: fetch <url> failed for <call>", command: 'npm run doctor' });
  });
});

describe('assertNoPersonalData', () => {
  it('accepts every action rendered, the withheld texts and the resolved comment', () => {
    expect(() => assertNoPersonalData(renderNotice(EVERY_ACTION, AT))).not.toThrow();
    expect(() => assertNoPersonalData(renderNewComment(EVERY_ACTION, AT))).not.toThrow();
    expect(() => assertNoPersonalData(renderNotice([WITHHELD_ACTION], AT))).not.toThrow();
    expect(() => assertNoPersonalData(WITHHELD_SUMMARY)).not.toThrow();
    expect(() => assertNoPersonalData(renderResolved(AT))).not.toThrow();
  });

  it('refuses a planted callsign or email, without repeating it', () => {
    for (const planted of ['G4ABC', 'M0XYZ/P', '2E0AAA', 'member@example.org']) {
      let caught: unknown;
      try {
        assertNoPersonalData(`hello ${planted} there`);
      } catch (e) {
        caught = e;
      }
      expect(caught, planted).toBeInstanceOf(PersonalDataFound);
      expect((caught as Error).message).not.toContain(planted);
    }
  });

  it('is not fooled by state between calls (a global pattern)', () => {
    for (let i = 0; i < 3; i++) expect(() => assertNoPersonalData('G4ABC')).toThrow(PersonalDataFound);
  });
});

describe('renderSummary', () => {
  const report: SummaryReport = {
    contests: [
      {
        id: 'wae-2027',
        title: 'Worked All Europe 2027',
        status: 'open',
        entrants: 41,
        uploadsWeek: 12,
        contactsWeek: 3410,
        contactsTotal: 58220,
        daysToClose: 265,
      },
    ],
    health: {
      countryVersion: 'VER20270310',
      countryAgeDays: 4,
      backupAgeDays: 12,
      busiestDay: { day: '2027-03-10', rowsWritten: 31000, share: 0.31, high: false },
    },
  };
  const MON = Date.UTC(2027, 2, 15, 7) / 1000;

  it('gives a table per contest and the health line', () => {
    const s = renderSummary(report, MON);
    expect(s).toContain('### Week to 15 March 2027');
    expect(s).toContain('| Worked All Europe 2027 (wae-2027) | 41 | 12 | 3,410 | 58,220 | in 265 days |');
    expect(s).toContain('Site: country file VER20270310 (4 days old) · last backup 12 days ago · busiest day 31 % of the write allowance');
    expect(s).not.toContain('⚠');
    expect(() => assertNoPersonalData(s)).not.toThrow();
  });

  it('flags a busy day, and says when no contest is active', () => {
    const busy = renderSummary(
      { contests: [], health: { ...report.health, busiestDay: { day: '2027-03-10', rowsWritten: 80000, share: 0.8, high: true } } },
      MON,
    );
    expect(busy).toContain('No contest is open or recently closed.');
    expect(busy).toContain('busiest day 80 % of the write allowance ⚠ close to the daily limit');
    const none = renderSummary({ contests: [], health: { countryVersion: null, countryAgeDays: null, backupAgeDays: null, busiestDay: null } }, MON);
    expect(none).toContain('Site: no country file · no backup recorded · no writes recorded this week');
  });
});
