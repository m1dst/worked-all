/**
 * Writes the historical preset documents that share a shape (002 T067–T075). Hand-tuned values
 * per scheme; the shapes are generated so that 16-table schemes stay consistent. Run:
 *
 *   npx tsx scripts/make-presets.ts
 */
import { writeFileSync } from 'node:fs';

const POWERS = ['10W', '50W', '100W', '400W'];
const DIRECT_ONLY = { exclude: ['RPT', 'SAT', 'INTERNET', 'ECH', 'IRL'] };
const ASSISTED = ['RPT', 'SAT', 'INTERNET', 'ECH', 'IRL'];
const MEMBERS_ONLY = { callsign: { inList: 'members' } };
const write = (doc: Record<string, unknown>) =>
  writeFileSync(
    `contests/presets/${doc.id}.json`,
    JSON.stringify({ $schema: '../schema/contest@1.schema.json', schema: 'worked-all/contest@1', ...doc }, null, 2) + '\n',
  );

/** Power category × (whole year + each period), one award each, nobody winning twice (2015, 2016, 2017). */
function powerPeriods(o: {
  id: string;
  title: string;
  tagline: string;
  start: string;
  end: string;
  uploadsCloseAt: string;
  segments: Array<{ id: string; title: string; start: string; end: string; uploadsCloseAt: string }>;
  entity: Record<string, unknown>;
  customFields?: unknown[];
  operatorCredit: boolean;
  aim: string;
  notes: string[];
  interpretations: string[];
}) {
  const boards = POWERS.flatMap((pw) => [
    { id: `${pw.toLowerCase()}-year`, title: `${pw} whole year`, entrants: { 'declaration.power': { eq: pw } }, countOncePer: ['entity'] },
    ...o.segments.map((s) => ({ id: `${pw.toLowerCase()}-${s.id}`, title: `${pw} ${s.title}`, entrants: { 'declaration.power': { eq: pw } }, segment: s.id })),
  ]);
  write({
    id: o.id,
    title: o.title,
    tagline: o.tagline,
    period: { start: o.start, end: o.end, uploadsCloseAt: o.uploadsCloseAt, segments: o.segments },
    entry: { entrants: MEMBERS_ONLY, declarations: [{ id: 'power', label: 'Power category', options: POWERS, lock: 'on-first-upload' }] },
    contacts: { bands: 'all', modes: 'all', propagation: DIRECT_ONLY, station: { operatorCredit: o.operatorCredit } },
    ...(o.customFields ? { customFields: o.customFields } : {}),
    entity: o.entity,
    countOncePer: ['entity', 'segment'],
    points: { value: 1 },
    aggregate: { kind: 'sum' },
    leaderboards: boards,
    awards: boards.map((b) => ({ id: b.id, title: b.title, leaderboard: b.id, places: 1 })),
    awardPolicy: { oneAwardPerEntrant: true },
    text: { aim: o.aim, notes: o.notes, interpretations: o.interpretations },
  });
}

/** CW/Phone (by power), MGM and optionally Assisted award families (2019, 2020, 2021). */
function awardFamilies(o: {
  id: string;
  title: string;
  tagline: string;
  start: string;
  end: string;
  entity: Record<string, unknown>;
  assisted: boolean;
  aim: string;
  notes: string[];
  interpretations: string[];
}) {
  const rf = o.assisted ? { propagation: { exclude: ASSISTED } } : {};
  const boards = [
    ...POWERS.map((pw) => ({
      id: `cw-phone-${pw.toLowerCase()}`,
      title: `CW/Phone ${pw}`,
      entrants: { 'declaration.power': { eq: pw } },
      contacts: { ...rf, where: { modeGroup: { in: ['CW', 'VOICE'] } } },
    })),
    { id: 'mgm', title: 'MGM (data modes)', contacts: { ...rf, where: { modeGroup: { eq: 'DATA' } } } },
    ...(o.assisted ? [{ id: 'assisted', title: 'Assisted', contacts: { propagation: { only: ASSISTED } } }] : []),
  ];
  write({
    id: o.id,
    title: o.title,
    tagline: o.tagline,
    period: { start: o.start, end: o.end, uploadsCloseAt: o.end.replace(/-01T/, '-05T') },
    entry: { entrants: MEMBERS_ONLY, declarations: [{ id: 'power', label: 'CW/Phone power category', options: POWERS, lock: 'on-first-upload' }] },
    contacts: {
      bands: 'all',
      modes: 'all',
      ...(o.assisted ? {} : { propagation: { exclude: ['RPT', 'SAT', 'INTERNET', 'ECH', 'IRL'] } }),
      station: { operatorCredit: true },
    },
    entity: o.entity,
    countOncePer: ['entity'],
    points: { value: 1 },
    aggregate: { kind: 'sum' },
    leaderboards: boards,
    awards: boards.map((b) => ({ id: b.id, title: `${b.title} winner`, leaderboard: b.id, places: 1 })),
    awardPolicy: { oneAwardPerEntrant: false },
    text: { aim: o.aim, notes: o.notes, interpretations: o.interpretations },
  });
}

