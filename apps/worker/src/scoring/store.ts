/**
 * Worked All's `ImportStore` for radio-kit's import protocol (005 T022; research R2–R4).
 *
 * - **prepare** re-checks every record on the server (constitution IV): shape, normalisation,
 *   station resolution with approved aliases, not in the future, inside an open contest's window.
 *   Contests the entrant hasn't entered are entered automatically when eligible (004 `ensureEntry`).
 * - **applyStatements** stores the minimal contact fields, clears replace exclusions for contacts
 *   sent again, merges the winning credits of every complete entry, and records the first upload.
 * - **afterApply** records the rows written for the daily guard.
 */
import type { ImportStore, StoreContext } from '@sdarc/radio-kit/imports';
import { isOnBoard, type CompiledContest, type Contest, type EngineQso, type EntrantContext, type Scalar } from '@worked-all/rules-engine';
import type { ContestRow } from '../contests/store.js';
import { createJobsStmts } from './jobs.js';
import { loadUploadSnapshot, type SnapshotContest, type UploadSnapshot } from './snapshot.js';
import { preloadLists, type VersionsInForce } from '../refdata/contest-policy.js';
import { ensureEntry, markFirstUploadStmt } from '../entries/service.js';
import type { RefStore } from '../refdata/d1-store.js';
import { compiledFrom } from './contest-cache.js';
import { checkRecords, type Custom } from './checks.js';
import { EXTRA_COLUMNS, keepStored, type ContactRow } from './contacts.js';
import { mapForContest, windowOf } from './map-batch.js';
import { recordWrites } from './usage.js';
import { stageStmt } from '../activity/fold.js';
import { upsertWinnersStmt } from './winners.js';

/** Entries whose contacts earn credits. A withdrawn entry keeps scoring; leaderboards (006) hide it. */
export const scores = (status: string | null | undefined) => status === 'active' || status === 'withdrawn';

export interface Prepared {
  eq: EngineQso;
  row: ContactRow;
  /** Contests whose window the contact falls in (and the entrant may score in). */
  contests: string[];
}

export interface ContestOutcome {
  id: string;
  newCredits: number;
  entered?: true;
  held?: 'incomplete' | 'not-eligible' | 'withdrawn';
  rule?: string;
}

export type { Custom };

export interface ScoringStore extends ImportStore<Prepared> {
  outcomes(): ContestOutcome[];
  /** 032: the last batch's record index → fingerprint, for every record stored or already held (not refused). */
  fingerprints(): ReadonlyMap<number, string>;
}

