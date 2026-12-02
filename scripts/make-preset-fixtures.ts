/**
 * Writes the hand-designed fixture logs, lists and HAND-COMPUTED expectations for the presets
 * (002 T063–T066). Shipped lists (uk-counties-2015 and others) aren't written: the golden tests
 * use the full files in contests/lists/ (003 T059). Nothing here calls the engine: `expected` values are worked out by hand from
 * the commented logs, and the golden tests check the engine against them.
 *
 *   npx tsx scripts/make-preset-fixtures.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { adif } from '@sdarc/radio-kit/testing';

type Q = [call: string, date: string, time: string, band: string, mode: string, extra?: Record<string, string>];
type S = { total: number; credits: number; entities: number; breakdown: Record<string, number>; reachedAt: number | null };
const t = (y: number, m: number, d: number, h: number) => Date.UTC(y, m - 1, d, h) / 1000;
const zero: S = { total: 0, credits: 0, entities: 0, breakdown: {}, reachedAt: null };

function fixture(id: string, f: { entrants: object[]; lists: object[]; logs: Record<string, Q[]>; expected: object }) {
  const dir = `contests/presets/__fixtures__/${id}`;
  mkdirSync(`${dir}/lists`, { recursive: true });
  writeFileSync(`${dir}/entrants.json`, JSON.stringify(f.entrants, null, 2) + '\n');
  for (const l of f.lists) writeFileSync(`${dir}/lists/${(l as { name: string }).name}.json`, JSON.stringify(l, null, 2) + '\n');
  for (const [station, qsos] of Object.entries(f.logs))
    writeFileSync(
      `${dir}/log-${station}.adi`,
      adif(
        qsos.map(([call, date, time, band, mode, extra]) => ({
          STATION_CALLSIGN: station,
          CALL: call,
          QSO_DATE: date,
          TIME_ON: time,
          BAND: band,
          MODE: mode,
          ...extra,
        })),
        `${id} fixture: ${station}`,
      ),
    );
  writeFileSync(`${dir}/expected.json`, JSON.stringify(f.expected, null, 2) + '\n');
}

// ── Worked All Europe 2027 ────────────────────────────────────────────────────────────────
{
  const G0TST: S = { total: 4, credits: 4, entities: 4, breakdown: { CW: 2, VOICE: 2 }, reachedAt: t(2027, 1, 15, 10) };
  const G4AND: S = { total: 3, credits: 3, entities: 2, breakdown: { CW: 1, DATA: 1, VOICE: 1 }, reachedAt: t(2027, 2, 2, 10) };
  fixture('wae-2027', {
    entrants: [
      { callsign: 'G0TST', group: 'SWINDON' },
      { callsign: 'G4AND', group: 'ANDOVER' },
      { callsign: 'DL9XX' }, // on no list: not eligible, so on no table
    ],
    lists: [
      { name: 'members', version: 'fixture-1', entries: [{ value: 'G0TST', group: 'SWINDON' }] },
      { name: 'invited', version: 'fixture-1', entries: [{ value: 'G4AND', group: 'ANDOVER' }] },
    ],
    logs: {
      G0TST: [
        ['DL1ABC', '20270110', '1000', '20m', 'CW'], //                                   DL · 20m · CW
        ['IT9ABC', '20270111', '1000', '20m', 'CW'], //                                   Sicily (CQ/WAE-only, D9) · 20m · CW
        ['MW0ABC', '20270112', '1000', '2m', 'DIGITALVOICE', { SUBMODE: 'DMR' }], //      Wales · 2m · Voice (D10)
        ['UA9ABC', '20270113', '1000', '20m', 'CW'], //                                   Asia: not counted
        ['DL2XYZ', '20270114', '1000', '20m', 'CW'], //                                   duplicate
        ['PA0ABC', '20270115', '1000', '2m', 'FM', { PROP_MODE: 'RPT' }], //              Netherlands · 2m · Voice (repeaters OK)
        ['OK1ABC', '20270116', '1000', '10m', 'SSB', { STATION_CALLSIGN: 'G8SRC', OPERATOR: 'G0TST' }], // G8SRC excluded
      ],
      G4AND: [
        ['F5ABC', '20270201', '1000', '40m', 'CW'], //                                    France · 40m · CW
        ['F5ABC', '20270201', '1100', '40m', 'FT8'], //                                   France · 40m · Data
        ['GM3ZET', '20270202', '1000', '2m', 'FM'], //                                    Shetland · 2m · Voice
      ],
      DL9XX: [['G4ABC', '20270301', '1000', '20m', 'CW']],
    },
    expected: {
      boards: { overall: { G0TST, G4AND }, swindon: { G0TST }, andover: { G4AND } },
      standings: {
        overall: [
          ['G0TST', 1],
          ['G4AND', 2],
        ],
        swindon: [['G0TST', 1]],
        andover: [['G4AND', 1]],
      },
      awards: [
        ['winner', 1, 'G0TST'],
        ['swindon-winner', 1, 'G0TST'],
        ['andover-winner', 1, 'G4AND'],
      ],
    },
  });
}

// ── Worked All Europe 2025 ────────────────────────────────────────────────────────────────
{
  const M0KYB: S = { total: 4, credits: 4, entities: 3, breakdown: { CW: 1, DATA: 1, VOICE: 2 }, reachedAt: t(2025, 3, 3, 10) };
  fixture('wae-2025', {
    entrants: [{ callsign: 'M0KYB' }],
    lists: [],
    logs: {
      M0KYB: [
        ['DL1ABC', '20250301', '1000', '20m', 'CW'], //                 DL · 20m · CW
        ['DL1ABC', '20250301', '1005', '20m', 'FT8'], //                DL · 20m · Data
        ['EA3XYZ', '20250302', '1000', '20m', 'SSB'], //                Spain · 20m · Voice
        ['MW0ABC', '20250303', '1000', '2m', 'DMR'], //                 Wales · 2m · Voice (today's grouping, D11)
        ['DL1ABC', '20241231', '2300', '20m', 'CW'], //                 before the start
      ],
    },
    expected: { boards: { overall: { M0KYB } }, standings: { overall: [['M0KYB', 1]] }, awards: [] },
  });
}

// ── Worked All Members 2022 ───────────────────────────────────────────────────────────────
{
  const combos = ['hf', 'vhf', 'uhf', 'shf'].flatMap((b) => ['ssb', 'cw', 'fm', 'data'].map((m) => `${b}-${m}`));
  const G0TST: S = {
    total: 7,
    credits: 7,
    entities: 3,
    breakdown: { 'HF · SSB': 1, 'UHF · FM': 1, 'VHF · FM': 4, 'VHF · SSB': 1 },
    reachedAt: t(2022, 8, 1, 10),
  };
  const M0KYB: S = { total: 1, credits: 1, entities: 1, breakdown: { 'VHF · FM': 1 }, reachedAt: t(2022, 2, 1, 10) };
  const one = (reachedAt: number): S => ({ total: 1, credits: 1, entities: 1, breakdown: {}, reachedAt });
  const boards: Record<string, Record<string, S>> = { overall: { G0TST, M0KYB } };
  const standings: Record<string, [string, number][]> = {
    overall: [
      ['G0TST', 1],
      ['M0KYB', 2],
    ],
  };
  for (const c of combos) {
    boards[c] = { G0TST: zero, M0KYB: zero };
    standings[c] = [
      ['G0TST', 1],
      ['M0KYB', 1],
    ];
  }
  boards['vhf-fm'] = { G0TST: { total: 4, credits: 4, entities: 2, breakdown: {}, reachedAt: t(2022, 7, 1, 10) }, M0KYB: one(t(2022, 2, 1, 10)) };
  boards['vhf-ssb'] = { G0TST: one(t(2022, 3, 1, 11)), M0KYB: zero };
  boards['hf-ssb'] = { G0TST: one(t(2022, 3, 3, 10)), M0KYB: zero };
  boards['uhf-fm'] = { G0TST: one(t(2022, 8, 1, 10)), M0KYB: zero };
  for (const c of ['vhf-fm', 'vhf-ssb', 'hf-ssb', 'uhf-fm'])
    standings[c] = [
      ['G0TST', 1],
      ['M0KYB', 2],
    ];
  fixture('wam-2022', {
    entrants: [
      { callsign: 'G0TST', group: 'SWINDON' },
      { callsign: 'M0KYB', group: 'SWINDON' },
    ],
    lists: [
      {
        name: 'members',
        version: 'fixture-1',
        entries: [
          { value: 'G0TST', group: 'SWINDON' },
          { value: 'M0KYB', group: 'SWINDON' },
          { value: 'M1DST', group: 'SWINDON' },
          { value: 'G4OED', group: 'SWINDON' },
          { value: '2E0LMI', group: 'SWINDON', validFrom: t(2022, 6, 1, 0) }, // joined in June
        ],
      },
      { name: 'invited', version: 'fixture-1', entries: [] },
    ],
    logs: {
      G0TST: [
        ['M1DST', '20220301', '1000', '2m', 'FM'], //            M1DST · FM · VHF · 1 March
        ['M1DST', '20220301', '1100', '2m', 'SSB'], //           M1DST · SSB · VHF · 1 March
        ['M1DST', '20220302', '1000', '2m', 'FM'], //            M1DST · FM · VHF · 2 March (a new day)
        ['M1DST/P', '20220301', '1200', '2m', 'FM'], //          duplicate of the first (suffix ignored)
        ['MW1DST', '20220301', '1300', '2m', 'FM'], //           regional variant: not the member
        ['F/M1DST', '20220303', '1000', '20m', 'SSB'], //        M1DST · SSB · HF · 3 March (foreign prefix ignored)
        ['M1N', '20220303', '1100', '20m', 'CW'], //             short contest call: not a member
        ['2E0LMI', '20220304', '1000', '2m', 'FM'], //           not a member yet (joined in June)
        ['2E0LMI', '20220701', '1000', '2m', 'FM'], //           2E0LMI · FM · VHF · 1 July
        ['G4OED', '20220801', '1000', '70cm', 'FM'], //          G4OED · FM · UHF · 1 August (last credit)
        ['M1DST', '20220401', '1000', '2m', 'FM'], //            1 April: same day-of-month as 1 March, still a new day
      ],
      M0KYB: [['G4OED', '20220201', '1000', '2m', 'FM']], //     G4OED · FM · VHF · 1 February
    },
    expected: { boards, standings, awards: [['winner', 1, 'G0TST']] },
  });
}

// ── Worked All Squares 2023 ───────────────────────────────────────────────────────────────
{
  const G0TST: S = { total: 2, credits: 2, entities: 2, breakdown: {}, reachedAt: t(2023, 3, 2, 10) };
  const G4AND: S = { total: 3, credits: 3, entities: 3, breakdown: {}, reachedAt: t(2023, 4, 2, 10) };
  fixture('was-2023', {
    entrants: [
      { callsign: 'G0TST', group: 'SWINDON' },
      { callsign: 'G4AND', group: 'ANDOVER' },
    ],
    lists: [
      { name: 'members', version: 'fixture-1', entries: [{ value: 'G0TST', group: 'SWINDON' }] },
      { name: 'invited', version: 'fixture-1', entries: [{ value: 'G4AND', group: 'ANDOVER' }] },
    ],
    logs: {
      G0TST: [
        ['G4ABC', '20230301', '1000', '20m', 'SSB', { GRIDSQUARE: 'IO91' }], //   IO91
        ['DL1ABC', '20230302', '1000', '20m', 'CW', { GRIDSQUARE: 'JO62QM' }], // JO62
        ['G4XYZ', '20230303', '1000', '2m', 'FM', { GRIDSQUARE: 'IO91' }], //     duplicate square
        ['F5ABC', '20230304', '1000', '40m', 'CW'], //                             no locator: not counted
        ['EI2ABC', '20230228', '1000', '20m', 'CW', { GRIDSQUARE: 'IO63' }], //   before the start
      ],
      G4AND: [
        ['PA0ABC', '20230401', '1000', '2m', 'FM', { GRIDSQUARE: 'JO22' }],
        ['ON4ABC', '20230401', '1100', '2m', 'FM', { GRIDSQUARE: 'JO20' }],
        ['OE1ABC', '20230402', '1000', '20m', 'CW', { GRIDSQUARE: 'JN78' }],
      ],
    },
    expected: {
      boards: { overall: { G0TST, G4AND }, swindon: { G0TST }, andover: { G4AND } },
      standings: {
        overall: [
          ['G4AND', 1],
          ['G0TST', 2],
        ],
        swindon: [['G0TST', 1]],
        andover: [['G4AND', 1]],
      },
      awards: [
        ['winner', 1, 'G4AND'],
        ['swindon-winner', 1, 'G0TST'],
        ['andover-winner', 1, 'G4AND'],
      ],
    },
  });
}

// ── Shared helpers for the power-category schemes ──────────────────────────────────────────
const POWERS = ['10w', '50w', '100w', '400w'];
const one = (total: number, reachedAt: number, entities = total, credits = total): S => ({ total, credits, entities, breakdown: {}, reachedAt });
/** Every board of a power × (year + periods) scheme, empty unless given. */
function powerBoards(given: Record<string, Record<string, S>>, periods = ['p1', 'p2', 'p3']) {
  const boards: Record<string, Record<string, S>> = {};
  for (const pw of POWERS) for (const b of ['year', ...periods]) boards[`${pw}-${b}`] = given[`${pw}-${b}`] ?? {};
  return boards;
}
const standingsOf = (boards: Record<string, Record<string, S>>, order: Record<string, [string, number][]>) =>
  Object.fromEntries(Object.keys(boards).map((b) => [b, order[b] ?? []]));