// ── Worked All Counties 2015 ──
powerPeriods({
  id: 'wac-2015',
  title: 'Worked All Counties 2015',
  tagline: 'One point per UK county in each period.',
  start: '2015-02-01T00:00:00Z',
  end: '2015-11-01T00:00:00Z',
  uploadsCloseAt: '2015-12-01T00:00:00Z',
  segments: [
    { id: 'p1', title: 'Period 1', start: '2015-02-01T00:00:00Z', end: '2015-05-01T00:00:00Z', uploadsCloseAt: '2015-06-01T00:00:00Z' },
    { id: 'p2', title: 'Period 2', start: '2015-05-01T00:00:00Z', end: '2015-08-01T00:00:00Z', uploadsCloseAt: '2015-09-01T00:00:00Z' },
    { id: 'p3', title: 'Period 3', start: '2015-08-01T00:00:00Z', end: '2015-11-01T00:00:00Z', uploadsCloseAt: '2015-12-01T00:00:00Z' },
  ],
  customFields: [{ id: 'county', label: 'County', validSet: { list: 'uk-counties-2015' }, required: true }],
  entity: { of: 'custom.county', label: 'county', labelPlural: 'counties', validSet: { list: 'uk-counties-2015' } },
  operatorCredit: true,
  aim: 'Work as many UK counties as you can in each of three periods, from home or within 25 miles of it.',
  notes: [
    'Any band from 135 kHz to light, any mode.',
    'Operate from anywhere within 25 miles of your licensed address.',
    'Judges may ask for confirmation of contacts.',
    'Source: https://sdarc.net/workedallcounties',
  ],
  interpretations: [
    'Only the 88 counties on the 2015 progress form count; English unitary authorities (such as Swindon) do not.',
    'The county is given by the entrant for each contact, as the 2015 web form asked.',
    'The whole-year table counts each county once; period tables count it once per period.',
  ],
});

// ── Worked All Postcodes 2017 ──
powerPeriods({
  id: 'wapc-2017',
  title: 'Worked All Postcodes 2017',
  tagline: 'One point per UK postcode area in each period.',
  start: '2017-03-01T00:00:00Z',
  end: '2017-12-01T00:00:00Z',
  uploadsCloseAt: '2017-12-01T00:00:00Z',
  segments: [
    { id: 'p1', title: 'Period 1', start: '2017-03-01T00:00:00Z', end: '2017-06-01T00:00:00Z', uploadsCloseAt: '2017-06-01T00:00:00Z' },
    { id: 'p2', title: 'Period 2', start: '2017-06-01T00:00:00Z', end: '2017-09-01T00:00:00Z', uploadsCloseAt: '2017-09-01T00:00:00Z' },
    { id: 'p3', title: 'Period 3', start: '2017-09-01T00:00:00Z', end: '2017-12-01T00:00:00Z', uploadsCloseAt: '2017-12-01T00:00:00Z' },
  ],
  customFields: [{ id: 'postcode', label: 'Postcode area', validSet: { list: 'uk-postcode-areas' }, required: true }],
  entity: { of: 'custom.postcode', label: 'postcode area', labelPlural: 'postcode areas', validSet: { list: 'uk-postcode-areas' } },
  operatorCredit: false,
  aim: 'Work as many UK postcode areas as you can in each of three periods.',
  notes: [
    'Any band from 135 kHz to light, any mode.',
    'Use your own callsign only; short contest callsigns are not accepted.',
    'Operate from within 25 miles of your licensed address.',
    'Source: https://sdarc.net/worked-all-postcodes/',
  ],
  interpretations: [
    'Postcode areas are the letters at the start of a postcode (SN, OX, B…), for England, Wales, Scotland and Northern Ireland only.',
    'The postcode area is given by the entrant for each contact, as the 2017 web form asked.',
    'The whole-year table counts each area once; period tables count it once per period.',
  ],
});

