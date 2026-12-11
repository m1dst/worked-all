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