export function createScoringStore(
  db: D1Database,
  refStore: RefStore,
  player: { playerId: number; callsign: string },
  now: number,
  opts: { handEntered?: boolean } = {},
): ScoringStore {
  let open: SnapshotContest[] = [];
  let snap: UploadSnapshot | null = null;
  /** Entry facts for contests entered during this request (ensureEntry). */
  const entered = new Map<string, SnapshotContest['entry']>();
  const kept = new Map<number, string>();
  const outcome = new Map<string, ContestOutcome>();
  /** Contest id → the entrant's main board (for new-credit counts). */
  const boardOf = new Map<string, string>();
  /** Contests whose stored custom values this batch changes (rebuilt by a `custom` job). */
  const changedCustom = new Set<string>();
  /** Contest id → entry status after ensureEntry. */
  const status = new Map<string, 'active' | 'incomplete' | 'withdrawn'>();
  /** 016 (research R2, R12): the stored optional fields of contacts this batch sends again. */
  const storedOptional = new Map<string, Partial<ContactRow>>();
  /** A contact sent again is scored with what is stored, so the upload gives what a rebuild gives. */
  const asStored = (eq: EngineQso): EngineQso => {
    const old = storedOptional.get(eq.fingerprint);
    return old ? keepStored(eq, old) : eq;
  };

  return {
    outcomes: () => [...outcome.values()],
    fingerprints: () => kept,

    async prepare(records) {
      snap = await loadUploadSnapshot(db, player, now);
      open = snap.open;
      const aliases = snap.aliases;
      const checked = checkRecords(records, {
        now,
        callsign: player.callsign,
        aliases,
        fingerprintCallsign: snap.fingerprintCallsign,
        windows: open.map((c) => ({ id: c.row.id, w: windowOf(c.contest) })),
      });
      const rejections = checked.rejections;
      const candidates = checked.candidates;
      const withCustomValues = candidates.filter((c) => c.hasCustom).map((c) => c.index);

      // Custom values (§7.3): each must name a field of an open contest and be in its list.
      if (withCustomValues.length) {
        const fields = await customFieldsOf(refStore, open, now, (id) => open.find((o) => o.row.id === id)?.versions ?? undefined);
        for (let i = candidates.length - 1; i >= 0; i--) {
          const cd = candidates[i]!;
          if (!withCustomValues.includes(cd.index)) continue;
          const problem = customProblem(JSON.parse(cd.row.custom_json) as Custom, fields);
          if (problem) {
            rejections.push({ index: cd.index, code: 'CUSTOM_VALUE_INVALID' });
            candidates.splice(i, 1);
          }
        }
        // Values that change what's stored need the contest rebuilt (a credit may move).
        const sent = candidates.filter((cd) => withCustomValues.includes(cd.index));
        if (sent.length) {
          const stored = (
            await db
              .prepare('SELECT fingerprint, custom_json FROM contacts WHERE player_id = ?1 AND fingerprint IN (SELECT value FROM json_each(?2))')
              .bind(player.playerId, JSON.stringify(sent.map((cd) => cd.eq.fingerprint)))
              .all<{ fingerprint: string; custom_json: string }>()
          ).results;
          const before = new Map(stored.map((x) => [x.fingerprint, JSON.parse(x.custom_json) as Custom]));
          for (const cd of sent) {
            const old = before.get(cd.eq.fingerprint);
            if (!old) continue;
            for (const [contest, values] of Object.entries(JSON.parse(cd.row.custom_json) as Custom))
              if (Object.entries(values).some(([k, v]) => old[contest]?.[k] !== undefined && old[contest]![k] !== v)) changedCustom.add(contest);
          }
        }
      }

      // Entry hooks (004 FR-018, FR-020): enter eligible entrants on their first upload.
      const touched = new Set(candidates.flatMap((c) => c.contests));
      for (const c of open) {
        if (!touched.has(c.row.id)) continue;
        if (c.entryStatus) {
          status.set(c.row.id, c.entryStatus);
          continue;
        }
        const r = await ensureEntry(db, c.row.id, player, now);
        if (r.ok) {
          status.set(c.row.id, r.entry.status);
          entered.set(c.row.id, { grp: r.entry.group, declarations: r.entry.declarations, firstUploadAt: null });
          outcome.set(c.row.id, { id: c.row.id, newCredits: 0, ...(r.created ? { entered: true as const } : {}) });
        } else outcome.set(c.row.id, { id: c.row.id, newCredits: 0, held: 'not-eligible', rule: r.rule });
      }

      const accepted: Prepared[] = [];
      const seen = new Set<string>();
      kept.clear();
      let inBatchDuplicates = 0;
      for (const c of candidates) {
        const contests = c.contests.filter((id) => status.has(id));
        if (!contests.length) {
          rejections.push({ index: c.index, code: 'OUTSIDE_OPEN_CONTESTS' });
          continue;
        }
        kept.set(c.index, c.eq.fingerprint);
        if (seen.has(c.eq.fingerprint)) {
          inBatchDuplicates++;
          continue;
        }
        seen.add(c.eq.fingerprint);
        accepted.push({ eq: c.eq, row: c.row, contests });
      }
      rejections.sort((a, b) => a.index - b.index);
      const affected = [...new Set(accepted.flatMap((a) => a.contests))].sort();
      for (const id of affected) {
        const s = status.get(id)!;
        const o = outcome.get(id) ?? { id, newCredits: 0 };
        if (s === 'incomplete') o.held = s;
        outcome.set(id, o);
      }
      return { accepted, rejections, fingerprints: accepted.map((a) => a.eq.fingerprint), affectedScopes: affected, inBatchDuplicates };
    },

    async countExisting(d, playerId, fingerprints) {
      // 016 (research R2): the same query also reads what is stored for contacts sent again, so
      // scoring them costs no extra D1 query (the Free plan's per-batch budget).
      const rows = (
        await d
          .prepare(`SELECT fingerprint, ${FILLED_ON_REPEAT.join(', ')} FROM contacts WHERE player_id = ?1 AND fingerprint IN (SELECT value FROM json_each(?2))`)
          .bind(playerId, JSON.stringify(fingerprints))
          .all<Partial<ContactRow> & { fingerprint: string }>()
      ).results;
      storedOptional.clear();
      for (const r of rows) storedOptional.set(r.fingerprint, r);
      return rows.length;
    },

    async applyStatements(accepted, ctx) {
      if (!accepted.length) return [];
      // 030: each scheme's new contacts, staged before the contacts are written (activity/fold.ts).
      const staged = open.flatMap((c) => {
        const fps = accepted.filter((a) => a.contests.includes(c.row.id)).map((a) => a.eq.fingerprint);
        return fps.length ? [stageStmt(db, ctx.importId, ctx.playerId, c.row.id, fps)] : [];
      });
      const stmts: D1PreparedStatement[] = [
        ...staged,
        upsertContactsStmt(
          db,
          ctx,
          accepted.map((a) => a.row),
          opts.handEntered ? 1 : 0,
        ),
        clearExclusionsStmt(db, ctx.playerId, accepted),
      ];
      await preloadLists(
        refStore,
        open.flatMap((c) => (c.versions ? [c.versions] : [])),
      );
      for (const c of open) {
        const id = c.row.id;
        const mine = accepted.filter((a) => a.contests.includes(id));
        if (!mine.length) continue;
        stmts.push(markFirstUploadStmt(db, id, ctx.playerId, ctx.now));
        if (!scores(status.get(id))) continue;
        const sc = await compiledFrom(refStore, c.row, c.contest, ctx.now, c.versions ?? undefined);
        const entrant = snap!.contextFor(id, entered.get(id) ?? undefined);
        if (!entrant) continue;
        boardOf.set(id, mainBoardFor(sc.cc, entrant));
        const s = upsertWinnersStmt(
          db,
          id,
          ctx.playerId,
          mapForContest(
            sc.cc,
            mine.map((m) => withCustom(asStored(m.eq), m.row, id)),
            entrant,
          ),
        );
        if (s) stmts.push(s);
      }
      return stmts;
    },

    async afterApply(results, ctx) {
      await recordWrites(db, results, ctx.now, ctx.request.batchIndex === 0 ? 1 : 0);
      const rebuild = [...changedCustom].filter((id) => scores(status.get(id)));
      if (rebuild.length)
        await db.batch(
          rebuild.flatMap((id) => createJobsStmts(db, { contestId: id, playerIds: [ctx.playerId], cause: 'custom', requestId: null, now: ctx.now })),
        );
      const counts = [...outcome.values()].filter((o) => !o.held && open.some((x) => x.row.id === o.id));
      if (counts.length) {
        const pairs = counts.map((o) => ({ c: o.id, b: boardOf.get(o.id) ?? mainBoard(open.find((x) => x.row.id === o.id)!.contest) }));
        const n = await newCreditsMany(db, pairs, ctx.playerId, ctx.importId);
        for (const o of counts) o.newCredits = n.get(o.id) ?? 0;
      }
    },

    finaliseReplaceStatements(ctx) {
      // US3: contacts held in a replaced contest's period that this upload didn't send are
      // excluded from that contest (they stay stored, and still count elsewhere). The finish
      // call then rebuilds the contest with a `replace` job.
      return [
        db
          .prepare(
            `INSERT OR IGNORE INTO contact_exclusions (player_id, contest_id, fingerprint, created_at, import_id)
             SELECT c.player_id, k.id, c.fingerprint, ?3, ?2 FROM contacts c JOIN contests k ON k.id IN (SELECT value FROM json_each(?4))
              WHERE c.player_id = ?1 AND (c.last_import_id IS NULL OR c.last_import_id <> ?2) AND c.qso_at >= k.starts_at AND c.qso_at < k.ends_at
                AND ${ctx.guard.sql}`,
          )
          .bind(ctx.playerId, ctx.importId, ctx.now, JSON.stringify(ctx.scopes), ...ctx.guard.params),
      ];
    },
  };
}