const notAwarded = (ids: string[]) => ids.map((id) => [id, 1, null]);

// ── Worked All Counties 2015 ───────────────────────────────────────────────────────────────
{
  const boards = powerBoards({
    '10w-year': { G0TST: one(3, t(2015, 8, 12, 10)), M0KYB: one(3, t(2015, 2, 7, 10)) },
    '10w-p1': { G0TST: one(2, t(2015, 3, 10, 10)), M0KYB: one(3, t(2015, 2, 7, 10)) },
    '10w-p2': { G0TST: one(1, t(2015, 5, 10, 10)), M0KYB: zero },
    '10w-p3': { G0TST: one(1, t(2015, 8, 12, 10)), M0KYB: zero },
  });
  const order = {
    '10w-year': [
      ['M0KYB', 1],
      ['G0TST', 2],
    ],
    '10w-p1': [
      ['M0KYB', 1],
      ['G0TST', 2],
    ],
    '10w-p2': [
      ['G0TST', 1],
      ['M0KYB', 2],
    ],
    '10w-p3': [
      ['G0TST', 1],
      ['M0KYB', 2],
    ],
  } as Record<string, [string, number][]>;
  fixture('wac-2015', {
    entrants: [
      { callsign: 'G0TST', declarations: { power: '10W' } },
      { callsign: 'M0KYB', declarations: { power: '10W' } },
    ],
    lists: [{ name: 'members', version: 'fixture-1', entries: [{ value: 'G0TST' }, { value: 'M0KYB' }] }],
    logs: {
      G0TST: [
        ['G4ABC', '20150210', '1000', '20m', 'SSB', { APP_WA_COUNTY: 'Wiltshire' }], //     year · P1
        ['G4XYZ', '20150310', '1000', '20m', 'SSB', { APP_WA_COUNTY: 'Berkshire' }], //     year · P1
        ['G3AAA', '20150510', '1000', '40m', 'CW', { APP_WA_COUNTY: 'Wiltshire' }], //      P2 only (year: already)
        ['G3BBB', '20150810', '1000', '2m', 'FM', { APP_WA_COUNTY: 'Oxfordshire', PROP_MODE: 'RPT' }], // repeater: not counted
        ['G3CCC', '20150811', '1000', '2m', 'FM', { APP_WA_COUNTY: 'Narnia' }], //           not a county on the form
        ['G3DDD', '20150812', '1000', '2m', 'FM', { APP_WA_COUNTY: 'Hampshire' }], //       year · P3
      ],
      M0KYB: [
        ['G4ABC', '20150205', '1000', '20m', 'SSB', { APP_WA_COUNTY: 'Wiltshire' }],
        ['G4XYZ', '20150206', '1000', '20m', 'SSB', { APP_WA_COUNTY: 'Berkshire' }],
        ['G4QQQ', '20150207', '1000', '20m', 'SSB', { APP_WA_COUNTY: 'Oxfordshire' }],
      ],
    },
    expected: {
      boards,
      standings: standingsOf(boards, order),
      // One award per entrant, in document order: 10W year → M0KYB; 10W P1 → G0TST (M0KYB already holds one);
      // 10W P2/P3: G0TST already holds one and M0KYB scored 0 there, so not awarded. Other categories: no entrants.
      awards: [
        ['10w-year', 1, 'M0KYB'],
        ['10w-p1', 1, 'G0TST'],
        ['10w-p2', 1, null],
        ['10w-p3', 1, null],
        ...notAwarded(['50w', '100w', '400w'].flatMap((pw) => ['year', 'p1', 'p2', 'p3'].map((b) => `${pw}-${b}`))),
      ],
    },
  });
}

