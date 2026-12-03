/** 011: a Bingo contest for Worker tests: the bingo-2028 preset moved into 2027, so T0 falls inside it. */
import { env } from 'cloudflare:test';
import type { Contest } from '@worked-all/rules-engine';
import bingo2028 from '../../../contests/presets/bingo-2028.json';
import monthly2028 from '../../../contests/presets/monthly-2028.json';

export const BINGO_ID = 'bingo-2027';
/** Uploads close on 2027-12-05T00:00:00Z. */
export const BINGO_CLOSE = Date.UTC(2027, 11, 5) / 1000;

export const bingo2027 = {
  ...(bingo2028 as unknown as Contest),
  id: BINGO_ID,
  title: 'Callsign Bingo 2027',
  period: { start: '2027-01-01T00:00:00Z', end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' },
} as Contest;

/** The monthly preset moved into 2027 (segments shifted by one year). */
export const monthly2027 = (() => {
  const m = structuredClone(monthly2028) as unknown as Contest;
  const back = (s: string) => s.replace(/^2028/, '2027').replace(/^2029/, '2028');
  m.id = 'monthly-2027';
  m.title = 'Monthly Mini-Challenges 2027';
  m.period = {
    ...m.period,
    start: back(m.period.start),
    end: back(m.period.end),
    uploadsCloseAt: back(m.period.uploadsCloseAt),
    segments: m.period.segments!.map((s) => ({ ...s, start: back(s.start), end: back(s.end) })),
  };
  return m;
})();

export async function seedRow(contestId = BINGO_ID) {
  return env.DB.prepare('SELECT contest_id, seed, members, fingerprint, created_at FROM contest_seeds WHERE contest_id = ?1')
    .bind(contestId)
    .first<{ contest_id: string; seed: string; members: string; fingerprint: string; created_at: number }>();
}

export async function cardRows(contestId = BINGO_ID) {
  return (
    await env.DB.prepare('SELECT player_id, callsign, targets FROM bingo_cards WHERE contest_id = ?1 ORDER BY player_id')
      .bind(contestId)
      .all<{ player_id: number; callsign: string; targets: string }>()
  ).results;
}