function withCustom(eq: EngineQso, row: ContactRow, contestId: string): EngineQso {
  const custom = (JSON.parse(row.custom_json) as Custom)[contestId];
  return custom ? { ...eq, custom } : eq;
}

const CONTACT_FIELDS = [
  'fingerprint',
  'station_call',
  'station_source',
  'operator',
  'worked_call',
  'qso_at',
  'band',
  'band_rx',
  'mode',
  'submode',
  'grid',
  'my_grid',
  'prop_mode',
  'sat_name',
  'pota_ref',
  'sota_ref',
  'wwff_ref',
  'iota',
  'sig',
  'sig_info',
  'state',
  'cnty',
  'tx_pwr',
  'my_pota_ref',
  'my_sota_ref',
  'my_wwff_ref',
  'custom_json',
] as const;

/** 016 (research R2): optional columns a repeat upload fills when empty, and never overwrites. */
const FILLED_ON_REPEAT = [...EXTRA_COLUMNS.map(([, col]) => col), 'tx_pwr'] as const;

/**
 * Stores contacts (one statement for a batch). A stored contact keeps its first `created_at`, its
 * arrival; `createdAt: 'qso'` (025 research R2) dates a new contact's arrival at the contact itself,
 * for a re-run of a finished contest, so no imported contact counts as late.
 */