// ── Worked All Postcodes 2017 ──────────────────────────────────────────────────────────────
{
  const boards = powerBoards({
    '100w-year': { G0TST: one(2, t(2017, 9, 5, 10)) },
    '100w-p1': { G0TST: one(1, t(2017, 3, 5, 10)) },
    '100w-p2': { G0TST: one(1, t(2017, 6, 5, 10)) },
    '100w-p3': { G0TST: one(1, t(2017, 9, 5, 10)) },
  });
  fixture('wapc-2017', {
    entrants: [{ callsign: 'G0TST', declarations: { power: '100W' } }],
    lists: [{ name: 'members', version: 'fixture-1', entries: [{ value: 'G0TST' }] }],
    logs: {
      G0TST: [
        ['G4ABC', '20170305', '1000', '20m', 'SSB', { APP_WA_POSTCODE: 'SN' }], //  year · P1
        ['G4DEF', '20170605', '1000', '20m', 'SSB', { APP_WA_POSTCODE: 'SN' }], //  P2 only
        ['G4GHI', '20170905', '1000', '20m', 'SSB', { APP_WA_POSTCODE: 'OX' }], //  year · P3
        ['G4JKL', '20170906', '1000', '20m', 'SSB', { APP_WA_POSTCODE: 'RG', STATION_CALLSIGN: 'M1T', OPERATOR: 'G0TST' }], // no SCCs
      ],
    },
    expected: {
      boards,
      standings: standingsOf(boards, { '100w-year': [['G0TST', 1]], '100w-p1': [['G0TST', 1]], '100w-p2': [['G0TST', 1]], '100w-p3': [['G0TST', 1]] }),
      awards: POWERS.flatMap((pw) => ['year', 'p1', 'p2', 'p3'].map((b) => [`${pw}-${b}`, 1, pw === '100w' && b === 'year' ? 'G0TST' : null])),
    },
  });
}