// ── Worked All UK/EI Locators 2016 ──
powerPeriods({
  id: 'ukei-2016',
  title: 'Worked All UK/EI Locators 2016',
  tagline: 'One point per UK or Irish Maidenhead square in each period.',
  start: '2016-02-01T00:00:00Z',
  end: '2016-11-01T00:00:00Z',
  uploadsCloseAt: '2016-11-29T00:00:00Z',
  segments: [
    { id: 'p1', title: 'Period 1', start: '2016-02-01T00:00:00Z', end: '2016-05-01T00:00:00Z', uploadsCloseAt: '2016-05-29T00:00:00Z' },
    { id: 'p2', title: 'Period 2', start: '2016-05-01T00:00:00Z', end: '2016-08-01T00:00:00Z', uploadsCloseAt: '2016-08-29T00:00:00Z' },
    { id: 'p3', title: 'Period 3', start: '2016-08-01T00:00:00Z', end: '2016-11-01T00:00:00Z', uploadsCloseAt: '2016-11-29T00:00:00Z' },
  ],
  entity: { of: 'grid4', label: 'square', labelPlural: 'squares', validSet: { list: 'uk-ei-squares' } },
  operatorCredit: true,
  aim: 'Work as many UK and Irish Maidenhead squares as you can in each of three periods.',
  notes: [
    'Any band from 135 kHz to light, any mode.',
    'Operate from anywhere within 25 miles of your licensed address.',
    'Source: https://sdarc.net/worked-all-ukei-locators/',
  ],
  interpretations: [
    'All UK and Irish squares count, including the Channel Islands (GJ, GU).',
    'The 2016 page also mentions declaring a running total of counties, apparently left over from the 2015 scheme; it is ignored.',
    'Progress forms were due within 28 days of the end of each period; those are the upload deadlines here.',
  ],
});

// ── Worked All Prefixes 2019 ──
awardFamilies({
  id: 'wap-2019',
  title: 'Worked All Prefixes 2019',
  tagline: 'Collect the first character of as many callsign prefixes as you can.',
  start: '2019-03-01T00:00:00Z',
  end: '2019-12-01T00:00:00Z',
  entity: { of: 'prefixInitial', label: 'prefix initial', labelPlural: 'prefix initials', validSet: { builtin: 'prefixInitials' } },
  assisted: false,
  aim: 'Work stations whose prefixes start with as many different letters and digits as possible.',
  notes: [
    'Direct contacts only: no repeaters, EchoLink or active satellites. EME, rain scatter and meteor scatter are fine; clusters may be used to find stations.',
    'Operate from home or within 25 miles of it.',
    'Source: https://sdarc.net/worked-all-prefixes-2019/',
  ],
  interpretations: ['The CW/Phone power category is chosen once; MGM entries may use any power.', 'One member may win both a CW/Phone and the MGM award.'],
});

// ── Worked All Prefixes 2020 ──
awardFamilies({
  id: 'wap-2020',
  title: 'Worked All Prefixes 2020',
  tagline: 'Collect as many different callsign prefixes as you can.',
  start: '2020-02-01T00:00:00Z',
  end: '2020-12-01T00:00:00Z',
  entity: { of: 'prefix', label: 'prefix', labelPlural: 'prefixes' },
  assisted: true,
  aim: 'Work as many different callsign prefixes as possible.',
  notes: ['Operate from home or within 25 miles of it. No remote, automatic or unattended operation.', 'Source: https://sdarc.net/worked-all-prefixes-2020/'],
  interpretations: [
    'The 2020 page says both "prefix" and "prefix initial"; this preset uses the full CQ WPX prefix.',
    'CW/Phone and MGM count contacts made by RF alone; Assisted counts contacts made via a repeater, satellite, EchoLink or the internet, with RF at your end.',
  ],
});

// ── Worked All Europe 2021 ──
awardFamilies({
  id: 'wae-2021',
  title: 'Worked All Europe 2021',
  tagline: 'One point for every European country.',
  start: '2021-04-01T00:00:00Z',
  end: '2021-12-01T00:00:00Z',
  entity: { of: 'country', label: 'country', labelPlural: 'countries', validSet: { countryFile: { continent: 'EU' } }, displayAs: 'name' },
  assisted: true,
  aim: 'Work as many European countries as possible.',
  notes: ['Operate from home or within 25 miles of it. No remote, automatic or unattended operation.', 'Source: https://sdarc.net/worked-all-europe-2021/'],
  interpretations: [
    'Countries and continents come from the current AD1C country file, not the 70-country checklist published in 2021 (decision D11).',
    'CW/Phone and MGM count contacts made by RF alone; Assisted counts contacts made via a repeater, satellite, EchoLink or the internet, with RF at your end.',
  ],
});

