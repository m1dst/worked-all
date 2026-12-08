/**
 * 007 T005 (FR-004; research R3): a contact that arrived after its segment's uploads closed
 * doesn't count, on any board; arrival is the time the site first stored it.
 */
import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso, evaluateQso, explainQso, mapQso } from '../../src/index.js';
import type { Contest, EngineQso } from '../../src/index.js';
import { entrant, loadFixture, loadRef, q } from '../helpers/fixtures.js';

const wae = loadFixture('wae-core').contest;
const ref = loadRef();
const me = entrant('G0TST');
const at = (iso: string) => Date.parse(iso) / 1000;

const segmented: Contest = {
  ...wae,
  period: {
    ...wae.period,
    segments: [
      { id: 'p1', title: 'Period 1', start: '2027-01-01T00:00:00Z', end: '2027-07-01T00:00:00Z', uploadsCloseAt: '2027-07-08T00:00:00Z' },
      { id: 'p2', title: 'Period 2', start: '2027-07-01T00:00:00Z', end: '2027-12-01T00:00:00Z' },
    ],
  },
  leaderboards: [...wae.leaderboards, { id: 'p1', title: 'Period 1 table', segment: 'p1' }],
};
const cc = compileContest(segmented, ref);
const contact = (receivedAt?: number): EngineQso => ({ ...q('DL1ABC', '2027-03-01 12:00', '20m', 'CW'), ...(receivedAt === undefined ? {} : { receivedAt }) });

describe('segment upload deadlines', () => {
  it('a contact first stored after its segment closed counts on no board', () => {
    const late = contact(at('2027-07-08T00:00:00Z'));
    expect(mapQso(cc, enrichQso(cc, late), me)).toEqual([]);
    const r = evaluateQso(cc, enrichQso(cc, late), me);
    for (const e of r) expect(e).toMatchObject({ ok: false, code: 'OUTSIDE_PERIOD', reason: 'segment-uploads-closed' });
  });

  it('a contact stored before the deadline counts as before', () => {
    const early = contact(at('2027-07-07T23:59:59Z'));
    expect(
      mapQso(cc, enrichQso(cc, early), me)
        .map((c) => c.board)
        .sort(),
    ).toEqual([...segmented.leaderboards.map((b) => b.id)].sort());
  });

  it('no arrival time, or a segment without its own deadline: unchanged', () => {
    expect(mapQso(cc, enrichQso(cc, contact()), me).length).toBe(segmented.leaderboards.length);
    const p2 = { ...q('DL1ABC', '2027-08-01 12:00', '20m', 'CW'), receivedAt: at('2027-12-04T00:00:00Z') };
    expect(mapQso(cc, enrichQso(cc, p2), me).length).toBe(wae.leaderboards.length);
  });

  it('explains it', () => {
    const e = explainQso(cc, enrichQso(cc, contact(at('2027-07-09T10:00:00Z'))), me)[0]!;
    expect(e.code).toBe('OUTSIDE_PERIOD');
    expect(e.message).toBe('Uploads for Period 1 closed on 8 July 2027 at 00:00 UTC; this contact arrived later.');
  });
});
