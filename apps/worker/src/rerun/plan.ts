/**
 * 025 (contracts/cli.md; research R1, R4, R5, R8): what a re-run would do, and every reason it
 * can't. Reads only. Each entrant's records get the upload's own checks against the target
 * contest's window, dated at the contact (R2). The dry run reports this plan; a real run refuses
 * on any problem in it, before writing anything.
 */
import { holderOf } from '../entrants/aliases.js';
import type { Contest } from '@worked-all/rules-engine';
import { getContest, type ContestRow, type LoadedContest } from '../contests/store.js';
import { rerunContestRefusal, rerunEligibility } from '../entries/service.js';
import type { RefStore } from '../refdata/d1-store.js';
import { checkRecords, type CheckedRecord } from '../scoring/checks.js';
import { couldCount, windowOf } from '../scoring/map-batch.js';
import type { RerunCode, Source, SourceEntrant } from './source.js';

export interface RerunInput {
  contestId: string;
  source: Source;
  now: number;
  /** Deleted accounts that may be restored and used (R5). */
  restore?: string[];
  /** Other contests not yet final that the contacts may also count for (R8). */
  alsoCountsFor?: string[];
  /** A dry run for a contest not yet registered: its rules, scored with the current list versions (R3). */
  rules?: Contest;
}

export interface Problem {
  code: RerunCode;
  message: string;
  callsign?: string;
}

export interface PlannedEntrant {
  callsign: string;
  group: string | null;
  declarations: Record<string, string>;
  status: 'active' | 'incomplete';
  playerId: number | null;
  account: 'new' | 'existing' | 'restore';
  /** Approved aliases: the account's own plus the source's new ones. */
  aliases: string[];
  /** The source's aliases the import will approve on the record. */
  newAliases: string[];
  eligible: boolean;
  rule?: string;
  /** Records that pass the checks, one per contact (duplicates across the entrant's logs dropped). */
  accepted: CheckedRecord[];
  /** Fingerprints of accepted contacts already stored for this account. */
  stored: Set<string>;
  alreadyStored: number;
  /** Refusal code → records. */
  refused: Record<string, number>;
  duplicates: number;
  firstContactAt: number | null;
  /** An earlier run of this contest's re-run already brought this entrant in. */
  resumed: boolean;
  source: SourceEntrant;
}

export interface RerunPlan {
  contest: { id: string; title: string; status: string; stored: boolean };
  loaded: LoadedContest;
  entrants: PlannedEntrant[];
  otherContests: string[];
  /** Logs with no entrant, and entrants with no log. */
  unmatched: Source['unmatched'];
  problems: Problem[];
  toStore: number;
  alreadyStored: number;
  refused: number;
}

interface PlayerRow {
  id: number;
  callsign: string;
  status: string;
  /** 040: null only for a row the migration missed. */
  fingerprint_callsign: string | null;
}

/** A stand-in row for rules not yet registered (dry run only). */
function draftRow(contest: Contest): ContestRow {
  const epoch = (iso: string) => Math.floor(Date.parse(iso) / 1000);
  return {
    id: contest.id,
    title: contest.title,
    status: 'closed',
    rules_json: JSON.stringify(contest),
    rules_hash: `dry-run:${contest.id}`,
    starts_at: epoch(contest.period.start),
    ends_at: epoch(contest.period.end),
    uploads_close_at: epoch(contest.period.uploadsCloseAt ?? contest.period.end),
  };
}

async function otherWindows(db: D1Database, contestId: string) {
  const rows = (
    await db.prepare("SELECT id FROM contests WHERE id <> ?1 AND status NOT IN ('draft', 'final') ORDER BY id").bind(contestId).all<{ id: string }>()
  ).results;
  const out: { id: string; w: ReturnType<typeof windowOf> }[] = [];
  for (const r of rows) {
    const c = await getContest(db, r.id);
    if (c) out.push({ id: r.id, w: windowOf(c.contest) });
  }
  return out;
}