// ── Worked All UK/EI Locators 2018 ──
write({
  id: 'ukei-2018',
  title: 'Worked All UK/EI Locators 2018',
  tagline: 'UK and Irish squares on low bands, VHF and HF, one period each.',
  period: {
    start: '2018-02-01T00:00:00Z',
    end: '2018-12-01T00:00:00Z',
    uploadsCloseAt: '2018-12-05T00:00:00Z',
    segments: [
      {
        id: 'p1',
        title: 'Period 1 (LF)',
        start: '2018-02-01T00:00:00Z',
        end: '2018-05-01T00:00:00Z',
        uploadsCloseAt: '2018-05-07T00:00:00Z',
        contacts: { bands: ['160m', '80m', '40m', '30m'] },
      },
      {
        id: 'p2',
        title: 'Period 2 (VHF)',
        start: '2018-05-01T00:00:00Z',
        end: '2018-09-01T00:00:00Z',
        uploadsCloseAt: '2018-09-07T00:00:00Z',
        contacts: { bands: ['6m', '4m', '2m', '70cm', '23cm', '13cm'] },
      },
      {
        id: 'p3',
        title: 'Period 3 (HF)',
        start: '2018-09-01T00:00:00Z',
        end: '2018-12-01T00:00:00Z',
        uploadsCloseAt: '2018-12-05T00:00:00Z',
        contacts: { bands: ['20m', '17m', '15m', '12m', '10m'] },
      },
    ],
  },
  entry: { entrants: MEMBERS_ONLY },
  contacts: { bands: 'all', modes: 'all', propagation: DIRECT_ONLY, station: { operatorCredit: true } },
  entity: { of: 'grid4', label: 'square', labelPlural: 'squares', validSet: { list: 'uk-ei-squares' } },
  countOncePer: ['entity', 'segment'],
  points: { value: 1 },
  aggregate: { kind: 'sum' },
  leaderboards: [
    { id: 'p1', title: 'Period 1 (LF)', segment: 'p1' },
    { id: 'p2', title: 'Period 2 (VHF)', segment: 'p2' },
    { id: 'p3', title: 'Period 3 (HF)', segment: 'p3' },
  ],
  awards: [
    { id: 'p1', title: 'Period 1 winners', leaderboard: 'p1', places: 3 },
    { id: 'p2', title: 'Period 2 winners', leaderboard: 'p2', places: 3 },
    { id: 'p3', title: 'Period 3 winners', leaderboard: 'p3', places: 3 },
  ],
  text: {
    aim: 'Work as many UK and Irish Maidenhead squares as you can on each period’s bands.',
    notes: [
      'Direct contacts only: no repeaters, satellites, EchoLink or internet.',
      'Operate from within 25 miles of your licensed address. Power is set by your licence.',
      'Source: https://sdarc.net/worked-all-uk-ei-locators-2018/',
    ],
    interpretations: [
      'There is no whole-year table in 2018: each period has its own three winners.',
      'Period 2 includes the centimetre bands (70cm, 23cm, 13cm).',
    ],
  },
});

