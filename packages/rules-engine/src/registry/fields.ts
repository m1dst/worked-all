/**
 * Fields a rules document can test or collect (contract: rules-document.md "Fields"; research R5).
 * Each field is derived from the QSO, the reference data and other fields; enrichment computes
 * only the fields a contest needs.
 */
import { wpxPrefix } from '@sdarc/radio-kit/dxcc';
import { baseCallsign, distanceKm, locatorCentre, type LatLon } from '@sdarc/radio-kit/ham';
import type { Scalar } from '../schema/types.js';
import type { FieldContext, FieldDescriptor } from './registry.js';

type Derive = (ctx: FieldContext) => Scalar | undefined;

function field(name: string, type: FieldDescriptor['type'], group: FieldDescriptor['group'], label: string, derive: Derive): FieldDescriptor {
  return { kind: 'field', name, type, group, label, derive };
}

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
const utc = (ctx: FieldContext) => new Date(ctx.eq.qso.qsoAt * 1000);
const segs = (ctx: FieldContext) => ctx.eq.qso.workedCallsign.split('/');

function worked<K extends 'continent' | 'cqZone' | 'ituZone'>(key: K): Derive {
  return (ctx) => {
    const r = ctx.worked();
    return r.kind === 'entity' ? r[key] : undefined;
  };
}

/** ISO-8601 week number of a UTC date. */
function isoWeek(d: Date): number {
  const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = (day.getUTCDay() + 6) % 7; // Monday = 0
  day.setUTCDate(day.getUTCDate() - dow + 3); // Thursday of this week decides the year
  const firstThursday = new Date(Date.UTC(day.getUTCFullYear(), 0, 4));
  const firstDow = (firstThursday.getUTCDay() + 6) % 7;
  return 1 + Math.round((day.getTime() - firstThursday.getTime()) / 86_400_000 / 7 - (3 - firstDow) / 7);
}

/** Positions for the distance calculation; `approx` when either side fell back to a country centre. */
function distance(ctx: FieldContext): { km: number; approx: boolean } | undefined {
  let approx = false;
  let own: LatLon | null = locatorCentre(ctx.eq.qso.extra?.myGrid);
  if (!own) {
    const r = ctx.own();
    if (r.kind !== 'entity') return undefined;
    own = { lat: r.lat, lon: r.lon };
    approx = true;
  }
  let far: LatLon | null = locatorCentre(ctx.eq.qso.locator);
  if (!far) {
    const r = ctx.worked();
    if (r.kind !== 'entity') return undefined;
    far = { lat: r.lat, lon: r.lon };
    approx = true;
  }
  const km = distanceKm(own, far);
  return km === null ? undefined : { km: Math.round(km), approx };
}

const extra =
  <K extends keyof NonNullable<FieldContext['eq']['qso']['extra']>>(k: K): Derive =>
  (ctx) =>
    ctx.eq.qso.extra?.[k];

type RefKey = 'potaRef' | 'sotaRef' | 'wwffRef' | 'myPotaRef' | 'mySotaRef' | 'myWwffRef';

/**
 * 016 (ADR-0022): a reference field gives the first item of a comma-separated list, trimmed (a
 * two-fer logged as "GB-0001,GB-0002" counts its first reference); a list with no item gives none.
 */
const firstRef =
  (k: RefKey): Derive =>
  (ctx) => {
    const raw = ctx.eq.qso.extra?.[k];
    if (raw === undefined) return undefined;
    const i = raw.indexOf(',');
    if (i < 0) return raw;
    const first = raw.slice(0, i).trim();
    return first.length ? first : undefined;
  };

/** 016: what kind of place each reference field names, for explanations ("new reference GB-0001 (park)"). */
export const REFERENCE_KINDS: Readonly<Record<string, string>> = {
  potaRef: 'park',
  wwffRef: 'WWFF area',
  sotaRef: 'summit',
  myPotaRef: 'park',
  myWwffRef: 'WWFF area',
  mySotaRef: 'summit',
};

/** 016: how rules text and explanations name a reference field, with its ADIF field. */
export const REFERENCE_NAMES: Readonly<Record<string, string>> = {
  potaRef: 'park reference (POTA_REF)',
  wwffRef: 'WWFF reference (WWFF_REF)',
  sotaRef: 'summit reference (SOTA_REF)',
  myPotaRef: 'own park reference (MY_POTA_REF)',
  myWwffRef: 'own WWFF reference (MY_WWFF_REF)',
  mySotaRef: 'own summit reference (MY_SOTA_REF)',
};

/** 016: the fields whose values may be a list, of which the first counts (rules text says so). */
export const REFERENCE_LIST_FIELDS: ReadonlySet<string> = new Set(Object.keys(REFERENCE_KINDS));