// ── Worked All UK/EI Locators 2016 ─────────────────────────────────────────────────────────
{
  const boards = powerBoards({
    '50w-year': { G0TST: one(2, t(2016, 8, 10, 10)) },
    '50w-p1': { G0TST: one(1, t(2016, 2, 10, 10)) },
    '50w-p2': { G0TST: one(1, t(2016, 5, 10, 10)) },
    '50w-p3': { G0TST: one(1, t(2016, 8, 10, 10)) },
  });
  fixture('ukei-2016', {
    entrants: [{ callsign: 'G0TST', declarations: { power: '50W' } }],
    lists: [{ name: 'members', version: 'fixture-1', entries: [{ value: 'G0TST' }] }],
    logs: {
      G0TST: [
        ['G4ABC', '20160210', '1000', '20m', 'SSB', { GRIDSQUARE: 'IO91' }], //            year · P1
        ['G4DEF', '20160510', '1000', '20m', 'SSB', { GRIDSQUARE: 'IO91' }], //            P2 only
        ['GJ4ABC', '20160810', '1000', '20m', 'SSB', { GRIDSQUARE: 'IN89' }], //           Jersey: year · P3
        ['G4XYZ', '20160811', '1000', '2m', 'FM', { GRIDSQUARE: 'IO81', PROP_MODE: 'RPT' }], // repeater: not counted
      ],
    },
    expected: {
      boards,
      standings: standingsOf(boards, { '50w-year': [['G0TST', 1]], '50w-p1': [['G0TST', 1]], '50w-p2': [['G0TST', 1]], '50w-p3': [['G0TST', 1]] }),
      awards: POWERS.flatMap((pw) => ['year', 'p1', 'p2', 'p3'].map((b) => [`${pw}-${b}`, 1, pw === '50w' && b === 'year' ? 'G0TST' : null])),
    },
  });
}

