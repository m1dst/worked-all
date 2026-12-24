/**
 * The upload preview (005 T025; constitution IV: a preview only, the server decides). Reads an
 * ADIF log with radio-kit, resolves the station and fingerprints exactly as the server does, maps
 * every contact with the engine against each contest open to the entrant, and merges with the
 * entrant's current winners from `GET /scoring/bootstrap`, so "new credits" and "score after"
 * equal what the server's finish reports for the same log (SC-003).
 *
 * Pure: runs in the preview Web Worker, in Node tests and in Workers tests.
 */
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import { lookup, type CountryTable } from '@sdarc/radio-kit/dxcc';
import { flagForEntity } from '@sdarc/radio-kit/flags';
import { normalizeQso, resolveStation, type QsoInput } from '@sdarc/radio-kit/ham';
import { fingerprintOf } from './fingerprint.js';
import {
  compareCredits,
  compileContest,
  creditLabel,
  enrichQso,
  bonusCredits,
  evaluateQso,
  isBonusKey,
  isOnBoard,
  reduceBoard,
  winnerKey,
  type CandidateCredit,
  type Contest,
  type EngineQso,
  type EntrantContext,
  type ListSnapshot,
} from '@worked-all/rules-engine';
import { assembleRefData } from '@worked-all/refdata';
// The server's own "could count" filter (pure), so the preview sends exactly what the server keeps.
import { couldCount, windowOf } from '../../../worker/src/scoring/map-batch.js';

/** One contest of `GET /scoring/bootstrap`. */
export interface BootstrapContest {
  id: string;
  title: string;
  rules: Contest;
  rulesHash: string;
  versions: { country: string | null; lists: Record<string, string> };
  entry: { status: 'incomplete' | 'active' | 'withdrawn' | null; eligible: boolean; declarationsNeeded: string[] };
  context: EntrantContext;
  winners: CandidateCredit[];
  scores: Record<string, number>;
  uploadsCloseAt: string;
}

export interface Bootstrap {
  contests: BootstrapContest[];
  limits: { recordsPerBatch: number; maxBatches: number };
  uploadsOpen: boolean;
  resumesAt?: string;
  /** 040: the station part of fingerprints for records with no station callsign (server's rule). */
  fingerprintCallsign?: string;
}

export interface ReasonCount {
  code: string;
  count: number;
}

export interface ContestPreview {
  id: string;
  title: string;
  /** Why nothing will count here, when nothing will. */
  held?: 'not-eligible' | 'incomplete' | 'withdrawn';
  /** Contacts in the contest's period, bands and modes. */
  inWindow: number;
  /** Credits on the main board that contacts from this log would newly hold. */
  newCredits: number;
  /** Up to 5 labels of new credits, e.g. "Germany 20m CW". */
  examples: string[];
  mainBoard: string;
  scoreBefore: Record<string, number>;
  scoreAfter: Record<string, number>;
  /** Contacts in the window that won't add a credit on the main board, by reason. */
  notCounted: ReasonCount[];
  /** Replace: contacts from earlier uploads that will stop counting in this contest. */
  removed?: number;
  /** Custom fields (§7.3) still missing on contacts in this contest's window. */
  needs?: CustomNeed[];
}

export interface CustomNeed {
  field: string;
  label: string;
  /** Allowed values (sorted), or null when any value is allowed. */
  options: string[] | null;
  contacts: {
    fingerprint: string;
    call: string;
    qsoAt: number;
    band: string;
    mode: string;
    /** 028: the worked station's country and flag in a country contest; null when not recognised. */
    country?: { name: string; flag: string } | null;
  }[];
}

/** Values the entrant filled in: fingerprint → contest → field → value. */
export type CustomValues = Record<string, Record<string, Record<string, string>>>;

export interface PreviewResult {
  records: number;
  /** Records refused before any contest (bad data, another station, outside every contest). */
  refused: ReasonCount[];
  contests: ContestPreview[];
  /** What to send: unique contacts inside at least one open contest's window (with any custom values). */
  toSend: (QsoInput & { custom?: Record<string, Record<string, string>> })[];
}

export interface PreviewInput {
  callsign: string;
  aliases: string[];
  bootstrap: Bootstrap;
  countryTable: CountryTable;
  /** Snapshots by version (`members@12`). */
  lists: Record<string, ListSnapshot>;
  now: number;
  /** Replace mode: contest id → fingerprints the server holds for that contest (`GET /scoring/held/:id`). */
  replace?: Record<string, string[]>;
  /** Custom values filled in on the preview, applied before mapping and sent with the contacts. */
  custom?: CustomValues;
  onProgress?: (done: number, total: number) => void;
}

