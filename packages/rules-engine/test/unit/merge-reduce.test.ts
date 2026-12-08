import { describe, expect, it } from 'vitest';
import { compareCredits, compileContest, enrichQso, mapQso, reduceBoard, rulesHash, winnersOf } from '../../src/index.js';
import type { CandidateCredit } from '../../src/index.js';
import { entrant, loadFixture, loadRef, q } from '../helpers/fixtures.js';

const wae = loadFixture('wae-core').contest;
const cc = compileContest(wae, loadRef());
const me = entrant('G0TST');
const credits = (...qsos: ReturnType<typeof q>[]) => qsos.flatMap((eq) => mapQso(cc, enrichQso(cc, eq), me));

describe('merge (research R2)', () => {
  const c = (qsoAt: number, fingerprint: string): CandidateCredit => ({
    board: 'overall',
    key: 'DL|20m|CW',
    qsoAt,
    fingerprint,
    call: 'DL1ABC',
    points: 1,
    dims: {},
  });
  it('compareCredits orders by time, then fingerprint', () => {
    expect(compareCredits(c(1, 'b'), c(2, 'a'))).toBeLessThan(0);
    expect(compareCredits(c(2, 'a'), c(2, 'b'))).toBeLessThan(0);
    expect(compareCredits(c(2, 'a'), c(2, 'a'))).toBe(0);
  });
  it('winnersOf keeps the earliest candidate per board and key, whatever the order', () => {
    const list = [c(3, 'x'), c(1, 'z'), c(1, 'y'), c(2, 'w')];
    expect(winnersOf(list).get('overall|DL|20m|CW')!.fingerprint).toBe('y');
    expect(winnersOf([...list].reverse()).get('overall|DL|20m|CW')!.fingerprint).toBe('y');
  });
});

describe('reduceBoard: sum (research R4)', () => {
  it('spec US1 AS1: DL on 20m CW, 20m FT8, 40m SSB and a repeat scores 3', () => {
    const w = winnersOf(
      credits(
        q('DL1ABC', '2027-03-04 14:02', '20m', 'CW'),
        q('DK2XY', '2027-03-04 15:00', '20m', 'FT8'),
        q('DF9QR', '2027-03-05 09:30', '40m', 'SSB'),
        q('DJ5MN', '2027-03-06 10:00', '20m', 'CW'),
      ),
    );
    const s = reduceBoard(cc, 'overall', w.values(), me);
    expect(s).toMatchObject({ total: 3, entities: 1, credits: 3, breakdown: { CW: 1, DATA: 1, VOICE: 1 } });
    expect(s.reachedAt).toBe(Date.UTC(2027, 2, 5, 9, 30) / 1000);
    expect(w.get('overall|DL|20m|CW')!.qsoAt).toBe(Date.UTC(2027, 2, 4, 14, 2) / 1000);
  });
  it('counts distinct entities and each CQ/WAE-only entity separately', () => {
    const w = winnersOf(
      credits(
        q('IT9ABC', '2027-03-04 14:02', '20m', 'CW'),
        q('I1ABC', '2027-03-04 14:05', '20m', 'CW'),
        q('GM3ZET', '2027-03-04 14:10', '20m', 'CW'),
        q('GM4ABC', '2027-03-04 14:20', '20m', 'CW'),
      ),
    );
    expect(reduceBoard(cc, 'overall', w.values(), me)).toMatchObject({ total: 4, entities: 4 });
  });
  it('an entrant with no credits scores zero with no reachedAt', () => {
    expect(reduceBoard(cc, 'overall', [], me)).toMatchObject({ total: 0, entities: 0, credits: 0, reachedAt: null, breakdown: {} });
  });
});

describe('rulesHash (FR-005)', () => {
  it('ignores key order and changes with any value', async () => {
    const reordered = JSON.parse(JSON.stringify(wae, Object.keys(wae).reverse()));
    const shuffled = Object.fromEntries(Object.entries(wae).reverse());
    expect(await rulesHash(shuffled as typeof wae)).toBe(await rulesHash(wae));
    expect(reordered).toBeDefined();
    expect(await rulesHash({ ...wae, title: 'Changed' })).not.toBe(await rulesHash(wae));
    expect(await rulesHash(wae)).toMatch(/^[0-9a-f]{64}$/);
  });
});
