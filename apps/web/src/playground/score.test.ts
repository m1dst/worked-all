/**
 * 010 T007: the playground's scoring core equals the engine's hand-computed golden results for
 * every fixture (SC-001), and its rules page equals the approved rules text.
 */
import { parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { bingoCard, bingoMembers, compileContest, PREVIEW_SEED, secretFingerprint, type Contest, type ListSnapshot } from '@worked-all/rules-engine';
import { describe, expect, it } from 'vitest';
import {
  explain,
  PLAYGROUND_CARDS_NOTE,
  PLAYGROUND_NO_SECRETS_NOTE,
  PLAYGROUND_SECRETS_NOTE,
  refDataOf,
  rulesMarkdown,
  scorePlayground,
  type PlaygroundLog,
  type ScoreInput,
} from './score.js';

const files = import.meta.glob('../../../../contests/presets/__fixtures__/**/*.{json,adi,md,txt}', { eager: true, query: '?raw', import: 'default' }) as Record<
  string,
  string
>;
const presets = import.meta.glob('../../../../contests/presets/*.json', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
const FIX = '../../../../contests/presets/__fixtures__/';
/** The shipped list files, as the golden harness passes them (002 T081). */
const shippedFiles = Object.values(
  import.meta.glob('../../../../contests/lists/*.json', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>,
);
const cty = Object.values(
  import.meta.glob('../../../../contests/presets/__fixtures__/_shared/cty-test.dat', { eager: true, query: '?raw', import: 'default' }) as Record<
    string,
    string
  >,
)[0]!;
const table = parseCountryFile(cty, { source: 'cty-test.dat' });
const VERSION = table.version?.date ?? 'unknown';

/** Fixture lists are engine snapshots or shipped list files (worked-all/list@1). */
function snapshot(text: string): ListSnapshot {
  const l = JSON.parse(text) as ListSnapshot & { schema?: string; version: string | number; entries: { value: string; group?: string }[] };
  if (l.schema === 'worked-all/list@1')
    return {
      name: l.name,
      version: `${l.name}@${l.version}`,
      entries: l.entries.map((e) => (e.group ? { value: e.value, group: e.group } : { value: e.value })),
    };
  return l;
}

interface FixtureEntrant {
  callsign: string;
  group?: string;
  declarations?: Record<string, string>;
}

function fixture(id: string) {
  const dir = `${FIX}${id}/`;
  const doc = JSON.parse(files[`${dir}contest.json`] ?? presets[`../../../../contests/presets/${id}.json`]!) as Contest;
  const entrants = JSON.parse(files[`${dir}entrants.json`]!) as FixtureEntrant[];
  const lists = Object.entries(files)
    .filter(([p]) => p.startsWith(`${dir}lists/`))
    .map(([, t]) => snapshot(t));
  for (const t of shippedFiles) {
    const l = snapshot(t);
    if (!lists.some((x) => x.name === l.name)) lists.push(l);
  }
  const logs: PlaygroundLog[] = entrants.flatMap((e) => {
    const text = files[`${dir}log-${e.callsign}.adi`];
    return text === undefined
      ? []
      : [
          {
            id: e.callsign,
            name: `log-${e.callsign}.adi`,
            callsign: e.callsign,
            adif: text,
            aliases: [],
            group: e.group ?? null,
            declarations: e.declarations ?? {},
          },
        ];
  });
  const expected = JSON.parse(files[`${dir}expected.json`]!) as {
    boards: Record<string, Record<string, { total: number; credits: number; entities: number; breakdown: Record<string, number>; reachedAt: number | null }>>;
    standings?: Record<string, [string, number][]>;
    awards: [string, number, string | null][];
  };
  const rulesText = files[`${dir}rules.expected.md`];
  // 011: a Bingo fixture's cards come from its seed.
  const seed = files[`${dir}seed.txt`]?.trim();
  return { doc, entrants, lists, logs, expected, rulesText, seed };
}

const ids = [
  ...new Set(
    Object.keys(files)
      .filter((p) => p.endsWith('/expected.json'))
      .map((p) => p.slice(FIX.length).split('/')[0]!),
  ),
].sort();
const input = (f: ReturnType<typeof fixture>, over: Partial<ScoreInput> = {}): ScoreInput => ({
  document: f.doc,
  countryTable: table,
  countryVersion: VERSION,
  lists: f.lists,
  logs: f.logs,
  now: Date.UTC(2030, 0, 1) / 1000,
  ...over,
});

describe('scorePlayground equals the golden results (SC-001)', () => {
  it('has fixtures to check', () => expect(ids.length).toBeGreaterThanOrEqual(14));

  for (const id of ids) {
    it(id, () => {
      const f = fixture(id);
      const r = scorePlayground(input(f, f.seed ? { cardSeed: f.seed } : {}));
      const boards = Object.fromEntries(
        r.boards.map((b) => [
          b.id,
          Object.fromEntries(
            b.scores.map((s) => [s.callsign, { total: s.total, credits: s.credits, entities: s.entities, breakdown: s.breakdown, reachedAt: s.reachedAt }]),
          ),
        ]),
      );
      // Entrants without a log file have no rows in the playground; the golden lists them with zero.
      const golden = Object.fromEntries(
        Object.entries(f.expected.boards).map(([b, rows]) => [
          b,
          Object.fromEntries(Object.entries(rows).filter(([call]) => f.logs.some((l) => l.callsign === call))),
        ]),
      );
      expect(boards).toEqual(golden);
      const standings = Object.fromEntries(r.boards.map((b) => [b.id, b.standings.map((s) => [s.callsign, s.rank])]));
      if (!f.expected.standings) return;
      const goldenStandings = Object.fromEntries(
        Object.entries(f.expected.standings).map(([b, rows]) => [b, rows.filter(([call]) => f.logs.some((l) => l.callsign === call))]),
      );
      expect(standings).toEqual(goldenStandings);
      // Standings carry each entrant's total, equal to their board score (plus a first-to-complete
      // bonus, which is added when ranking).
      const rankBonus = f.doc.bonuses?.some((x) => x.kind === 'firstToComplete');
      if (!rankBonus) for (const b of r.boards) for (const s of b.standings) expect(s.total).toBe(b.scores.find((x) => x.callsign === s.callsign)!.total);
      if (f.logs.length === f.entrants.length) expect(r.awards.map((a) => [a.awardId, a.place, a.callsign])).toEqual(f.expected.awards);
    });
  }
});

describe('the rules page equals the approved rules text (SC-001)', () => {
  for (const id of ids) {
    const f = fixture(id);
    it.runIf(f.rulesText !== undefined)(id, () => {
      expect(rulesMarkdown(f.doc, { countryTable: table, countryVersion: VERSION, lists: f.lists })).toBe(f.rulesText);
    });
  }
});

describe('scorePlayground behaviour', () => {
  const wae = () => fixture('wae-2027');

  it('merges two logs with the same callsign into one entrant, with a note', () => {
    const f = wae();
    const g = f.logs.find((l) => l.callsign === 'G0TST')!;
    const one = scorePlayground(input(f));
    const two = scorePlayground(input(f, { logs: [...f.logs, { ...g, id: 'second', name: 'again.adi' }] }));
    expect(two.boards.map((b) => b.scores)).toEqual(one.boards.map((b) => b.scores));
    expect(two.entrants.find((e) => e.callsign === 'G0TST')!.logs).toEqual(['log-G0TST.adi', 'again.adi']);
    expect(two.notes).toContainEqual(expect.stringMatching(/G0TST.*2 logs/));
  });

  it('summarises contacts outside the period as a reason count', () => {
    const f = wae();
    const moved = {
      ...f.doc,
      period: { ...f.doc.period, start: '2029-01-01T00:00:00Z', end: '2029-11-30T00:00:00Z', uploadsCloseAt: '2029-12-05T00:00:00Z' },
    } as Contest;
    const r = scorePlayground(input(f, { document: moved }));
    const g = r.entrants.find((e) => e.callsign === 'G0TST')!;
    expect(g.inPeriod).toBe(0);
    expect(g.reasons.find((x) => x.code === 'OUTSIDE_PERIOD')?.count).toBe(g.contacts);
  });

  it('fitting the dates moves the period by whole years over the logs, leaving the contacts alone', () => {
    const f = wae();
    const moved = {
      ...f.doc,
      period: { ...f.doc.period, start: '2029-01-01T00:00:00Z', end: '2029-11-30T00:00:00Z', uploadsCloseAt: '2029-12-05T00:00:00Z' },
    } as Contest;
    const r = scorePlayground(input(f, { document: moved, fitDates: true }));
    expect(r.datesMovedBy).toBe(-2);
    expect(r.boards.map((b) => b.scores)).toEqual(scorePlayground(input(f)).boards.map((b) => b.scores));
  });

  it("counts a log's aliases and lists other stations as not this station", () => {
    const f = wae();
    const g = f.logs.find((l) => l.callsign === 'G0TST')!;
    const club = String(g.adif)
      .replace(/<STATION_CALLSIGN:\d+>G0TST/gi, '<STATION_CALLSIGN:6>GB2CLB')
      .replace(/<OPERATOR:\d+>G0TST/gi, '');
    expect(club).toContain('GB2CLB');
    const portable = { ...g, adif: club, id: 'p' };
    const without = scorePlayground(input(f, { logs: [portable] })).entrants[0]!;
    expect(without.reasons.find((x) => x.code === 'NOT_THIS_STATION')?.count).toBeGreaterThan(0);
    const withAlias = scorePlayground(input(f, { logs: [{ ...portable, aliases: ['GB2CLB'] }] })).entrants[0]!;
    const notThis = (e: typeof without) => e.reasons.find((x) => x.code === 'NOT_THIS_STATION')?.count ?? 0;
    expect(notThis(withAlias)).toBeLessThan(notThis(without));
    expect(withAlias.inPeriod).toBeGreaterThan(without.inPeriod);
  });

  it('declarations move an entrant between power boards', () => {
    const f = fixture('wac-2015');
    const g = f.logs.find((l) => l.callsign === 'G0TST')!;
    const options = (f.doc.entry as { declarations: { options: string[] }[] }).declarations[0]!.options;
    const other = options.find((o) => o !== g.declarations.power)!;
    const a = scorePlayground(input(f, { logs: [g] }));
    const b = scorePlayground(input(f, { logs: [{ ...g, declarations: { power: other } }] }));
    const boardsOf = (r: typeof a) => r.boards.filter((x) => x.scores.some((s) => s.callsign === 'G0TST')).map((x) => x.id);
    expect(boardsOf(a)).not.toEqual(boardsOf(b));
  });

  it('lists contacts that need a custom value, and a supplied value counts them', () => {
    const f = fixture('wac-2015');
    const g = f.logs.find((l) => l.callsign === 'G0TST')!;
    const bare = { ...g, adif: String(g.adif).replace(/<APP_WA_[A-Z_]+:\d+>[^<]*/gi, '') };
    const r = scorePlayground(input(f, { logs: [bare] }));
    const e = r.entrants[0]!;
    expect(e.needsValue.length).toBeGreaterThan(0);
    const need = e.needsValue[0]!;
    const value = /<APP_WA_COUNTY:\d+>([^<\s]+)/i.exec(String(g.adif))![1]!;
    const filled = scorePlayground(input(f, { logs: [bare], custom: { [`G0TST|${need.fingerprint}`]: { [need.field]: value } } }));
    expect(filled.entrants[0]!.needsValue.length).toBe(e.needsValue.length - 1);
  });

  it('explains a contact per board with the engine', () => {
    const f = wae();
    const r = scorePlayground(input(f));
    const e = r.entrants.find((x) => x.callsign === 'G0TST')!;
    const ex = explain(input(f), 'G0TST', e.contactList[0]!.fingerprint);
    expect(ex.length).toBeGreaterThan(0);
    expect(ex[0]).toMatchObject({ board: expect.any(String), outcome: expect.stringMatching(/counted/), message: expect.any(String) });
  });

  it('refuses an invalid document before reading any log, and returns plain data', () => {
    const f = wae();
    expect(() => scorePlayground(input(f, { document: { schema: 'worked-all/contest@1' }, logs: [{ ...f.logs[0]!, adif: 'not adif <<' }] }))).toThrow(
      /not valid/,
    );
    expect(() => structuredClone(scorePlayground(input(f)))).not.toThrow();
  });
});

describe('011: Bingo and per-period contests in the playground', () => {
  it('a Bingo contest: each entrant has a card from PREVIEW-SEED, and the results say the real cards will differ', () => {
    const f = fixture('bingo-2028');
    const r = scorePlayground(input(f));
    expect(r.notes).toContain(PLAYGROUND_CARDS_NOTE);
    const cc = compileContest(f.doc, refDataOf(input(f)));
    for (const e of r.entrants) expect(e.card!.targets).toEqual(bingoCard(bingoMembers(cc), cc, PREVIEW_SEED, e.callsign));
    // With the fixture's own seed, G0TST's card is the hand-checked one and is a full house.
    const own = scorePlayground(input(f, { cardSeed: f.seed! }));
    expect(own.notes).not.toContain(PLAYGROUND_CARDS_NOTE);
    expect(own.entrants.find((e) => e.callsign === 'G0TST')!.card).toMatchObject({ fullHouse: true });
  });

  it('the per-period preset scores in the playground', () => {
    const r = scorePlayground(input(fixture('monthly-2028')));
    expect(r.boards.find((b) => b.id === 'year')!.standings.map((s) => s.callsign)).toEqual(['G0TST', 'G4AND', 'M0KYB']);
    expect(r.entrants.every((e) => e.card === undefined)).toBe(true);
  });
});

describe('023: secret bonuses in the playground', () => {
  async function secretScrabble() {
    const f = fixture('scrabble-2026');
    const doc = structuredClone(f.doc) as Contest;
    // January's two public bonuses become January's secret ones.
    const isJan = (m: { when: unknown }) => (m.when as { month?: { eq?: number } }).month?.eq === 1;
    const rules = doc.points
      .multipliers!.filter(isJan)
      .map((m) => ({ ...m, label: m.label.replace(/^January: /, ''), description: m.label.replace(/^January: /, '') }));
    doc.points.multipliers = doc.points.multipliers!.filter((m) => !isJan(m));
    const scope = { scope: 'jan', salt: '0123456789abcdef0123456789abcdef', rules };
    doc.secretBonuses = { multipliers: [2, 3], commitments: [{ scope: 'jan', fingerprint: await secretFingerprint('scrabble-2026', scope) }] };
    return { f: { ...f, doc }, scope };
  }
  const janOf = (r: ReturnType<typeof scorePlayground>, call: string) => r.boards.find((b) => b.id === 'jan')!.scores.find((s) => s.callsign === call)?.total;

  it('scores without the secrets (and says so), and with them once pasted', async () => {
    const { f, scope } = await secretScrabble();
    const without = scorePlayground(input(f));
    expect(janOf(without, 'G0TST')).toBe(13);
    expect(without.notes).toContain(PLAYGROUND_NO_SECRETS_NOTE);
    const withSecrets = scorePlayground(input(f, { secrets: [scope] }));
    expect(janOf(withSecrets, 'G0TST')).toBe(39);
    expect(withSecrets.notes).toContain(PLAYGROUND_SECRETS_NOTE);
  });

  it('names the pasted rule in explanations', async () => {
    const { f, scope } = await secretScrabble();
    const r = scorePlayground(input(f, { secrets: [scope] }));
    const k1 = r.entrants.find((e) => e.callsign === 'G0TST')!.contactList.find((c) => c.call === 'K1ABC' && c.qsoAt === Date.UTC(2026, 0, 9, 17, 10) / 1000)!;
    const jan = explain(input(f, { secrets: [scope] }), 'G0TST', k1.fingerprint).find((e) => e.board === 'jan')!;
    expect(jan.message).toContain('× 3 (Friday at five: Friday at five) = 39');
  });
});
