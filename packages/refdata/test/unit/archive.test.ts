/** 006 T026 (US4, FR-019): archive file validation (worked-all/archive@1). */
import { describe, expect, it } from 'vitest';
import bad from '../../../../apps/worker/test/fixtures/archive/bad.json';
import wac2015 from '../../../../apps/worker/test/fixtures/archive/wac-2015.json';
import wam2016 from '../../../../apps/worker/test/fixtures/archive/wam-2016.json';
import { validateArchive } from '../../src/archive.js';

describe('validateArchive', () => {
  it('accepts the synthetic fixtures, keeping ties and published text', () => {
    const r = validateArchive(wac2015);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.archive.tables[0]!.rows[1]).toEqual({ place: 2, callsign: 'M0ZBB', score: '198', extra: ['Andover'] });
    expect(r.archive.tables[0]!.rows[2]!.place).toBe(2);
    expect(r.archive.tables[1]!.rows[0]!.score).toBe('1,204 pts');
    expect(r.archive.tables[1]!.rows[3]!.callsign).toBe('G0ZKK/P');
    expect(r.archive.tables[1]!.rows[0]!.extra).toEqual([]);
    expect(validateArchive(wam2016).ok).toBe(true);
  });

  it('reports every problem in bad.json with its JSON path', () => {
    const r = validateArchive(bad);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const paths = r.problems.map((p) => p.path);
    expect(paths).toEqual(
      expect.arrayContaining(['id', 'tables[0].rows[2].place', 'tables[0].rows[3].callsign', 'tables[0].rows[4].score', 'tables[0].rows[5].extra']),
    );
    expect(r.problems.find((p) => p.path === 'tables[0].rows[3].callsign')!.message).toMatch(/G0ZAA.*twice/);
  });

  it('refuses the wrong schema, bad types and sizes', () => {
    const base = JSON.parse(JSON.stringify(wam2016));
    const bad1 = (mut: (x: typeof base) => void) => {
      const x = JSON.parse(JSON.stringify(base));
      mut(x);
      return validateArchive(x);
    };
    expect(bad1((x) => (x.schema = 'nope')).ok).toBe(false);
    expect(bad1((x) => (x.year = 1890)).ok).toBe(false);
    expect(bad1((x) => (x.sourceUrl = 'ftp://x')).ok).toBe(false);
    expect(bad1((x) => (x.tables = [])).ok).toBe(false);
    expect(bad1((x) => (x.tables[0].rows[0].callsign = 'NOT A CALL')).ok).toBe(false);
    expect(bad1((x) => (x.tables[0].rows[0].place = 0)).ok).toBe(false);
    const widen = (n: number) => (x: typeof base) => {
      x.tables[0].columns = Array.from({ length: n }, (_, i) => `Column ${i + 1}`);
      for (const r of x.tables[0].rows) r.extra = Array.from({ length: n }, () => '1');
    };
    expect(bad1(widen(10)).ok).toBe(true); // a band-and-mode table as published (Worked All Members 2022: 9)
    expect(bad1(widen(11)).ok).toBe(false);
    expect(
      bad1(
        (x) =>
          (x.tables[0].rows = Array.from({ length: 1001 }, (_, i) => ({
            place: i + 1,
            callsign: `G${i % 9}Z${String.fromCharCode(65 + (i % 26), 65 + (Math.floor(i / 26) % 26))}`,
            score: '1',
          }))),
      ).ok,
    ).toBe(false);
    expect(validateArchive(null).ok).toBe(false);
  });
});