// ── Worked All UK/EI Locators 2018 ─────────────────────────────────────────────────────────
fixture('ukei-2018', {
  entrants: [{ callsign: 'G0TST' }, { callsign: 'M0KYB' }],
  lists: [{ name: 'members', version: 'fixture-1', entries: [{ value: 'G0TST' }, { value: 'M0KYB' }] }],
  logs: {
    G0TST: [
      ['G4ABC', '20180210', '1000', '40m', 'CW', { GRIDSQUARE: 'IO91' }], //   P1
      ['G4ABC', '20180211', '1000', '2m', 'FM', { GRIDSQUARE: 'IO91' }], //    2m in Period 1: not counted
      ['G4DEF', '20180610', '1000', '2m', 'FM', { GRIDSQUARE: 'IO81' }], //    P2
      ['G4GHI', '20180611', '1000', '2m', 'FM', { GRIDSQUARE: 'IO91' }], //    P2 (counts again in a new period)
      ['EI2ABC', '20180910', '1000', '20m', 'SSB', { GRIDSQUARE: 'IO63' }], // P3
      ['DL1ABC', '20180911', '1000', '20m', 'SSB', { GRIDSQUARE: 'JO62' }], // not a UK/EI square
    ],
    M0KYB: [
      ['G4XYZ', '20180301', '1000', '80m', 'SSB', { GRIDSQUARE: 'IO92' }],
      ['G4QQQ', '20180302', '1000', '80m', 'SSB', { GRIDSQUARE: 'JO01' }],
    ],
  },
  expected: {
    boards: {
      p1: { G0TST: one(1, t(2018, 2, 10, 10)), M0KYB: one(2, t(2018, 3, 2, 10)) },
      p2: { G0TST: one(2, t(2018, 6, 11, 10)), M0KYB: zero },
      p3: { G0TST: one(1, t(2018, 9, 10, 10)), M0KYB: zero },
    },
    standings: {
      p1: [
        ['M0KYB', 1],
        ['G0TST', 2],
      ],
      p2: [
        ['G0TST', 1],
        ['M0KYB', 2],
      ],
      p3: [
        ['G0TST', 1],
        ['M0KYB', 2],
      ],
    },
    awards: [
      ['p1', 1, 'M0KYB'],
      ['p1', 2, 'G0TST'],
      ['p1', 3, null],
      ['p2', 1, 'G0TST'],
      ['p2', 2, null],
      ['p2', 3, null],
      ['p3', 1, 'G0TST'],
      ['p3', 2, null],
      ['p3', 3, null],
    ],
  },
});