// ── Worked All Members 2016 ──
const PHONE = ['SSB', 'USB', 'LSB', 'FM', 'AM', 'DIGITALVOICE', 'DMR'];
const REPEATED = ['RPT', 'ECH', 'INTERNET'];
const categories = [
  { id: 'phone-simplex', title: 'Phone (simplex)', contacts: { modes: PHONE, propagation: { exclude: REPEATED } } },
  { id: 'phone-repeater', title: 'Phone (repeater or EchoLink)', contacts: { modes: PHONE, propagation: { only: REPEATED } } },
  { id: 'cw', title: 'CW', contacts: { modes: ['CW'] } },
  { id: 'data', title: 'Data (RTTY or PSK)', contacts: { modes: ['RTTY', 'PSK31', 'PSK63', 'PSK'] } },
];
write({
  id: 'wam-2016',
  title: 'Worked All Members 2016',
  tagline: 'Work club members over the summer, in each mode.',
  period: { start: '2016-06-01T00:00:00Z', end: '2016-09-01T00:00:00Z', uploadsCloseAt: '2016-09-14T12:00:00Z' },
  entry: { entrants: MEMBERS_ONLY },
  contacts: {
    bands: ['70cm', '2m', '4m', '6m'],
    modes: [...PHONE, 'CW', 'RTTY', 'PSK31', 'PSK63', 'PSK'],
    station: { operatorCredit: false },
    where: { any: [{ isMember: { eq: true } }, { baseCall: { eq: 'G8SRC' } }] },
  },
  dimensions: { route: { of: 'propPath', map: { REPEATER: REPEATED }, else: 'DIRECT' } },
  entity: { of: 'baseCall', label: 'member', labelPlural: 'members' },
  countOncePer: ['entity', 'modeGroup', 'route'],
  points: { value: 1, multipliers: [{ when: { baseCall: { eq: 'G8SRC' } }, times: 2, label: 'Club station G8SRC' }] },
  aggregate: { kind: 'sum' },
  leaderboards: [{ id: 'overall', title: 'Overall' }, ...categories.map((c) => ({ ...c, countOncePer: ['entity'] }))],
  awards: categories.map((c) => ({ id: c.id, title: `${c.title} winner`, leaderboard: c.id, places: 1 })),
  awardPolicy: { oneAwardPerEntrant: true },
  text: {
    aim: 'Get members on the air together over the summer, on the VHF and UHF bands.',
    notes: [
      'Operate from anywhere in the UK, including your holiday location.',
      'Use your own callsign (no short contest calls). Skeds with G8SRC are not accepted.',
      'Source: https://sdarc.net/worked-all-members-award-2016/',
    ],
    interpretations: [
      'Each member counts once in each category: phone simplex, phone via repeater or EchoLink, CW, and data.',
      'Contacts with the club station G8SRC count double.',
      'DMR counts as phone; a contact through a DMR repeater is "phone via repeater".',
    ],
  },
});

// ── Worked All Parishes 2023 ──
write({
  id: 'wapa-2023',
  title: 'Worked All Parishes 2023',
  tagline: 'Work Swindon parishes: direct contacts and parish activations score more, and busy parishes score ten times over.',
  period: { start: '2023-03-01T00:00:00Z', end: '2023-12-01T00:00:00Z', uploadsCloseAt: '2023-12-05T00:00:00Z' },
  entry: { entrants: { any: [{ callsign: { inList: 'members' } }, { callsign: { inList: 'invited' } }] } },
  contacts: { bands: 'all', modes: 'all', station: { operatorCredit: true } },
  customFields: [
    { id: 'parish', label: 'Parish', validSet: { list: 'parishes-2023' }, required: true },
    { id: 'activation', label: 'Parish activation', validSet: { values: ['YES'] }, required: false },
  ],
  entity: { of: 'custom.parish', label: 'parish', labelPlural: 'parishes', validSet: { list: 'parishes-2023' } },
  countOncePer: ['entity', 'baseCall', 'month'],
  points: {
    value: 1,
    multipliers: [
      { when: { propPath: { eq: 'DIRECT' } }, times: 3, label: 'Direct contact' },
      { when: { 'custom.activation': { eq: 'YES' } }, times: 10, label: 'Parish activation' },
    ],
  },
  aggregate: { kind: 'sum', groupMultiplier: { per: ['entity', 'month'], minCredits: 5, times: 10, label: 'Parish multiplier' } },
  leaderboards: [{ id: 'overall', title: 'Overall' }],
  text: {
    aim: 'Get on the air from, and work stations in, the parishes around Swindon.',
    notes: [
      'Any mode. Keep a real log showing who, where and when.',
      'Parish activations are announced on Groups.io and at the Thursday meeting.',
      'Source: https://sdarc.net/worked-all-parishes-2023/',
    ],
    interpretations: [
      'Points per contact: 1 via a repeater, 3 direct, and 10 during an announced parish activation (the highest applies).',
      'The same callsign scores once per parish per month.',
      'The ×10 multiplier applies to one parish in one month, once it has five different contacts, following the monthly boxes on the 2023 score sheet.',
      'The entrant gives each contact’s parish, and marks contacts made during an activation (“Parish activation: yes”).',
      'The 2023 page names no awards and doesn’t say who may enter; this preset accepts members and invited clubs, as Worked All Squares did that year.',
    ],
  },
});

console.log('presets written');