const LIST: FieldDescriptor[] = [
  // Worked station
  field('call', 'string', 'worked', 'the worked callsign', (c) => c.eq.qso.workedCallsign),
  field('baseCall', 'string', 'worked', "the worked station's base callsign", (c) => baseCallsign(c.eq.qso.workedCallsign) ?? undefined),
  field('prefix', 'string', 'worked', "the worked callsign's CQ WPX prefix", (c) => wpxPrefix(c.eq.qso.workedCallsign) ?? undefined),
  field('prefixInitial', 'string', 'worked', "the first character of the worked callsign's prefix", (c) => {
    const p = c.get('prefix');
    return typeof p === 'string' ? p[0] : undefined;
  }),
  // 012 (ADR-0019): the last letter after the last digit of the base call (G4ABC → C, F/G4ABC/P → C);
  // nothing when the base call has no letter after its last digit (GB1900).
  field('suffixLetter', 'string', 'worked', "the last letter of the worked callsign's suffix", (c) => {
    const b = c.get('baseCall');
    const m = typeof b === 'string' ? /\d([A-Z]*)$/.exec(b) : null;
    return m && m[1] ? m[1].slice(-1) : undefined;
  }),
  field('country', 'string', 'worked', "the worked station's country", (c) => {
    const r = c.worked();
    return r.kind === 'entity' ? r.entity.primaryPrefix : undefined;
  }),
  field('countryName', 'string', 'worked', "the worked station's country name", (c) => {
    const r = c.worked();
    return r.kind === 'entity' ? r.entity.name : undefined;
  }),
  field('dxcc', 'number', 'worked', "the worked station's DXCC entity number", (c) => {
    const r = c.worked();
    return r.kind === 'entity' && r.entity.dxcc !== null ? r.entity.dxcc : undefined;
  }),
  field('continent', 'string', 'worked', "the worked station's continent", worked('continent')),
  field('cqZone', 'number', 'worked', "the worked station's CQ zone", worked('cqZone')),
  field('ituZone', 'number', 'worked', "the worked station's ITU zone", worked('ituZone')),
  field('waeOnly', 'boolean', 'worked', 'whether the country counts only on the CQ/WAE list', (c) => {
    const r = c.worked();
    return r.kind === 'entity' ? r.entity.waeOnly : undefined;
  }),
  field('isPortable', 'boolean', 'worked', 'whether the worked station signed /P', (c) => segs(c).includes('P')),
  field('isMobile', 'boolean', 'worked', 'whether the worked station signed /M', (c) => segs(c).includes('M')),
  field('isMember', 'boolean', 'worked', 'whether the worked station is a club member', (c) => {
    const b = c.get('baseCall');
    return typeof b === 'string' ? c.inListAt('members', b) : false;
  }),
  // Location
  field('grid', 'string', 'location', "the worked station's locator", (c) => c.eq.qso.locator ?? undefined),
  field('grid2', 'string', 'location', "the worked station's Maidenhead field", (c) => c.eq.qso.locator?.slice(0, 2)),
  field('grid4', 'string', 'location', "the worked station's Maidenhead square", (c) => c.eq.qso.locator?.slice(0, 4)),
  field('grid6', 'string', 'location', "the worked station's Maidenhead subsquare", (c) =>
    c.eq.qso.locator && c.eq.qso.locator.length >= 6 ? c.eq.qso.locator.slice(0, 6) : undefined,
  ),
  field('distanceKm', 'number', 'location', 'the distance (km)', (c) => {
    const d = distance(c);
    if (d?.approx) c.approximate('distance');
    return d?.km;
  }),
  field('distanceApprox', 'boolean', 'location', 'whether the distance was estimated from country centres', (c) => {
    const d = distance(c);
    return d === undefined ? undefined : d.approx;
  }),
  // References
  field('potaRef', 'string', 'references', 'the POTA park reference', firstRef('potaRef')),
  field('sotaRef', 'string', 'references', 'the SOTA summit reference', firstRef('sotaRef')),
  field('wwffRef', 'string', 'references', 'the WWFF reference', firstRef('wwffRef')),
  field('iota', 'string', 'references', 'the IOTA reference', extra('iota')),
  field('sig', 'string', 'references', 'the special-interest group', extra('sig')),
  field('sigInfo', 'string', 'references', 'the special-interest reference', extra('sigInfo')),
  field('state', 'string', 'references', 'the state or province', extra('state')),
  field('cnty', 'string', 'references', 'the county (ADIF CNTY)', extra('cnty')),
  // Radio
  field('band', 'string', 'radio', 'the band', (c) => c.eq.qso.band),
  field('mode', 'string', 'radio', 'the mode', (c) => c.eq.qso.mode),
  field('propMode', 'string', 'radio', 'the propagation mode', extra('propMode')),
  field('propPath', 'string', 'radio', 'how the contact was made', (c) => c.eq.qso.extra?.propMode ?? 'DIRECT'),
  field('satName', 'string', 'radio', 'the satellite', extra('satName')),
  field('txPower', 'number', 'radio', 'the transmit power (W)', extra('txPower')),
  // Time (UTC)
  field('date', 'string', 'time', 'the date (UTC)', (c) => utc(c).toISOString().slice(0, 10)),
  field('month', 'number', 'time', 'the month', (c) => utc(c).getUTCMonth() + 1),
  field('day', 'number', 'time', 'the day of the month', (c) => utc(c).getUTCDate()),
  field('weekday', 'string', 'time', 'the day of the week', (c) => WEEKDAYS[utc(c).getUTCDay()]),
  field('hour', 'number', 'time', 'the hour (UTC)', (c) => utc(c).getUTCHours()),
  field('minute', 'number', 'time', 'the minute', (c) => utc(c).getUTCMinutes()),
  field('weekOfYear', 'number', 'time', 'the ISO week number', (c) => isoWeek(utc(c))),
  field('nthWeekdayOfMonth', 'number', 'time', 'which occurrence of that weekday in the month it is', (c) => Math.ceil(utc(c).getUTCDate() / 7)),
  // 023 (ADR-0025): 1 on the last day of the month, 2 the day before, and so on (leap years included).
  field('dayFromMonthEnd', 'number', 'time', 'the day counting back from the end of the month (1 is the last day)', (c) => {
    const d = utc(c);
    const days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    return days - d.getUTCDate() + 1;
  }),
  field('segment', 'string', 'time', 'the contest period', (c) => c.segmentAt(c.eq.qso.qsoAt)),
  // Own station
  field('stationCall', 'string', 'own', 'the station callsign used', (c) => c.eq.qso.stationCallsign ?? c.eq.stationCall),
  field('operator', 'string', 'own', 'the operator', (c) => c.eq.qso.operator ?? undefined),
  field('myGrid', 'string', 'own', 'your own locator', extra('myGrid')),
  field('stationSource', 'string', 'own', 'how the contact was matched to you', (c) => c.eq.stationSource),
  // 016 (ADR-0022): the entrant's own outdoor references, from their own log.
  field('myPotaRef', 'string', 'own', 'your own POTA park reference', firstRef('myPotaRef')),
  field('mySotaRef', 'string', 'own', 'your own SOTA summit reference', firstRef('mySotaRef')),
  field('myWwffRef', 'string', 'own', 'your own WWFF reference', firstRef('myWwffRef')),
];