// ── Worked All Prefixes 2019 ───────────────────────────────────────────────────────────────
fixture('wap-2019', {
  entrants: [{ callsign: 'G0TST', declarations: { power: '100W' } }, { callsign: 'M0KYB' }],
  lists: [{ name: 'members', version: 'fixture-1', entries: [{ value: 'G0TST' }, { value: 'M0KYB' }] }],
  logs: {
    G0TST: [
      ['PA0ABC', '20190301', '1000', '20m', 'CW'], //               P (CW/Phone)
      ['PY2XYZ', '20190302', '1000', '20m', 'SSB'], //              P again: already counted
      ['P29AB', '20190303', '1000', '20m', 'CW'], //                P again: already counted
      ['G4ABC', '20190304', '1000', '20m', 'FT8'], //               G (MGM)
      ['2E0ABC', '20190305', '1000', '2m', 'FM', { PROP_MODE: 'RPT' }], // repeater: not counted
    ],
    M0KYB: [
      ['DL1ABC', '20190401', '1000', '20m', 'FT8'], //              D (MGM)
      ['F5ABC', '20190402', '1000', '20m', 'FT8'], //               F
      ['9A2AA', '20190403', '1000', '20m', 'FT8'], //               9
    ],
  },
  expected: {
    boards: {
      'cw-phone-10w': {},
      'cw-phone-50w': {},
      'cw-phone-100w': { G0TST: one(1, t(2019, 3, 1, 10)) },
      'cw-phone-400w': {},
      mgm: { G0TST: one(1, t(2019, 3, 4, 10)), M0KYB: one(3, t(2019, 4, 3, 10)) },
    },
    standings: {
      'cw-phone-10w': [],
      'cw-phone-50w': [],
      'cw-phone-100w': [['G0TST', 1]],
      'cw-phone-400w': [],
      mgm: [
        ['M0KYB', 1],
        ['G0TST', 2],
      ],
    },
    awards: [
      ['cw-phone-10w', 1, null],
      ['cw-phone-50w', 1, null],
      ['cw-phone-100w', 1, 'G0TST'],
      ['cw-phone-400w', 1, null],
      ['mgm', 1, 'M0KYB'],
    ],
  },
});

