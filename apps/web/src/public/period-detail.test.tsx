/**
 * 034 T016, T022, T025 (US1–US3; contracts/ui.md): a period table's columns — Contacts, a count per
 * bonus size, Best contact — the same on the Leaderboard and Results tabs; the introduction listing
 * the period's bonuses, saying there are none, or that they are secret; nothing extra elsewhere.
 */
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi } from '../test-api.js';
import { BonusIntro } from './PeriodDetail.js';

const signedOut = { 'GET /config': () => ({ json: CONFIG }), 'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }) };

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

const BONUSES = {
  kind: 'listed',
  items: [
    { times: 3, label: 'Friday at five', when: 'on Fridays, 17:00–17:59 UTC' },
    { times: 2, label: 'Nine o’clock', when: '' },
  ],
};
const DETAIL_1 = { contacts: 1347, bonuses: { '2': 12, '3': 3 }, best: { call: 'AT3TST', points: 99, times: 3, label: 'Friday at five' } };
const DETAIL_2 = { contacts: 40, bonuses: { '2': 0, '3': 0 }, best: { call: 'G4TST', points: 33, times: 1 } };
const row = (rank: number, callsign: string, detail?: object) => ({
  rank,
  callsign,
  group: null,
  total: 99 - rank,
  breakdown: {},
  bonuses: [],
  adjustment: 0,
  ...(detail ? { detail } : {}),
});

const OVERVIEW = {
  id: 'scrabble-2027',
  title: 'Scrabble 2027',
  tagline: null,
  status: 'final',
  startsAt: '2027-01-01T00:00:00Z',
  endsAt: '2027-12-01T00:00:00Z',
  uploadsCloseAt: '2027-12-01T00:00:00Z',
  rule: 'Members.',
  entrants: 2,
  boards: [{ id: 'jan', title: 'January', entrants: 2 }],
};

/** The texts of a table's header cells and of each body row's cells. */
function cells(table: HTMLElement) {
  const [head, ...body] = within(table).getAllByRole('row');
  return {
    head: [...head!.querySelectorAll('th')].map((th) => th.textContent!.trim()),
    rows: body.map((r) => [...r.querySelectorAll('td')].map((td) => td.textContent!.trim())),
  };
}

async function leaderboard(board: object, rows: object[], status = 'open') {
  window.history.replaceState(null, '', '/contests/scrabble-2027/leaderboards/jan');
  fakeApi({
    ...signedOut,
    'GET /contests/scrabble-2027/boards/jan': () => ({
      json: {
        board: { id: 'jan', title: 'January', breakdown: [], ...board },
        contest: { id: 'scrabble-2027', title: 'Scrabble 2027', status, groupLabel: null },
        boards: [{ id: 'jan', title: 'January' }],
        snapshotWeek: null,
        rows,
      },
    }),
  });
  render(<App />);
  return screen.findByRole('table', { name: /Scrabble 2027: January/ });
}

async function results(board: object, rows: object[]) {
  window.history.replaceState(null, '', '/contests/scrabble-2027/results');
  const rev = { number: 1, kind: 'final', publishedAt: '2027-12-19T19:00:00Z', note: null };
  fakeApi({
    ...signedOut,
    'GET /contests/scrabble-2027': () => ({ json: OVERVIEW }),
    'GET /contests/scrabble-2027/results': () => ({
      json: {
        contest: { id: 'scrabble-2027', title: 'Scrabble 2027', status: 'final' },
        revision: rev,
        revisions: [rev],
        awards: [],
        boards: [{ id: 'jan', title: 'January', segment: 'jan', entrants: 2 }],
        segments: [],
        adjustments: [],
      },
    }),
    'GET /contests/scrabble-2027/results/boards/jan': () => ({
      json: { board: { id: 'jan', title: 'January', breakdown: [], ...board }, revision: 1, rows },
    }),
  });
  render(<App />);
  return screen.findByRole('table', { name: 'Scrabble 2027: January final table' });
}

describe('a period table (US1)', () => {
  it('the leaderboard adds Contacts, a column per bonus size and Best contact', async () => {
    const t = await leaderboard({ bonuses: BONUSES }, [row(1, 'M0TST', DETAIL_1), row(2, 'G0TST', DETAIL_2)]);
    const { head, rows } = cells(t);
    expect(head.slice(-4)).toEqual(['Contacts', 'Doubles (×2)', 'Triples (×3)', 'Best contact'].map((h) => expect.stringContaining(h)));
    expect(rows[0]!.slice(-4)).toEqual(['1,347', '12', '3', 'AT3TST · 99 pts · ×3 Friday at five']);
    expect(rows[1]!.slice(-4)).toEqual(['40', '0', '0', 'G4TST · 33 pts']);
    // The worked station links to QRZ.com, not to an entrant page (owner, 2026-12-13).
    expect(within(t).getByRole('link', { name: 'AT3TST on QRZ.com (opens in a new tab)' }).getAttribute('href')).toBe('https://www.qrz.com/db/AT3TST');
    // The bonus's size is a badge, gold for a triple (owner, 2026-12-13); no badge without a bonus.
    expect([...t.querySelectorAll('.bonus-badge')].map((b) => [b.textContent, b.className])).toEqual([['×3', 'bonus-badge bonus-badge--3']]);
  });

  it('the results table shows the same cells (FR-006)', async () => {
    const t = await results({ bonuses: BONUSES }, [row(1, 'M0TST', DETAIL_1), row(2, 'G0TST', DETAIL_2)]);
    const { head, rows } = cells(t);
    expect(head.slice(-4)).toEqual(['Contacts', 'Doubles (×2)', 'Triples (×3)', 'Best contact'].map((h) => expect.stringContaining(h)));
    expect(rows[0]!.slice(-4)).toEqual(['1,347', '12', '3', 'AT3TST · 99 pts · ×3 Friday at five']);
  });

  it('a table without detail has no extra columns (FR-010)', async () => {
    const t = await leaderboard({}, [row(1, 'M0TST'), row(2, 'G0TST')]);
    expect(cells(t).head.join(' ')).not.toMatch(/Contacts|Best contact/);
    expect(screen.queryByText(/bonuses:/)).toBeNull();
  });
});

describe('the introduction (US2, US3)', () => {
  it('lists the period’s bonuses, largest first, each with when it applies', async () => {
    await leaderboard({ bonuses: BONUSES }, [row(1, 'M0TST', DETAIL_1)]);
    expect(screen.getByText(/January’s bonuses:/).closest('p')!.textContent).toBe(
      'January’s bonuses: ×3 Friday at five (on Fridays, 17:00–17:59 UTC) · ×2 Nine o’clock',
    );
    expect([...document.querySelectorAll('.period-intro .bonus-badge')].map((b) => b.className)).toEqual([
      'bonus-badge bonus-badge--3',
      'bonus-badge bonus-badge--2',
    ]);
  });

  it('says there were (or are) no bonuses, and shows no bonus columns', async () => {
    const t = await leaderboard({ bonuses: { kind: 'none' } }, [row(1, 'M0TST', { contacts: 4, best: { call: 'G4TST', points: 9, times: 1 } })]);
    expect(screen.getByText('There are no bonuses in January.')).toBeTruthy();
    expect(cells(t).head.join(' ')).not.toMatch(/Doubles|Triples/);
    render(<BonusIntro title="March" bonuses={{ kind: 'none' }} past />);
    expect(screen.getByText('There were no bonuses in March.')).toBeTruthy();
  });

  it("puts the worked station's flag before a best contact's callsign (owner, 2026-12-14)", async () => {
    const t = await leaderboard({ bonuses: { kind: 'none' } }, [
      row(1, 'M0TST', { contacts: 4, best: { call: 'IQ9TST', points: 9, times: 1, flag: 'it' } }),
      row(2, 'G0TST', { contacts: 3, best: { call: 'XX0TST', points: 5, times: 1 } }),
    ]);
    const best = [...t.querySelectorAll('td.period-best')];
    expect(best[0]!.querySelector('img.flag')?.getAttribute('src')).toBe('/flags/it.png');
    expect(best[1]!.querySelector('img.flag')).toBeNull();
    expect(cells(t).rows[0]!.at(-1)).toBe('IQ9TST · 9 pts');
  });

  it('says the bonuses are secret until their reveal, with no bonus columns or names', async () => {
    const t = await leaderboard({ bonuses: { kind: 'secret', revealsAt: '2027-12-01T00:00:00Z' } }, [
      row(1, 'M0TST', { contacts: 12, best: { call: 'AT3TST', points: 99 } }),
    ]);
    expect(screen.getByText('January’s bonuses are secret until 1 December 2027. Scores already include them.')).toBeTruthy();
    const { head, rows } = cells(t);
    expect(head.join(' ')).not.toMatch(/Doubles|Triples/);
    expect(rows[0]!.slice(-2)).toEqual(['12', 'AT3TST · 99 pts']);
  });
});
