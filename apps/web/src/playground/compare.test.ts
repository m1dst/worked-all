/** 010 T022: comparing the draft with a baseline over the same logs (FR-012). */
import { parseCountryFile } from '@sdarc/radio-kit/dxcc';
import type { Contest, ListSnapshot } from '@worked-all/rules-engine';
import { describe, expect, it } from 'vitest';
import { compare, rulesDiff } from './compare.js';
import { rulesViewOf, scorePlayground, type PlaygroundResult, type ScoreInput } from './score.js';
import { sampleLogs } from './sources.js';

const cty = Object.values(
  import.meta.glob('../../../../contests/presets/__fixtures__/_shared/cty-test.dat', { eager: true, query: '?raw', import: 'default' }) as Record<
    string,
    string
  >,
)[0]!;
const wae = JSON.parse(
  Object.values(
    import.meta.glob('../../../../contests/presets/wae-2027.json', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>,
  )[0]!,
) as Contest;
const table = parseCountryFile(cty, { source: 'cty-test.dat' });

const result = (boards: { id: string; standings: [string, number, number][] }[]): PlaygroundResult =>
  ({
    boards: boards.map((b) => ({
      id: b.id,
      title: b.id.toUpperCase(),
      hidden: false,
      scores: [],
      standings: b.standings.map(([callsign, rank, total]) => ({ callsign, rank, total })),
    })),
  }) as unknown as PlaygroundResult;

describe('compare', () => {
  it('joins per board by callsign, sorted by the draft, with nulls for one-sided entrants', () => {
    const draft = result([
      {
        id: 'overall',
        standings: [
          ['G0TST', 1, 9],
          ['M0KYB', 2, 5],
          ['G4AND', 3, 1],
        ],
      },
    ]);
    const base = result([
      {
        id: 'overall',
        standings: [
          ['M0KYB', 1, 7],
          ['G0TST', 2, 6],
          ['DL9XX', 3, 2],
        ],
      },
    ]);
    const c = compare(draft, base);
    expect(c.boards).toEqual([
      {
        id: 'overall',
        title: 'OVERALL',
        status: 'both',
        rows: [
          { callsign: 'G0TST', draft: { rank: 1, total: 9 }, baseline: { rank: 2, total: 6 }, change: 1 },
          { callsign: 'M0KYB', draft: { rank: 2, total: 5 }, baseline: { rank: 1, total: 7 }, change: -1 },
          { callsign: 'G4AND', draft: { rank: 3, total: 1 }, baseline: null, change: null },
          { callsign: 'DL9XX', draft: null, baseline: { rank: 3, total: 2 }, change: null },
        ],
      },
    ]);
  });

  it('lists boards only in one version as added or removed', () => {
    const c = compare(
      result([
        { id: 'a', standings: [] },
        { id: 'new', standings: [] },
      ]),
      result([
        { id: 'a', standings: [] },
        { id: 'old', standings: [] },
      ]),
    );
    expect(c.boards.map((b) => [b.id, b.status])).toEqual([
      ['a', 'both'],
      ['new', 'added'],
      ['old', 'removed'],
    ]);
  });

  it('two real documents: each column equals scoring that document alone', async () => {
    const s = await sampleLogs('wae-2027');
    const base: ScoreInput = { document: wae, countryTable: table, countryVersion: 'v', lists: s.lists as ListSnapshot[], logs: s.logs, now: 2e9 };
    const changed = { ...wae, title: 'Changed', countOncePer: ['entity'] } as unknown as Contest;
    const a = scorePlayground({ ...base, document: changed });
    const b = scorePlayground(base);
    const c = compare(a, b);
    for (const board of c.boards.filter((x) => x.status === 'both'))
      for (const row of board.rows) {
        expect(row.draft?.total ?? null).toBe(a.boards.find((x) => x.id === board.id)!.standings.find((x) => x.callsign === row.callsign)?.total ?? null);
        expect(row.baseline?.total ?? null).toBe(b.boards.find((x) => x.id === board.id)!.standings.find((x) => x.callsign === row.callsign)?.total ?? null);
      }
  });
});

describe('rulesDiff', () => {
  it('marks added and removed lines of the generated rules pages', () => {
    const ref = { countryTable: table, countryVersion: 'v', lists: [] };
    const d = rulesDiff(rulesViewOf({ ...wae, title: 'Old title' }, ref), rulesViewOf(wae, ref));
    expect(d.filter((l) => l.op !== ' ')).toEqual([
      { op: '-', text: '# Old title' },
      { op: '+', text: `# ${wae.title}` },
    ]);
  });
});
