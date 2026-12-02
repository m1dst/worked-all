/**
 * Stored contacts (005 data-model `contacts`): the minimal fields only (constitution VII), and the
 * conversion between them and the engine's `EngineQso`. The browser preview, the server and the
 * CLI rebuild all go through `engineQsoOf`, so each sees the same QSO.
 */
import type { NormalizedQso, QsoExtras, StationSource } from '@sdarc/radio-kit/ham';
import type { EngineQso } from '@worked-all/rules-engine';

/** A stored contact, as read from D1 (or the CLI's local copy). */
export interface ContactRow {
  fingerprint: string;
  station_call: string;
  station_source: StationSource;
  operator: string | null;
  worked_call: string;
  qso_at: number;
  band: string;
  band_rx: string | null;
  mode: string;
  submode: string | null;
  grid: string | null;
  my_grid: string | null;
  prop_mode: string | null;
  sat_name: string | null;
  pota_ref: string | null;
  sota_ref: string | null;
  wwff_ref: string | null;
  iota: string | null;
  sig: string | null;
  sig_info: string | null;
  state: string | null;
  cnty: string | null;
  tx_pwr: string | null;
  custom_json: string;
}

export const CONTACT_COLUMNS =
  'fingerprint, station_call, station_source, operator, worked_call, qso_at, band, band_rx, mode, submode, grid, my_grid, prop_mode, sat_name, pota_ref, sota_ref, wwff_ref, iota, sig, sig_info, state, cnty, tx_pwr, custom_json';

const EXTRA_COLUMNS: [keyof QsoExtras, keyof ContactRow][] = [
  ['propMode', 'prop_mode'],
  ['satName', 'sat_name'],
  ['potaRef', 'pota_ref'],
  ['sotaRef', 'sota_ref'],
  ['wwffRef', 'wwff_ref'],
  ['iota', 'iota'],
  ['sig', 'sig'],
  ['sigInfo', 'sig_info'],
  ['state', 'state'],
  ['cnty', 'cnty'],
  ['myGrid', 'my_grid'],
  ['bandRx', 'band_rx'],
];

/** The engine's view of a stored contact, with the custom values for `contestId`. */
export function engineQsoOf(row: ContactRow, contestId: string): EngineQso {
  const extra: QsoExtras = {};
  for (const [k, col] of EXTRA_COLUMNS) {
    const v = row[col];
    if (typeof v === 'string' && v !== '') (extra as Record<string, string>)[k] = v;
  }
  if (row.tx_pwr !== null && row.tx_pwr !== '' && Number.isFinite(Number(row.tx_pwr))) extra.txPower = Number(row.tx_pwr);
  const qso: NormalizedQso = {
    workedCallsign: row.worked_call,
    stationCallsign: row.station_source === 'station_callsign' ? row.station_call : null,
    operator: row.operator,
    qsoAt: row.qso_at,
    band: row.band,
    mode: row.mode,
    locator: row.grid,
    locatorStatus: row.grid ? 'valid' : 'missing',
    ...(Object.keys(extra).length ? { extra } : {}),
  };
  const custom = (JSON.parse(row.custom_json || '{}') as Record<string, Record<string, string>>)[contestId];
  return { qso, stationCall: row.station_call, stationSource: row.station_source, fingerprint: row.fingerprint, ...(custom ? { custom } : {}) };
}

/** The stored row for an engine QSO (the inverse of `engineQsoOf` for the fields stored). */
export function contactRowOf(eq: EngineQso, submode: string | null, custom: Record<string, Record<string, string>> = {}): ContactRow {
  const x = eq.qso.extra ?? {};
  return {
    fingerprint: eq.fingerprint,
    station_call: eq.stationCall,
    station_source: eq.stationSource,
    operator: eq.qso.operator,
    worked_call: eq.qso.workedCallsign,
    qso_at: eq.qso.qsoAt,
    band: eq.qso.band,
    band_rx: x.bandRx ?? null,
    mode: eq.qso.mode,
    submode,
    grid: eq.qso.locatorStatus === 'valid' ? eq.qso.locator : null,
    my_grid: x.myGrid ?? null,
    prop_mode: x.propMode ?? null,
    sat_name: x.satName ?? null,
    pota_ref: x.potaRef ?? null,
    sota_ref: x.sotaRef ?? null,
    wwff_ref: x.wwffRef ?? null,
    iota: x.iota ?? null,
    sig: x.sig ?? null,
    sig_info: x.sigInfo ?? null,
    state: x.state ?? null,
    cnty: x.cnty ?? null,
    tx_pwr: x.txPower !== undefined ? String(x.txPower) : null,
    custom_json: JSON.stringify(custom),
  };
}
