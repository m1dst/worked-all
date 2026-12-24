/**
 * The checks every record gets on the server (constitution IV; 005 research R2), shared by the
 * upload batch (`createScoringStore().prepare`) and the organiser's re-run (025 research R1): shape,
 * normalisation, not in the future, the station (the entrant's callsign or an approved alias), and
 * the window of at least one contest. An upload passes the open contests' windows; a re-run passes
 * the one closed contest it imports into. Pure: no database.
 */
import { isQsoInputShape, normalizeQso, qsoFingerprint, resolveStation, type QsoInput } from '@sdarc/radio-kit/ham';
import type { EngineQso } from '@worked-all/rules-engine';
import { contactRowOf, type ContactRow } from './contacts.js';
import { couldCount, type ContestWindow } from './map-batch.js';

/** How far ahead of the server clock a contact may be (clock skew). */
const FUTURE_SLACK = 3600;
const MAX_CUSTOM_FIELDS = 10;
const MAX_CUSTOM_VALUE = 40;

export type Custom = Record<string, Record<string, string>>;

function customOf(v: unknown): Custom | null {
  if (v === undefined) return {};
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const out: Custom = {};
  for (const [contest, fields] of Object.entries(v)) {
    if (typeof fields !== 'object' || fields === null || Array.isArray(fields) || contest.length > 64) return null;
    const entries = Object.entries(fields);
    if (entries.length > MAX_CUSTOM_FIELDS) return null;
    const f: Record<string, string> = {};
    for (const [k, val] of entries) {
      if (typeof val !== 'string' || val.length > MAX_CUSTOM_VALUE || k.length > 40) return null;
      f[k] = val.trim().toUpperCase();
    }
    out[contest] = f;
  }
  return out;
}

export interface RecordCheckContext {
  now: number;
  /** The entrant's callsign and approved aliases: who the station may be. */
  callsign: string;
  aliases: readonly string[];
  /**
   * 040 (research R4): the station part of the fingerprint for records with no station callsign or
   * operator: the callsign the account registered with, so a re-upload after a primary switch matches
   * what was stored. Defaults to `callsign` (accounts that never switched: the same value).
   */
  fingerprintCallsign?: string;
  /** Contests a contact may fall in: the open ones for an upload, the target for a re-run. */
  windows: readonly { id: string; w: ContestWindow }[];
  /**
   * When the contact counts as received: `now` for an upload (a stored contact keeps its first
   * arrival, 007 R3), or `qso` for a re-run, so no contact is late (025 research R2).
   */
  receivedAt?: 'now' | 'qso';
}

export interface CheckedRecord {
  index: number;
  eq: EngineQso;
  row: ContactRow;
  /** Contests whose window the contact falls in. */
  contests: string[];
  /** Whether the record sent custom values (they are checked against the contests' fields later). */
  hasCustom: boolean;
}

export interface CheckResult {
  candidates: CheckedRecord[];
  /** Sorted by index. */
  rejections: { index: number; code: string }[];
}

export function checkRecords(records: readonly unknown[], ctx: RecordCheckContext): CheckResult {
  const rejections: { index: number; code: string }[] = [];
  const candidates: CheckedRecord[] = [];
  records.forEach((raw, index) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return void rejections.push({ index, code: 'MALFORMED_RECORD' });
    const { custom: rawCustom, ...input } = raw as Record<string, unknown>;
    const custom = customOf(rawCustom);
    if (!custom || !isQsoInputShape(input)) return void rejections.push({ index, code: 'MALFORMED_RECORD' });
    const n = normalizeQso(input as QsoInput);
    if (!n.ok) return void rejections.push({ index, code: n.reason });
    if (n.qso.qsoAt > ctx.now + FUTURE_SLACK) return void rejections.push({ index, code: 'INVALID_DATETIME' });
    const st = resolveStation(n.qso, { callsign: ctx.callsign, aliases: [...ctx.aliases] });
    if (!st.ok) return void rejections.push({ index, code: st.reason });
    const contests = ctx.windows.filter(({ w }) => couldCount(w, n.qso)).map(({ id }) => id);
    if (!contests.length) return void rejections.push({ index, code: 'OUTSIDE_OPEN_CONTESTS' });
    const eq: EngineQso = {
      qso: n.qso,
      stationCall: st.stationCallsign,
      stationSource: st.source,
      fingerprint: qsoFingerprint(n.qso, st.source === 'assumed' ? (ctx.fingerprintCallsign ?? ctx.callsign) : st.stationBase),
      receivedAt: ctx.receivedAt === 'qso' ? n.qso.qsoAt : ctx.now,
    };
    candidates.push({
      index,
      eq,
      row: contactRowOf(eq, (input as QsoInput).submode?.trim().toUpperCase() || null, custom),
      contests,
      hasCustom: Object.keys(custom).length > 0,
    });
  });
  return { candidates, rejections };
}
