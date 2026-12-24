/**
 * Everything an upload request needs about the contests open to an entrant, read in one D1 batch
 * (005 T049, research R4: the per-request query budget). Versions in force and entrant contexts
 * are then computed in memory with the same functions 003/004 use (`versionsFrom`,
 * `listsFromRows`, `contextFrom`), so results equal the one-contest-at-a-time path.
 */
import type { Contest, EntrantContext } from '@worked-all/rules-engine';
import type { ContestRow } from '../contests/store.js';
import { BingoSeedMissing, drawCard } from '../entries/card.js';
import { contextFrom, heldInOrder, listsFromRows, memberPeriodsSql, type ListPeriodRow } from '../entries/context.js';
import { listVersionFrom, versionsFrom, type VersionsInForce } from '../refdata/contest-policy.js';
import { appliedRow, policyRow } from '../refdata/d1-store.js';

export interface SnapshotContest {
  row: ContestRow;
  contest: Contest;
  entryStatus: 'incomplete' | 'active' | 'withdrawn' | null;
  entry: { grp: string | null; declarations: Record<string, string>; firstUploadAt: number | null } | null;
  versions: VersionsInForce | null;
}

export interface UploadSnapshot {
  open: SnapshotContest[];
  aliases: string[];
  /** 040 (research R4): the station part of fingerprints for records with no station callsign. */
  fingerprintCallsign: string;
  /** The engine's entrant context for a contest, from the loaded rows (null without an entry). */
  contextFor(contestId: string, entry?: SnapshotContest['entry']): EntrantContext | null;
}

const OPEN = `(c.status = 'open' OR c.status = 'closed') AND ?2 < c.uploads_close_at`;

export async function loadUploadSnapshot(db: D1Database, player: { playerId: number; callsign: string }, now: number): Promise<UploadSnapshot> {
  const [contests, policies, applied, lists, periods, aliases, seeds, identity] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT c.id, c.title, c.status, c.rules_json, c.rules_hash, c.starts_at, c.ends_at, c.uploads_close_at,
                e.status AS entry_status, e.grp, e.declarations_json, e.first_upload_at
           FROM contests c LEFT JOIN entries e ON e.contest_id = c.id AND e.player_id = ?1
          WHERE ${OPEN} ORDER BY c.starts_at, c.id`,
      )
      .bind(player.playerId, now),
    db.prepare(`SELECT r.* FROM contest_refdata r JOIN contests c ON c.id = r.contest_id WHERE ${OPEN.replace('?2', '?1')}`).bind(now),
    db
      .prepare(`SELECT a.* FROM contest_refdata_applied a JOIN contests c ON c.id = a.contest_id WHERE ${OPEN.replace('?2', '?1')} ORDER BY a.applied_at, a.id`)
      .bind(now),
    db.prepare('SELECT name, revision FROM lists'),
    db.prepare(memberPeriodsSql).bind(player.callsign, now, player.playerId),
    db.prepare("SELECT callsign FROM player_aliases WHERE player_id = ?1 AND status = 'approved' ORDER BY callsign").bind(player.playerId),
    // 011: Bingo seeds of the open contests and this player's stored cards (cards are deterministic,
    // so a card not yet stored is drawn in memory; the entry path stores it).
    db
      .prepare(
        `SELECT s.contest_id, s.seed, s.members, b.targets FROM contest_seeds s JOIN contests c ON c.id = s.contest_id
           LEFT JOIN bingo_cards b ON b.contest_id = s.contest_id AND b.player_id = ?1
          WHERE ${OPEN}`,
      )
      .bind(player.playerId, now),
    // 040: the registered callsign, fixed at registration (absent only for a row the migration missed).
    db.prepare('SELECT fingerprint_callsign FROM player_identity WHERE player_id = ?1').bind(player.playerId),
  ]);
  const fingerprintCallsign = (identity!.results[0] as { fingerprint_callsign: string } | undefined)?.fingerprint_callsign ?? player.callsign;
  const seedOf = new Map((seeds!.results as { contest_id: string; seed: string; members: string; targets: string | null }[]).map((s) => [s.contest_id, s]));
  const revisions = new Map((lists!.results as { name: string; revision: number }[]).map((l) => [l.name, l.revision]));
  const policyOf = new Map((policies!.results as Record<string, unknown>[]).map((r) => [String(r.contest_id), policyRow(r)]));
  const appliedRows = (applied!.results as Record<string, unknown>[]).map(appliedRow);
  const memberRows = periods!.results as unknown as ListPeriodRow[];
  const aliasList = (aliases!.results as { callsign: string }[]).map((a) => a.callsign);

  const open: SnapshotContest[] = (contests!.results as Record<string, unknown>[]).map((r) => {
    const row: ContestRow = {
      id: String(r.id),
      title: String(r.title),
      status: r.status as ContestRow['status'],
      rules_json: String(r.rules_json),
      rules_hash: String(r.rules_hash),
      starts_at: Number(r.starts_at),
      ends_at: Number(r.ends_at),
      uploads_close_at: Number(r.uploads_close_at),
    };
    const p = policyOf.get(row.id);
    const entryStatus = (r.entry_status ?? null) as SnapshotContest['entryStatus'];
    return {
      row,
      contest: JSON.parse(row.rules_json) as Contest,
      entryStatus,
      entry: entryStatus
        ? {
            grp: (r.grp ?? null) as string | null,
            declarations: JSON.parse(String(r.declarations_json ?? '{}')) as Record<string, string>,
            firstUploadAt: (r.first_upload_at ?? null) as number | null,
          }
        : null,
      versions: p
        ? versionsFrom(
            p,
            appliedRows.filter((a) => a.contestId === row.id),
            (name) => listVersionFrom(name, revisions.get(name)),
            now,
          )
        : null,
    };
  });

  return {
    open,
    aliases: aliasList,
    fingerprintCallsign,
    contextFor(contestId, entry) {
      const c = open.find((o) => o.row.id === contestId);
      const e = entry ?? c?.entry;
      if (!c || !e) return null;
      let card: string[] | undefined;
      if (c.contest.bingo) {
        const s = seedOf.get(contestId);
        if (!s) throw new BingoSeedMissing(contestId);
        card = s.targets
          ? (JSON.parse(s.targets) as string[])
          : drawCard(c.contest, { seed: s.seed, members: JSON.parse(s.members) as string[] }, player.callsign);
      }
      return contextFrom(
        c.contest,
        { playerId: player.playerId, callsign: player.callsign, aliases: aliasList, grp: e.grp, declarations: e.declarations, firstUploadAt: e.firstUploadAt },
        listsFromRows(c.contest, memberRows, heldInOrder(player.callsign, aliasList)),
        now,
        card,
      );
    },
  };
}