/** 022: the ADIF field each value is read from (fields not listed are derived, e.g. from the country file or the time). */
const ADIF: Record<string, string> = {
  call: 'CALL',
  grid: 'GRIDSQUARE',
  grid2: 'GRIDSQUARE',
  grid4: 'GRIDSQUARE',
  grid6: 'GRIDSQUARE',
  potaRef: 'POTA_REF',
  sotaRef: 'SOTA_REF',
  wwffRef: 'WWFF_REF',
  iota: 'IOTA',
  sig: 'SIG',
  sigInfo: 'SIG_INFO',
  state: 'STATE',
  cnty: 'CNTY',
  band: 'BAND',
  mode: 'MODE',
  propMode: 'PROP_MODE',
  propPath: 'PROP_MODE',
  satName: 'SAT_NAME',
  txPower: 'TX_PWR',
  date: 'QSO_DATE',
  hour: 'TIME_ON',
  minute: 'TIME_ON',
  stationCall: 'STATION_CALLSIGN',
  operator: 'OPERATOR',
  myGrid: 'MY_GRIDSQUARE',
  myPotaRef: 'MY_POTA_REF',
  mySotaRef: 'MY_SOTA_REF',
  myWwffRef: 'MY_WWFF_REF',
};
for (const f of LIST) {
  const a = ADIF[f.name];
  if (a) f.adif = a;
}

export const FIELDS: Record<string, FieldDescriptor> = Object.fromEntries(LIST.map((f) => [f.name, f]));

/** Fields derived from the worked station's country lookup (ENTITY_UNKNOWN when it fails). */
export const COUNTRY_FIELDS: ReadonlySet<string> = new Set(['country', 'countryName', 'dxcc', 'continent', 'cqZone', 'ituZone', 'waeOnly']);

export const CUSTOM_PREFIX = 'custom.';