const FUTURE_SLACK = 3600;

function bump(m: Map<string, number>, code: string) {
  m.set(code, (m.get(code) ?? 0) + 1);
}
const counts = (m: Map<string, number>): ReasonCount[] =>
  [...m.entries()].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count || (a.code < b.code ? -1 : 1));

/** Why a contest won't score this log: mirrors the server's entry hooks (004 `ensureEntry`). */
function heldOf(e: BootstrapContest['entry']): ContestPreview['held'] {
  if (e.status === 'active') return undefined;
  if (e.status === 'incomplete' || e.status === 'withdrawn') return e.status;
  if (!e.eligible) return 'not-eligible';
  return e.declarationsNeeded.length ? 'incomplete' : undefined;
}

/** Previews an ADIF log (text) against every contest in `bootstrap`. */
export function previewLog(adif: string | Uint8Array, input: PreviewInput): PreviewResult {
  const parsed = parseAdif(adif);
  return previewRecords(
    // 016 (FR-019, research R12): the optional fields (references, locators, satellite, own
    // references) travel with each contact; without `extended` no upload ever carried them.
    parsed.records.map((r) => recordToQsoInput(r, { extended: true })),
    input,
  );
}

export function previewRecords(records: QsoInput[], input: PreviewInput): PreviewResult {
  const refused = new Map<string, number>();
  const player = { callsign: input.callsign, aliases: input.aliases };

  // 1. Normalise and resolve, as the server's store does.
  const valid: { input: QsoInput; eq: EngineQso }[] = [];
  records.forEach((rec, i) => {
    const n = normalizeQso(rec);
    if (!n.ok) return bump(refused, n.reason);
    if (n.qso.qsoAt > input.now + FUTURE_SLACK) return bump(refused, 'INVALID_DATETIME');
    const st = resolveStation(n.qso, player);
    if (!st.ok) return bump(refused, st.reason);
    valid.push({
      input: rec,
      // Arrival is now: a contact sent after its segment's uploads closed won't count (007 R3).
      eq: {
        qso: n.qso,
        stationCall: st.stationCallsign,
        stationSource: st.source,
        fingerprint: fingerprintOf(n.qso, st, input.bootstrap.fingerprintCallsign),
        receivedAt: input.now,
      },
    });
    if (i % 1000 === 0) input.onProgress?.(i, records.length * (1 + input.bootstrap.contests.length));
  });

  // 2. Per contest: map, merge with the current winners, reduce.
  const sendable = new Set<string>();
  const contests: ContestPreview[] = [];
  const units = records.length * (1 + input.bootstrap.contests.length);
  for (const [ci, b] of input.bootstrap.contests.entries()) {
    const lists = Object.values(b.versions.lists)
      .map((v) => input.lists[v])
      .filter((l): l is ListSnapshot => !!l);
    const cc = compileContest(b.rules, assembleRefData({ countryTable: input.countryTable, countryVersion: b.versions.country ?? '', lists }));
    const window = windowOf(b.rules);
    // The entrant's main board: the first they are on (e.g. their power category).
    const main = b.rules.leaderboards.find((l) => isOnBoard(cc, l.id, b.context))?.id ?? b.rules.leaderboards[0]!.id;
    const held = heldOf(b.entry);
    const existing = new Map(b.winners.map((w) => [winnerKey(w), w]));
    const replacing = input.replace?.[b.id];
    // Replacing: the contest is rebuilt from this log alone.
    const merged = replacing ? new Map<string, CandidateCredit>() : new Map(existing);
    const notCounted = new Map<string, number>();
    const mainCandidates = new Map<string, string>(); // fingerprint → main-board key it maps to
    let inWindow = 0;
    const seen = new Set<string>();
    const needs = new Map<string, CustomNeed['contacts']>();
    // 028: a Country column in a country contest (the table stays in this lazy chunk).
    const countries = cc.entityIsCountry && cc.entityOf === 'country';
    const countryOf = (call: string) => {
      const found = lookup(input.countryTable, call);
      return found.kind === 'entity' ? { name: found.entity.name, flag: flagForEntity(found.entity.primaryPrefix) } : null;
    };
    for (const [vi, v] of valid.entries()) {
      if (vi % 1000 === 0) input.onProgress?.(records.length * (1 + ci) + vi, units);
      if (!couldCount(window, v.eq.qso)) continue;
      if (seen.has(v.eq.fingerprint)) {
        bump(notCounted, 'DUPLICATE');
        continue;
      }
      seen.add(v.eq.fingerprint);
      inWindow++;
      if (held !== 'not-eligible') sendable.add(v.eq.fingerprint);
      const custom = input.custom?.[v.eq.fingerprint]?.[b.id];
      for (const f of b.rules.customFields ?? []) {
        if (!f.required || custom?.[f.id]) continue;
        const need = needs.get(f.id) ?? needs.set(f.id, []).get(f.id)!;
        need.push({
          fingerprint: v.eq.fingerprint,
          call: v.eq.qso.workedCallsign,
          qsoAt: v.eq.qso.qsoAt,
          band: v.eq.qso.band,
          mode: v.eq.qso.mode,
          ...(countries ? { country: countryOf(v.eq.qso.workedCallsign) } : {}),
        });
      }
      if (held && held !== 'withdrawn') continue;
      const enriched = enrichQso(cc, custom ? { ...v.eq, custom } : v.eq);
      // 016 (ADR-0022): bonus credits count towards the score after, not the new credits.
      for (const bc of bonusCredits(cc, enriched, b.context)) {
        const cur = merged.get(winnerKey(bc));
        if (!cur || compareCredits(bc, cur) < 0) merged.set(winnerKey(bc), bc);
      }
      for (const r of evaluateQso(cc, enriched, b.context)) {
        if (!r.ok) {
          if (r.board === main) bump(notCounted, r.code);
          continue;
        }
        const k = winnerKey(r.credit);
        const cur = merged.get(k);
        if (!cur || compareCredits(r.credit, cur) < 0) merged.set(k, r.credit);
        if (r.board === main) mainCandidates.set(v.eq.fingerprint, k);
      }
    }
    // Main-board contacts that didn't end up holding their key: already credited.
    for (const [fp, k] of mainCandidates) if (merged.get(k)!.fingerprint !== fp) bump(notCounted, 'ALREADY_CREDITED');

    const fresh = [...merged.values()]
      .filter((w) => w.board === main && !isBonusKey(w.key) && existing.get(winnerKey(w))?.fingerprint !== w.fingerprint)
      .sort(compareCredits);
    const scoreAfter: Record<string, number> = {};
    const computes = !held || held === 'withdrawn';
    if (computes)
      for (const board of b.rules.leaderboards)
        if (isOnBoard(cc, board.id, b.context)) scoreAfter[board.id] = reduceBoard(cc, board.id, merged.values(), b.context).total;
    contests.push({
      id: b.id,
      title: b.title,
      ...(held ? { held } : {}),
      inWindow,
      newCredits: computes ? fresh.length : 0,
      examples: !computes ? [] : fresh.slice(0, 5).map((w) => creditLabel(cc, main, w.dims)),
      mainBoard: main,
      scoreBefore: b.scores,
      scoreAfter: computes ? scoreAfter : b.scores,
      notCounted: counts(notCounted),
      ...(replacing ? { removed: replacing.filter((fp) => !seen.has(fp)).length } : {}),
      ...(needs.size && held !== 'not-eligible'
        ? {
            needs: [...needs.entries()].map(([field, contacts]) => {
              const def = b.rules.customFields!.find((f) => f.id === field)!;
              const members = cc.customFields.find((f) => f.id === field)?.members;
              return { field, label: def.label, options: members ? [...members].map(String).sort() : null, contacts };
            }),
          }
        : {}),
    });
  }

  // 3. What to send: each fingerprint once, only if some contest's window takes it.
  const toSend: PreviewResult['toSend'] = [];
  const sent = new Set<string>();
  for (const v of valid) {
    if (!sendable.has(v.eq.fingerprint) || sent.has(v.eq.fingerprint)) continue;
    sent.add(v.eq.fingerprint);
    const custom = input.custom?.[v.eq.fingerprint];
    toSend.push(custom && Object.keys(custom).length ? { ...v.input, custom } : v.input);
  }
  const outside = valid.filter((v) => !sendable.has(v.eq.fingerprint)).length;
  if (outside) refused.set('OUTSIDE_OPEN_CONTESTS', outside);
  input.onProgress?.(units, units);
  return { records: records.length, refused: counts(refused), contests, toSend };
}
