/**
 * Writes the hand-designed fixture logs, lists and HAND-COMPUTED expectations for the presets
 * (002 T063–T066). Nothing here calls the engine: `expected` values are worked out by hand from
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
        qsos.map(([call, date, time, band, mode, extra]) => ({ STATION_CALLSIGN: station, CALL: call, QSO_DATE: date, TIME_ON: time, BAND: band, MODE: mode, ...extra })),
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
      standings: { overall: [['G0TST', 1], ['G4AND', 2]], swindon: [['G0TST', 1]], andover: [['G4AND', 1]] },
      awards: [['winner', 1, 'G0TST'], ['swindon-winner', 1, 'G0TST'], ['andover-winner', 1, 'G4AND']],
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
  const standings: Record<string, [string, number][]> = { overall: [['G0TST', 1], ['M0KYB', 2]] };
  for (const c of combos) {
    boards[c] = { G0TST: zero, M0KYB: zero };
    standings[c] = [['G0TST', 1], ['M0KYB', 1]];
  }
  boards['vhf-fm'] = { G0TST: { total: 4, credits: 4, entities: 2, breakdown: {}, reachedAt: t(2022, 7, 1, 10) }, M0KYB: one(t(2022, 2, 1, 10)) };
  boards['vhf-ssb'] = { G0TST: one(t(2022, 3, 1, 11)), M0KYB: zero };
  boards['hf-ssb'] = { G0TST: one(t(2022, 3, 3, 10)), M0KYB: zero };
  boards['uhf-fm'] = { G0TST: one(t(2022, 8, 1, 10)), M0KYB: zero };
  for (const c of ['vhf-fm', 'vhf-ssb', 'hf-ssb', 'uhf-fm']) standings[c] = [['G0TST', 1], ['M0KYB', 2]];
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
      standings: { overall: [['G4AND', 1], ['G0TST', 2]], swindon: [['G0TST', 1]], andover: [['G4AND', 1]] },
      awards: [['winner', 1, 'G4AND'], ['swindon-winner', 1, 'G0TST'], ['andover-winner', 1, 'G4AND']],
    },
  });
}

console.log('preset fixtures written');