// ── Worked All Prefixes 2020 ───────────────────────────────────────────────────────────────
fixture('wap-2020', {
  entrants: [{ callsign: 'G0TST', declarations: { power: '10W' } }],
  lists: [{ name: 'members', version: 'fixture-1', entries: [{ value: 'G0TST' }] }],
  logs: {
    G0TST: [
      ['PA0ABC', '20200301', '1000', '20m', 'CW'], //               PA0 (CW/Phone)
      ['PA0XYZ', '20200302', '1000', '40m', 'SSB'], //              PA0 again: already counted
      ['PA3ABC', '20200303', '1000', '2m', 'FM', { PROP_MODE: 'RPT' }], // PA3 (Assisted only)
      ['G4ABC', '20200304', '1000', '20m', 'FT8'], //               G4 (MGM)
    ],
  },
  expected: {
    boards: {
      'cw-phone-10w': { G0TST: one(1, t(2020, 3, 1, 10)) },
      'cw-phone-50w': {},
      'cw-phone-100w': {},
      'cw-phone-400w': {},
      mgm: { G0TST: one(1, t(2020, 3, 4, 10)) },
      assisted: { G0TST: one(1, t(2020, 3, 3, 10)) },
    },
    standings: { 'cw-phone-10w': [['G0TST', 1]], 'cw-phone-50w': [], 'cw-phone-100w': [], 'cw-phone-400w': [], mgm: [['G0TST', 1]], assisted: [['G0TST', 1]] },
    awards: [
      ['cw-phone-10w', 1, 'G0TST'],
      ['cw-phone-50w', 1, null],
      ['cw-phone-100w', 1, null],
      ['cw-phone-400w', 1, null],
      ['mgm', 1, 'G0TST'],
      ['assisted', 1, 'G0TST'],
    ],
  },
});

// ── Worked All Europe 2021 ─────────────────────────────────────────────────────────────────
fixture('wae-2021', {
  entrants: [{ callsign: 'G0TST', declarations: { power: '400W' } }],
  lists: [{ name: 'members', version: 'fixture-1', entries: [{ value: 'G0TST' }] }],
  logs: {
    G0TST: [
      ['DL1ABC', '20210401', '1000', '20m', 'CW'], //               Germany (CW/Phone)
      ['IT9ABC', '20210402', '1000', '20m', 'SSB'], //              Sicily (CW/Phone; country file, D11)
      ['F5ABC', '20210403', '1000', '2m', 'FM', { PROP_MODE: 'ECH' }], // EchoLink: Assisted only
      ['OE1ABC', '20210404', '1000', '20m', 'FT8'], //              Austria (MGM)
      ['DL1ABC', '20210331', '1000', '20m', 'CW'], //               before the start
    ],
  },
  expected: {
    boards: {
      'cw-phone-10w': {},
      'cw-phone-50w': {},
      'cw-phone-100w': {},
      'cw-phone-400w': { G0TST: one(2, t(2021, 4, 2, 10)) },
      mgm: { G0TST: one(1, t(2021, 4, 4, 10)) },
      assisted: { G0TST: one(1, t(2021, 4, 3, 10)) },
    },
    standings: { 'cw-phone-10w': [], 'cw-phone-50w': [], 'cw-phone-100w': [], 'cw-phone-400w': [['G0TST', 1]], mgm: [['G0TST', 1]], assisted: [['G0TST', 1]] },
    awards: [
      ['cw-phone-10w', 1, null],
      ['cw-phone-50w', 1, null],
      ['cw-phone-100w', 1, null],
      ['cw-phone-400w', 1, 'G0TST'],
      ['mgm', 1, 'G0TST'],
      ['assisted', 1, 'G0TST'],
    ],
  },
});

