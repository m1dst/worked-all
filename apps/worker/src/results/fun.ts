/**
 * 026 (ADR-0027; research R2, R6, R7): a contest's fun award settings, the inputs the engine's
 * `funAwards` needs (the contacts that count, per scoring entrant), and the preview. Read only by
 * the organiser's commands: working fun awards out reads every contact of the contest, which can't
 * fit in a free-plan request (research R6).
 */
import { FUN_KIND_IDS, funAwards, isFunKind, type CompiledContest, type FunEntrantInput, type FunKindId, type FunKindResult } from '@worked-all/rules-engine';
import { getContest } from '../contests/store.js';
import { entrantContextFor } from '../entries/service.js';
import type { RefStore } from '../refdata/d1-store.js';
import { compiledFrom } from '../scoring/contest-cache.js';
import { contestContacts, entriesOf } from '../scoring/rebuild.js';
import { scores as scoresEntry } from '../scoring/store.js';
import { AdjustError } from './adjust.js';
import { isActive, type AdjustmentRow } from './apply.js';

export interface FunSettings {
  enabled: boolean;
  leftOut: FunKindId[];
}

export interface FunPreview extends FunSettings {
  contestId: string;
  /** Scoring entrants whose contacts were measured. */
  entrants: number;
  kinds: FunKindResult[];
}

/** The contest's settings; off (and nothing left out) when none are stored. */
export async function funSettings(db: D1Database, contestId: string): Promise<FunSettings> {
  const row = await db
    .prepare('SELECT enabled, left_out_json FROM fun_award_settings WHERE contest_id = ?1')
    .bind(contestId)
    .first<{ enabled: number; left_out_json: string }>();
  if (!row) return { enabled: false, leftOut: [] };
  const leftOut = (JSON.parse(row.left_out_json) as string[]).filter(isFunKind);
  return { enabled: row.enabled === 1, leftOut };
}

/** The kinds a contest gives under its settings, in the list's order. */
export const kindsOf = (s: FunSettings): FunKindId[] => FUN_KIND_IDS.filter((k) => !s.leftOut.includes(k));

export interface FunInputsOptions {
  /** A correction's adjustments (pending ones included), replacing those in force. */
  adjustments?: readonly AdjustmentRow[];
  /** Only these entrants (a revision's finalists). */
  players?: ReadonlySet<number>;
}

/**
 * The compiled contest and, per scoring entrant not disqualified from the whole contest, the stored
 * contacts in its window without exclusions (research R2). Null for an unknown contest.
 */
export async function funInputs(
  db: D1Database,
  refStore: RefStore,
  contestId: string,
  now: number,
  opts: FunInputsOptions = {},
): Promise<{ cc: CompiledContest; inputs: FunEntrantInput[] } | null> {
  const loaded = await getContest(db, contestId);
  if (!loaded) return null;
  const sc = await compiledFrom(refStore, loaded.row, loaded.contest, now);
  const adjustments =
    opts.adjustments ??
    (
      await db
        .prepare("SELECT id, player_id, kind, board, amount, phase, published_in, undone_at FROM adjustments WHERE contest_id = ?1 AND kind = 'disqualify'")
        .bind(contestId)
        .all<AdjustmentRow>()
    ).results;
  const disqualified = new Set(adjustments.filter((a) => a.kind === 'disqualify' && a.board === null && isActive(a)).map((a) => a.player_id));
  const inputs: FunEntrantInput[] = [];
  for (const e of await entriesOf(db, contestId)) {
    if (!scoresEntry(e.status) || e.player_status === 'deleted' || disqualified.has(e.player_id)) continue;
    if (opts.players && !opts.players.has(e.player_id)) continue;
    const entrant = await entrantContextFor(db, contestId, e.player_id, now);
    if (!entrant) continue;
    inputs.push({ playerId: e.player_id, callsign: e.callsign, entrant, contacts: await contestContacts(db, sc, e.player_id) });
  }
  return { cc: sc.cc, inputs };
}

