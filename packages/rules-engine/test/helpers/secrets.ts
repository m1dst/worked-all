/** 023: a small contest with secret bonuses, and a matching secrets file, for the secrets tests. */
import type { Contest, SecretsFile } from '../../src/index.js';
import { SCRABBLE } from './scrabble.js';

export const SALT_JAN = '0123456789abcdef0123456789abcdef';
export const SALT_FEB = 'fedcba9876543210fedcba9876543210';

const lv = { fn: 'letterValues' as const, of: 'call' as const, values: { ...SCRABBLE } };

/** Two months, letter values, best credit per month, a year board; commitments filled by the caller. */
export function secretContest(commitments: { scope: string; fingerprint: string }[] = []): Contest {
  return {
    schema: 'worked-all/contest@1',
    id: 'secret-test',
    title: 'Secret test',
    period: {
      start: '2027-01-01T00:00:00Z',
      end: '2027-03-01T00:00:00Z',
      uploadsCloseAt: '2027-03-05T00:00:00Z',
      segments: [
        { id: 'jan', title: 'January', start: '2027-01-01T00:00:00Z', end: '2027-02-01T00:00:00Z', rules: { points: { value: lv } } },
        { id: 'feb', title: 'February', start: '2027-02-01T00:00:00Z', end: '2027-03-01T00:00:00Z' },
      ],
    },
    entry: { entrants: 'anyone' },
    contacts: { bands: 'all', modes: 'all' },
    entity: { of: 'call', label: 'callsign' },
    countOncePer: ['entity', 'date', 'hour', 'minute', 'band', 'mode'],
    points: { value: lv },
    aggregate: { kind: 'best', per: ['segment'], take: 1 },
    secretBonuses: { multipliers: [2, 3], stack: false, commitments },
    leaderboards: [
      { id: 'year', title: 'The year', aggregate: { kind: 'segments', combine: 'sum' } },
      { id: 'jan', title: 'January', segment: 'jan' },
      { id: 'feb', title: 'February', segment: 'feb' },
    ],
    ranking: { tieBreak: ['score:desc'] },
  };
}

/** January: ×3 at 17:00 on Fridays, ×2 at 09:00. February: ×2 on the 14th. */
export function secretsFile(): SecretsFile {
  return {
    format: 'worked-all/secret-bonuses@1',
    contest: 'secret-test',
    scopes: [
      {
        scope: 'jan',
        salt: SALT_JAN,
        rules: [
          { when: { weekday: { eq: 'FRI' }, hour: { eq: 17 } }, times: 3, label: 'Friday at five', description: 'Fridays from 17:00 to 17:59 UTC' },
          { when: { hour: { eq: 9 }, minute: { eq: 0 } }, times: 2, label: 'Nine o’clock', description: '09:00 UTC, every day' },
        ],
      },
      { scope: 'feb', salt: SALT_FEB, rules: [{ when: { day: { eq: 14 } }, times: 2, label: 'Valentine’s Day', description: 'the 14th, all day' }] },
    ],
  };
}