export function upsertContactsStmt(
  db: D1Database,
  ctx: Pick<StoreContext, 'playerId' | 'importId' | 'now'>,
  rows: readonly ContactRow[],
  handEntered: 0 | 1,
  opts: { createdAt?: 'now' | 'qso' } = {},
): D1PreparedStatement {
  const cols = CONTACT_FIELDS.join(', ');
  const vals = CONTACT_FIELDS.map((f) => `json_extract(value, '$.${f}')`).join(', ');
  const createdAt = opts.createdAt === 'qso' ? "json_extract(value, '$.qso_at')" : '?3';
  return db
    .prepare(
      `INSERT INTO contacts (player_id, ${cols}, hand_entered, first_import_id, last_import_id, created_at, updated_at)
       SELECT ?1, ${vals}, ?5, ?2, ?2, ${createdAt}, ?3 FROM json_each(?4) WHERE true
       ON CONFLICT (player_id, fingerprint) DO UPDATE SET
         last_import_id = excluded.last_import_id,
         ${FILLED_ON_REPEAT.map((c) => `${c} = COALESCE(contacts.${c}, excluded.${c})`).join(',\n         ')},
         custom_json = CASE WHEN excluded.custom_json = '{}' THEN contacts.custom_json ELSE json_patch(contacts.custom_json, excluded.custom_json) END,
         updated_at = excluded.updated_at`,
    )
    .bind(ctx.playerId, ctx.importId, ctx.now, JSON.stringify(rows), handEntered);
}

/** Custom fields per open contest: field id → allowed values (null when any value is allowed). */
export type CustomFields = Map<string, Map<string, ReadonlySet<Scalar> | null>>;

export async function customFieldsOf(
  refStore: RefStore,
  contests: { row: ContestRow; contest: Contest }[],
  now: number,
  versions?: (id: string) => VersionsInForce | undefined,
): Promise<CustomFields> {
  const out: CustomFields = new Map();
  for (const c of contests) {
    if (!c.contest.customFields?.length) continue;
    const sc = await compiledFrom(refStore, c.row, c.contest, now, versions?.(c.row.id));
    out.set(c.row.id, new Map(sc.cc.customFields.map((f) => [f.id, f.members])));
  }
  return out;
}

/** Why custom values can't be accepted, or null. */
export function customProblem(custom: Custom, fields: CustomFields): { contest: string; field: string } | null {
  for (const [contest, values] of Object.entries(custom)) {
    const f = fields.get(contest);
    for (const [field, value] of Object.entries(values)) {
      if (!f?.has(field)) return { contest, field };
      const members = f.get(field);
      if (members && !members.has(value)) return { contest, field };
    }
  }
  return null;
}

function clearExclusionsStmt(db: D1Database, playerId: number, accepted: Prepared[]): D1PreparedStatement {
  return (
    db
      // An organiser's disallowance (007) stays when the entrant sends the contact again.
      .prepare('DELETE FROM contact_exclusions WHERE player_id = ?1 AND adjustment_id IS NULL AND fingerprint IN (SELECT value FROM json_each(?2))')
      .bind(playerId, JSON.stringify(accepted.map((a) => a.eq.fingerprint)))
  );
}

/** `newCreditsOf` for several (contest, board) pairs in one query. */
export async function newCreditsMany(db: D1Database, pairs: { c: string; b: string }[], playerId: number, importId: string): Promise<Map<string, number>> {
  const r = await db
    .prepare(
      `SELECT c.contest_id AS id, COUNT(*) AS n FROM credits c JOIN contacts k ON k.player_id = c.player_id AND k.fingerprint = c.fingerprint
        WHERE c.contest_id IN (SELECT json_extract(value, '$.c') FROM json_each(?3)) AND c.player_id = ?1
          AND k.first_import_id = ?2 AND c.key NOT LIKE '#%'
          AND (c.contest_id || '|' || c.board) IN (SELECT json_extract(value, '$.c') || '|' || json_extract(value, '$.b') FROM json_each(?3))
        GROUP BY c.contest_id`,
    )
    .bind(playerId, importId, JSON.stringify(pairs))
    .all<{ id: string; n: number }>();
  return new Map(r.results.map((x) => [x.id, x.n]));
}

/** The contest's main leaderboard: the first listed. */
export const mainBoard = (contest: Contest) => contest.leaderboards[0]!.id;

/** The entrant's main leaderboard: the first one they are on (e.g. their power category), else the first. */
export function mainBoardFor(cc: CompiledContest, entrant: EntrantContext): string {
  return cc.contest.leaderboards.find((b) => isOnBoard(cc, b.id, entrant))?.id ?? mainBoard(cc.contest);
}

/** Credits on a board now held by contacts first sent in this import. */
export async function newCreditsOf(db: D1Database, contestId: string, board: string, playerId: number, importId: string): Promise<number> {
  const r = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM credits c JOIN contacts k ON k.player_id = c.player_id AND k.fingerprint = c.fingerprint
        WHERE c.contest_id = ?1 AND c.board = ?4 AND c.player_id = ?2 AND k.first_import_id = ?3 AND c.key NOT LIKE '#%'`,
    )
    .bind(contestId, playerId, importId, board)
    .first<{ n: number }>();
  return r?.n ?? 0;
}