/** Who would win each kind now, writing nothing (FR-002). Every kind is shown, whatever the settings. */
export async function funPreview(db: D1Database, refStore: RefStore, contestId: string, now: number, opts: FunInputsOptions = {}): Promise<FunPreview | null> {
  const got = await funInputs(db, refStore, contestId, now, opts);
  if (!got) return null;
  const settings = await funSettings(db, contestId);
  return { contestId, ...settings, entrants: got.inputs.length, kinds: funAwards(got.cc, got.inputs, FUN_KIND_IDS) };
}

export interface SetFunInput {
  contestId: string;
  enabled: boolean;
  leftOut: readonly string[];
  actor: string;
  reason: string;
  now: number;
}

/**
 * Switches a contest's fun awards on or off, leaving out the named kinds (FR-001; research R7).
 * Refused once the contest is final: fun awards are fixed with the results, and a correction works
 * them out again with the settings the contest was finalised with. Audited as `results.fun`.
 */
export async function setFunAwards(db: D1Database, input: SetFunInput): Promise<FunSettings> {
  const reason = input.reason.trim();
  if (!reason || reason.length > 500) throw new AdjustError('VALIDATION_FAILED', 'A reason is needed, of at most 500 characters.');
  const unknown = input.leftOut.filter((k) => !isFunKind(k));
  if (unknown.length) throw new AdjustError('VALIDATION_FAILED', `Unknown fun award ${unknown.join(', ')}. The kinds are: ${FUN_KIND_IDS.join(', ')}.`);
  const row = await db.prepare('SELECT title, status FROM contests WHERE id = ?1').bind(input.contestId).first<{ title: string; status: string }>();
  if (!row) throw new AdjustError('NOT_FOUND', `No contest ${input.contestId}.`);
  if (row.status === 'final') throw new AdjustError('RESULTS_FINAL', 'Fun awards are fixed with the results; publish a correction to recompute them.');
  if (row.status === 'draft') throw new AdjustError('NOT_PUBLISHED', `${row.title} is a draft; publish it before choosing its fun awards.`);
  const leftOut = FUN_KIND_IDS.filter((k) => input.leftOut.includes(k));
  const stored = await db.prepare('SELECT 1 FROM fun_award_settings WHERE contest_id = ?1').bind(input.contestId).first();
  const before = stored ? await funSettings(db, input.contestId) : null;
  await db.batch([
    db
      .prepare(
        `INSERT INTO fun_award_settings (contest_id, enabled, left_out_json, set_by, set_at, reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT (contest_id) DO UPDATE SET enabled = excluded.enabled, left_out_json = excluded.left_out_json, set_by = excluded.set_by,
           set_at = excluded.set_at, reason = excluded.reason`,
      )
      .bind(input.contestId, input.enabled ? 1 : 0, JSON.stringify(leftOut), `organiser:${input.actor}`, input.now, reason),
    db
      .prepare("INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, 'results.fun', ?3, ?4, ?5)")
      .bind(input.now, `organiser:${input.actor}`, input.contestId, reason, JSON.stringify({ enabled: input.enabled, leftOut, before })),
  ]);
  return { enabled: input.enabled, leftOut };
}

/** One stored winner of one kind in a revision (data-model.md). */
export interface FunRow {
  kind: FunKindId;
  seq: number;
  playerId: number;
  callsign: string;
  measure: number;
  figure: string;
  joint: boolean;
}

/** The rows a revision stores, when its contest's fun awards are on (FR-008). */
export async function funRowsFor(db: D1Database, refStore: RefStore, contestId: string, now: number, opts: FunInputsOptions = {}): Promise<FunRow[]> {
  const settings = await funSettings(db, contestId);
  if (!settings.enabled) return [];
  const got = await funInputs(db, refStore, contestId, now, opts);
  if (!got) return [];
  return funAwards(got.cc, got.inputs, kindsOf(settings)).flatMap((k) =>
    k.given
      ? k.winners.map((w, seq) => ({
          kind: k.kind,
          seq,
          playerId: w.playerId,
          callsign: w.callsign,
          measure: w.measure,
          figure: w.figure,
          joint: k.winners.length > 1,
        }))
      : [],
  );
}