export async function planRerun(db: D1Database, _refStore: RefStore, input: RerunInput): Promise<RerunPlan> {
  const { now, source } = input;
  const problems: Problem[] = [];
  const stored = input.rules ? null : await getContest(db, input.contestId);
  const loaded: LoadedContest | null = stored ?? (input.rules ? { row: draftRow(input.rules), contest: input.rules } : null);
  const refused = input.rules && !stored ? null : rerunContestRefusal(loaded, now);
  if (refused) problems.push({ code: refused.code, message: refused.message });
  if (!loaded)
    return {
      contest: { id: input.contestId, title: input.contestId, status: 'none', stored: false },
      loaded: null as never,
      entrants: [],
      otherContests: [],
      unmatched: source.unmatched,
      problems,
      toStore: 0,
      alreadyStored: 0,
      refused: 0,
    };

  if (source.unmatched.logs.length || source.unmatched.entrants.length)
    problems.push({
      code: 'UNMATCHED_FILES',
      message: [
        source.unmatched.logs.length ? `Logs without an entrant: ${source.unmatched.logs.join(', ')}.` : '',
        source.unmatched.entrants.length ? `Entrants without a log: ${source.unmatched.entrants.join(', ')}.` : '',
      ]
        .filter(Boolean)
        .join(' '),
    });

  const target = [{ id: loaded.row.id, w: windowOf(loaded.contest) }];
  const restore = new Set((input.restore ?? []).map((c) => c.trim().toUpperCase()));
  const calls = source.entrants.map((e) => e.callsign);
  const players = new Map(
    (
      await db
        .prepare(
          `SELECT p.id, p.callsign, p.status, i.fingerprint_callsign FROM players p LEFT JOIN player_identity i ON i.player_id = p.id
            WHERE p.callsign IN (SELECT value FROM json_each(?1))`,
        )
        .bind(JSON.stringify(calls))
        .all<PlayerRow>()
    ).results.map((p) => [p.callsign, p]),
  );
  const ids = [...players.values()].map((p) => p.id);
  const entries = new Set(
    (
      await db
        .prepare('SELECT player_id FROM entries WHERE contest_id = ?1 AND player_id IN (SELECT value FROM json_each(?2))')
        .bind(loaded.row.id, JSON.stringify(ids))
        .all<{ player_id: number }>()
    ).results.map((r) => r.player_id),
  );
  const earlier = new Set(
    (
      await db
        .prepare('SELECT player_id FROM rerun_entrants WHERE contest_id = ?1 AND player_id IN (SELECT value FROM json_each(?2))')
        .bind(loaded.row.id, JSON.stringify(ids))
        .all<{ player_id: number }>()
    ).results.map((r) => r.player_id),
  );

  const entrants: PlannedEntrant[] = [];
  for (const e of source.entrants) {
    const p = players.get(e.callsign) ?? null;
    let account: PlannedEntrant['account'] = p ? 'existing' : 'new';
    if (p?.status === 'deleted') {
      if (restore.has(e.callsign)) account = 'restore';
      else
        problems.push({
          code: 'ACCOUNT_DELETED',
          callsign: e.callsign,
          message: `${e.callsign}'s account was deleted; name it with --restore ${e.callsign} to restore and use it.`,
        });
    }
    const resumed = !!p && earlier.has(p.id);
    if (p && entries.has(p.id) && !resumed)
      problems.push({ code: 'OWN_ENTRY', callsign: e.callsign, message: `${e.callsign} already has an entry of their own in ${loaded.row.title}.` });
    const own =
      p && account !== 'restore'
        ? (
            await db
              .prepare("SELECT callsign FROM player_aliases WHERE player_id = ?1 AND status = 'approved' ORDER BY callsign")
              .bind(p.id)
              .all<{ callsign: string }>()
          ).results.map((a) => a.callsign)
        : [];
    // The source's aliases: refused when someone else holds the callsign, as an organiser's alias would be.
    const newAliases: string[] = [];
    for (const a of e.aliases ?? []) {
      if (own.includes(a)) continue;
      const held = await holderOf(db, a);
      if (held && held.playerId !== p?.id)
        problems.push({
          code: 'ALIAS_UNAVAILABLE',
          callsign: e.callsign,
          message: held.kind === 'registered' ? `${a} is registered to ${held.holder}.` : `${a} is already an alias of ${held.holder}.`,
        });
      else newAliases.push(a);
    }
    const aliases = [...own, ...newAliases].sort();
    const eligibility = await rerunEligibility(
      db,
      loaded,
      { playerId: p?.id ?? null, callsign: e.callsign, aliases },
      { group: e.group ?? null, declarations: e.declarations ?? {} },
      now,
    );
    if (!eligibility.ok) problems.push({ code: eligibility.code, callsign: e.callsign, message: eligibility.message });

    // 040 (research R4): an existing account's assumed records match its stored contacts after a switch.
    const fingerprintCallsign = p?.fingerprint_callsign ?? e.callsign;
    const checked = checkRecords(e.records, { now, callsign: e.callsign, aliases, fingerprintCallsign, windows: target, receivedAt: 'qso' });
    const refusedCodes: Record<string, number> = {};
    for (const r of checked.rejections) refusedCodes[r.code] = (refusedCodes[r.code] ?? 0) + 1;
    const seen = new Set<string>();
    const accepted: CheckedRecord[] = [];
    for (const c of checked.candidates) {
      if (seen.has(c.eq.fingerprint)) continue;
      seen.add(c.eq.fingerprint);
      accepted.push(c);
    }
    const already = new Set<string>();
    if (p && accepted.length)
      for (const r of (
        await db
          .prepare('SELECT fingerprint FROM contacts WHERE player_id = ?1 AND fingerprint IN (SELECT value FROM json_each(?2))')
          .bind(p.id, JSON.stringify(accepted.map((a) => a.eq.fingerprint)))
          .all<{ fingerprint: string }>()
      ).results)
        already.add(r.fingerprint);
    entrants.push({
      callsign: e.callsign,
      group: eligibility.ok ? eligibility.group : null,
      declarations: eligibility.ok ? eligibility.declarations : {},
      status: eligibility.ok ? eligibility.status : 'active',
      playerId: p?.id ?? null,
      account,
      aliases,
      newAliases,
      eligible: eligibility.ok,
      ...(!eligibility.ok && eligibility.rule ? { rule: eligibility.rule } : {}),
      accepted,
      stored: already,
      alreadyStored: already.size,
      refused: refusedCodes,
      duplicates: checked.candidates.length - accepted.length,
      firstContactAt: accepted.length ? Math.min(...accepted.map((a) => a.eq.qso.qsoAt)) : null,
      resumed,
      source: e,
    });
  }

  // R8: contacts are stored once per entrant and count in every contest whose window they fall in.
  const also = new Set(input.alsoCountsFor ?? []);
  const others = await otherWindows(db, loaded.row.id);
  const otherContests = others.filter(({ w }) => entrants.some((e) => e.accepted.some((a) => couldCount(w, a.eq.qso)))).map((o) => o.id);
  const unnamed = otherContests.filter((id) => !also.has(id));
  if (unnamed.length)
    problems.push({
      code: 'OTHER_CONTESTS',
      message: `These contacts would also count in ${unnamed.join(', ')}, not yet final. Name each with --also-counts-for to accept that.`,
    });

  return {
    contest: { id: loaded.row.id, title: loaded.row.title, status: loaded.row.status, stored: !!stored },
    loaded,
    entrants,
    otherContests,
    unmatched: source.unmatched,
    problems,
    toStore: entrants.reduce((n, e) => n + e.accepted.length - e.alreadyStored, 0),
    alreadyStored: entrants.reduce((n, e) => n + e.alreadyStored, 0),
    refused: entrants.reduce((n, e) => n + Object.values(e.refused).reduce((a, b) => a + b, 0), 0),
  };
}
