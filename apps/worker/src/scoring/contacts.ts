/**
 * Stored contacts (005 data-model `contacts`): the minimal fields only (constitution VII), and the
 * conversion between them and the engine's `EngineQso`. The browser preview, the server and the
 * CLI rebuild all go through `engineQsoOf`, so each sees the same QSO.
 */
import { loadSecretRows, revealedScopes } from '../contests/secrets.js';
import type { NormalizedQso, QsoExtras, StationSource } from '@sdarc/radio-kit/ham';
import { enrichQso, explainQso, isOnBoard, type Contest, type EngineQso, type Explanation } from '@worked-all/rules-engine';
import { entrantContextFor } from '../entries/service.js';
import type { RefStore } from '../refdata/d1-store.js';
import { compiledFor } from './contest-cache.js';
import { storedWinners } from './winners.js';
import { lookup } from '@sdarc/radio-kit/dxcc';
import { flagForEntity } from '@sdarc/radio-kit/flags';
import { countsCountries } from '../public/countries.js';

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
  /** 016 (migration 0009): the entrant's own references; absent in copies made before it. */
  my_pota_ref?: string | null;
  my_sota_ref?: string | null;
  my_wwff_ref?: string | null;
  custom_json: string;
  /** When the contact was first stored (never updated by a re-upload): its arrival (007 R3). */
  created_at?: number | null;
}

export const CONTACT_COLUMNS =
  'fingerprint, station_call, station_source, operator, worked_call, qso_at, band, band_rx, mode, submode, grid, my_grid, prop_mode, sat_name, pota_ref, sota_ref, wwff_ref, iota, sig, sig_info, state, cnty, tx_pwr, my_pota_ref, my_sota_ref, my_wwff_ref, custom_json, created_at';

/** The optional fields and their columns. A repeat upload fills an empty one and never overwrites (016 research R2). */
export const EXTRA_COLUMNS: [Exclude<keyof QsoExtras, 'txPower'>, keyof ContactRow][] = [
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
  ['myPotaRef', 'my_pota_ref'],
  ['mySotaRef', 'my_sota_ref'],
  ['myWwffRef', 'my_wwff_ref'],
];

/**
 * 016 (research R2, R12): a contact sent again keeps what was stored. Each optional field already
 * stored wins over the new upload's; an empty one takes the upload's. So scoring the upload gives
 * what a rebuild from the stored row gives.
 */
export function keepStored(eq: EngineQso, stored: Partial<ContactRow>): EngineQso {
  const extra: QsoExtras = { ...(eq.qso.extra ?? {}) };
  let changed = false;
  for (const [k, col] of EXTRA_COLUMNS) {
    const v = stored[col];
    if (typeof v === 'string' && v !== '' && extra[k] !== v) {
      (extra as Record<string, string>)[k] = v;
      changed = true;
    }
  }
  const pwr = stored.tx_pwr;
  if (typeof pwr === 'string' && pwr !== '' && Number.isFinite(Number(pwr)) && extra.txPower !== Number(pwr)) {
    extra.txPower = Number(pwr);
    changed = true;
  }
  return changed ? { ...eq, qso: { ...eq.qso, extra } } : eq;
}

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
  return {
    qso,
    stationCall: row.station_call,
    stationSource: row.station_source,
    fingerprint: row.fingerprint,
    ...(custom ? { custom } : {}),
    ...(typeof row.created_at === 'number' ? { receivedAt: row.created_at } : {}),
  };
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
    my_pota_ref: x.myPotaRef ?? null,
    my_sota_ref: x.mySotaRef ?? null,
    my_wwff_ref: x.myWwffRef ?? null,
    custom_json: JSON.stringify(custom),
  };
}

export interface MyContact {
  fingerprint: string;
  workedCall: string;
  qsoAt: number;
  band: string;
  mode: string;
  handEntered: boolean;
  /** Removed from this contest by a replace upload. */
  excluded: boolean;
  /** Required custom fields this contact lacks for the contest. */
  missing: { field: string; label: string }[];
  explanations: Explanation[];
  /** 028: the worked station's country and flag in a country contest; null when not recognised. */
  country?: { name: string; flag: string } | null;
}

export const MY_CONTACTS_PAGE = 100;

/**
 * An entrant's contacts in a contest's period, a page at a time (by time, then fingerprint), with
 * the engine's explanation for each board the entrant is on (005 US5, FR-025). `counted` = the
 * contact holds a credit on some board; never another entrant's contacts.
 */