// ── Worked All Members 2016 ────────────────────────────────────────────────────────────────
fixture('wam-2016', {
  entrants: [{ callsign: 'G0TST' }, { callsign: 'M0KYB' }],
  lists: [{ name: 'members', version: 'fixture-1', entries: ['G0TST', 'M0KYB', 'M1DST', 'G4OED'].map((value) => ({ value })) }],
  logs: {
    G0TST: [
      ['M1DST', '20160601', '1000', '2m', 'FM'], //                   phone simplex
      ['M1DST', '20160602', '1000', '2m', 'FM', { PROP_MODE: 'RPT' }], // phone via repeater: a different category
      ['M1DST', '20160603', '1000', '2m', 'FM'], //                   already counted
      ['G4OED', '20160604', '1000', '2m', 'CW'], //                   CW
      ['G8SRC', '20160605', '1000', '70cm', 'FM'], //                 club station: 2 points, phone simplex
      ['M1DST', '20160606', '1000', '20m', 'SSB'], //                 20m isn't a scheme band
      ['M0KYB', '20160607', '1000', '6m', 'RTTY'], //                 data
      ['DL1ABC', '20160608', '1000', '2m', 'FM'], //                  not a member
      ['M1DST', '20160531', '1000', '2m', 'FM'], //                   before the start
    ],
    M0KYB: [
      ['G0TST', '20160701', '1000', '2m', 'SSB'], //                  phone simplex
      ['M1DST', '20160702', '1000', '2m', 'CW'], //                   CW
      ['G4OED', '20160703', '1000', '2m', 'CW'], //                   CW
    ],
  },
  expected: {
    boards: {
      overall: { G0TST: { total: 6, credits: 5, entities: 4, breakdown: {}, reachedAt: t(2016, 6, 7, 10) }, M0KYB: one(3, t(2016, 7, 3, 10)) },
      'phone-simplex': { G0TST: { total: 3, credits: 2, entities: 2, breakdown: {}, reachedAt: t(2016, 6, 5, 10) }, M0KYB: one(1, t(2016, 7, 1, 10)) },
      'phone-repeater': { G0TST: one(1, t(2016, 6, 2, 10)), M0KYB: zero },
      cw: { G0TST: one(1, t(2016, 6, 4, 10)), M0KYB: one(2, t(2016, 7, 3, 10)) },
      data: { G0TST: one(1, t(2016, 6, 7, 10)), M0KYB: zero },
    },
    standings: {
      overall: [
        ['G0TST', 1],
        ['M0KYB', 2],
      ],
      'phone-simplex': [
        ['G0TST', 1],
        ['M0KYB', 2],
      ],
      'phone-repeater': [
        ['G0TST', 1],
        ['M0KYB', 2],
      ],
      cw: [
        ['M0KYB', 1],
        ['G0TST', 2],
      ],
      data: [
        ['G0TST', 1],
        ['M0KYB', 2],
      ],
    },
    // One award each: simplex → G0TST; repeater: G0TST already holds one, M0KYB scored 0; CW → M0KYB; data: as repeater.
    awards: [
      ['phone-simplex', 1, 'G0TST'],
      ['phone-repeater', 1, null],
      ['cw', 1, 'M0KYB'],
      ['data', 1, null],
    ],
  },
});

// ── Worked All Parishes 2023 ───────────────────────────────────────────────────────────────
fixture('wapa-2023', {
  entrants: [{ callsign: 'G0TST' }],
  lists: [
    { name: 'members', version: 'fixture-1', entries: [{ value: 'G0TST' }] },
    { name: 'invited', version: 'fixture-1', entries: [] },
  ],
  logs: {
    G0TST: [
      ['G4AAA', '20230301', '1000', '2m', 'FM', { APP_WA_PARISH: 'West Swindon', PROP_MODE: 'RPT' }], //        repeater: 1
      ['G4BBB', '20230302', '1000', '2m', 'FM', { APP_WA_PARISH: 'West Swindon' }], //                          direct: 3
      ['G4CCC', '20230303', '1000', '2m', 'FM', { APP_WA_PARISH: 'West Swindon' }], //                          direct: 3
      ['G4DDD', '20230304', '1000', '2m', 'FM', { APP_WA_PARISH: 'West Swindon', PROP_MODE: 'RPT' }], //        repeater: 1
      ['G4EEE', '20230305', '1000', '2m', 'FM', { APP_WA_PARISH: 'West Swindon', APP_WA_ACTIVATION: 'yes' }], // activation: 10
      //                                         West Swindon in March now has 5 credits: (1+3+3+1+10) × 10 = 180
      ['G4AAA', '20230306', '1000', '2m', 'FM', { APP_WA_PARISH: 'West Swindon' }], //                          same station, parish, month: 0
      ['G4AAA', '20230401', '1000', '2m', 'FM', { APP_WA_PARISH: 'West Swindon' }], //                          April: a new month, 3
      ['G4FFF', '20230307', '1000', '2m', 'FM', { APP_WA_PARISH: 'Highworth' }], //                        Highworth: 3
      ['G4GGG', '20230308', '1000', '2m', 'FM', { APP_WA_PARISH: 'Narnia' }], //                           not a parish on the list
      ['G4HHH', '20230309', '1000', '2m', 'FM'], //                                                       no parish given
    ],
  },
  expected: {
    boards: { overall: { G0TST: { total: 186, credits: 7, entities: 2, breakdown: {}, reachedAt: t(2023, 4, 1, 10) } } },
    standings: { overall: [['G0TST', 1]] },
    awards: [],
  },
});

console.log('preset fixtures written');