export async function myContacts(
  db: D1Database,
  refStore: RefStore,
  contestId: string,
  playerId: number,
  now: number,
  opts: { cursor?: string | null; filter?: 'counted' | 'not-counted' | null } = {},
): Promise<{
  contacts: MyContact[];
  next: string | null;
  boards: { id: string; title: string }[];
  countryColumn?: true;
  tiles?: { values: Record<string, number>; digits: 'face' | 'table' };
} | null> {
  const sc = await compiledFor(refStore, db, contestId, now);
  const entrant = sc ? await entrantContextFor(db, contestId, playerId, now) : null;
  if (!sc || !entrant) return null;
  const [cursorAt, cursorFp] = (opts.cursor ?? '').split('~');
  const after = opts.cursor ? { at: Number(cursorAt), fp: cursorFp ?? '' } : { at: -1, fp: '' };
  const filter =
    opts.filter === 'counted'
      ? 'AND EXISTS (SELECT 1 FROM credits k WHERE k.contest_id = ?4 AND k.player_id = c.player_id AND k.fingerprint = c.fingerprint)'
      : opts.filter === 'not-counted'
        ? 'AND NOT EXISTS (SELECT 1 FROM credits k WHERE k.contest_id = ?4 AND k.player_id = c.player_id AND k.fingerprint = c.fingerprint)'
        : '';
  const rows = (
    await db
      .prepare(
        `SELECT ${CONTACT_COLUMNS}, hand_entered,
                EXISTS (SELECT 1 FROM contact_exclusions x WHERE x.player_id = c.player_id AND x.contest_id = ?4 AND x.fingerprint = c.fingerprint) AS excluded,
                (SELECT a.public_reason FROM contact_exclusions x JOIN adjustments a ON a.id = x.adjustment_id
                  WHERE x.player_id = c.player_id AND x.contest_id = ?4 AND x.fingerprint = c.fingerprint) AS disallowed
           FROM contacts c WHERE c.player_id = ?1 AND c.qso_at >= ?2 AND c.qso_at < ?3
            AND (c.qso_at > ?5 OR (c.qso_at = ?5 AND c.fingerprint > ?6)) ${filter}
          ORDER BY c.qso_at, c.fingerprint LIMIT ?7`,
      )
      .bind(playerId, sc.cc.period.start, sc.cc.period.end, contestId, after.at, after.fp, MY_CONTACTS_PAGE + 1)
      .all<ContactRow & { hand_entered: number; excluded: number; disallowed: string | null }>()
  ).results;
  const page = rows.slice(0, MY_CONTACTS_PAGE);
  const winners = await storedWinners(db, contestId, playerId);
  const boards = new Set(sc.cc.contest.leaderboards.filter((b) => isOnBoard(sc.cc, b.id, entrant)).map((b) => b.id));
  const required = (sc.cc.contest.customFields ?? []).filter((f) => f.required);
  // 023 (ADR-0024): a secret bonus is named in an explanation only once its period is revealed.
  const revealed = sc.cc.contest.secretBonuses ? revealedScopes(sc.cc.contest, await loadSecretRows(db, contestId), now) : [];
  // 028: a Country column in a country contest, from the contest's country file.
  const countries = countsCountries(sc.cc);
  const countryOf = (call: string): { name: string; flag: string } | null => {
    const found = lookup(sc.cc.ref.countryTable, call);
    return found.kind === 'entity' ? { name: found.entity.name, flag: flagForEntity(found.entity.primaryPrefix) } : null;
  };
  const contacts = page.map((r): MyContact => {
    const eq = engineQsoOf(r, contestId);
    const missing = required.filter((f) => !eq.custom?.[f.id]).map((f) => ({ field: f.id, label: f.label }));
    const explanations = r.excluded
      ? [
          {
            board: [...boards][0] ?? '',
            outcome: 'not-counted' as const,
            code: 'FILTER_NOT_MET' as const,
            message: r.disallowed !== null ? `Disallowed by the organiser: ${r.disallowed}` : 'Removed from this contest by a later replace upload.',
          },
        ]
      : explainQso(sc.cc, enrichQso(sc.cc, eq), entrant, winners, { revealed }).filter((e) => boards.has(e.board));
    return {
      fingerprint: r.fingerprint,
      workedCall: r.worked_call,
      qsoAt: r.qso_at,
      band: r.band,
      mode: r.mode,
      handEntered: r.hand_entered === 1,
      excluded: r.excluded === 1,
      missing,
      explanations,
      ...(countries ? { country: countryOf(r.worked_call) } : {}),
    };
  });
  const last = page.at(-1);
  return {
    contacts,
    next: rows.length > MY_CONTACTS_PAGE && last ? `${last.qso_at}~${last.fingerprint}` : null,
    // The entrant's tables in the contest's order, the main one first, to name them beside a contact's points.
    boards: sc.cc.contest.leaderboards.filter((b) => !b.hidden && boards.has(b.id)).map((b) => ({ id: b.id, title: b.title })),
    ...(countries ? { countryColumn: true as const } : {}),
    ...lettersOf(sc.cc.contest),
  };
}

/** Owner, 2026-12-14: a contest scored by letter values sends them once, so contacts show as tiles. */
export function lettersOf(contest: Contest): { tiles?: { values: Record<string, number>; digits: 'face' | 'table' } } {
  for (const v of [contest.points.value, ...(contest.period.segments ?? []).map((s) => s.rules?.points?.value)])
    if (v && typeof v !== 'number' && v.fn === 'letterValues') return { tiles: { values: v.values, digits: v.digits ?? 'face' } };
  return {};
}
