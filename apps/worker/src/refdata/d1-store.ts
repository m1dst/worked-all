/**
 * The reference-data store over D1 (specs/003-reference-data/data-model.md). Used by the Worker's
 * scheduled jobs and, through radio-kit's `openD1`, by the organiser CLI: one implementation,
 * prepared statements with bound parameters only (constitution VII, research R14).
 *
 * Reads are async methods. Writes are statement builders (`…Stmt`) so a service can apply several
 * changes atomically with `store.batch([...])`, which D1 counts as one query.
 */
import { keyOf, type ContestRefPolicy, type JobName, type ListPolicy, type OpenPeriod, type Override, type Period, type SyncPlan } from '@worked-all/refdata';

export interface CountryVersionRow {
  id: string;
  marker: string;
  sourceUrl: string;
  retrievedAt: number;
  sha256: string;
  entityCount: number;
  prefixCount: number;
  exactCount: number;
  /** Present only when asked for (≈266 KB). */
  compiledJson?: string;
  summaryJson: string | null;
  previousId: string | null;
}

export type Stage = 'fetched' | 'parsed' | 'diffed' | 'applied';

export interface StagingRow {
  marker: string;
  sourceUrl: string;
  retrievedAt: number;
  etag: string | null;
  lastModified: string | null;
  rawText: string | null;
  /** Of the raw file, computed when it is fetched. */
  sha256: string | null;
  stage: Stage;
  versionId: string | null;
  cursor: string | null;
}

export type RefusalReason = 'unreachable' | 'http-error' | 'parse-error' | 'not-newer' | 'entity-count-collapsed' | 'prefix-count-collapsed' | 'too-large';

export interface RefusalRow {
  id: number;
  at: number;
  reason: RefusalReason;
  seenMarker: string | null;
  detail: string;
}

export interface ListRow {
  name: string;
  kind: 'synced' | 'managed';
  revision: number;
  updatedAt: number;
}

export interface OverrideRow extends Override {
  list: string;
  reason: string;
  author: string;
  createdAt: number;
  withdrawnAt: number | null;
  withdrawnBy: string | null;
}

export type SyncStatus = 'running' | 'applied' | 'held' | 'failed' | 'superseded' | 'confirmed';

export interface SyncCounts {
  rowsRead: number;
  added: number;
  removed: number;
  rejected: number;
  normalised: number;
  unchanged: number;
}

export interface SyncRunRow extends SyncCounts {
  id: number;
  list: string;
  source: string;
  startedAt: number;
  finishedAt: number | null;
  status: SyncStatus;
  reason: string | null;
  reportJson: string | null;
  planJson: string | null;
}

export interface AppliedRow {
  contestId: string;
  kind: 'country' | 'list';
  name: string;
  version: string;
  appliedAt: number;
}

export interface ChangelogRow {
  id: number;
  contestId: string;
  at: number;
  kind: string;
  text: string;
  detailJson: string | null;
}

export interface RescoreRow {
  id: number;
  contestId: string;
  kind: 'country' | 'list';
  detailJson: string;
  createdAt: number;
  doneAt: number | null;
}

export interface JobStateRow {
  job: JobName;
  nextRunAt: number;
  lastRunAt: number | null;
  lastStatus: string | null;
  lastReason: string | null;
  cursor: string | null;
  /** 015: consecutive failed runs (migration 0008). */
  failures: number;
}

export interface AuditRow {
  id: number;
  at: number;
  actor: string;
  action: string;
  target: string;
  reason: string | null;
  detailJson: string | null;
}

type Row = Record<string, unknown>;
const num = (v: unknown) => v as number;
const str = (v: unknown) => v as string;
const nstr = (v: unknown) => (v ?? null) as string | null;
const nnum = (v: unknown) => (v ?? null) as number | null;

const VERSION_COLS = 'id, marker, source_url, retrieved_at, sha256, entity_count, prefix_count, exact_count, summary_json, previous_id';

function versionRow(r: Row): CountryVersionRow {
  const v: CountryVersionRow = {
    id: str(r.id),
    marker: str(r.marker),
    sourceUrl: str(r.source_url),
    retrievedAt: num(r.retrieved_at),
    sha256: str(r.sha256),
    entityCount: num(r.entity_count),
    prefixCount: num(r.prefix_count),
    exactCount: num(r.exact_count),
    summaryJson: nstr(r.summary_json),
    previousId: nstr(r.previous_id),
  };
  if (typeof r.compiled_json === 'string') v.compiledJson = r.compiled_json;
  return v;
}

function periodRow(r: Row): Period {
  return {
    id: num(r.id),
    list: str(r.list),
    value: str(r.value),
    grp: str(r.grp),
    validFrom: num(r.valid_from),
    validTo: nnum(r.valid_to),
    openedRev: num(r.opened_rev),
    closedRev: nnum(r.closed_rev),
    openedBy: str(r.opened_by),
    closedBy: nstr(r.closed_by),
  };
}

function overrideRow(r: Row): OverrideRow {
  return {
    id: num(r.id),
    list: str(r.list),
    value: str(r.value),
    grp: str(r.grp),
    action: str(r.action) as 'add' | 'remove',
    effectiveFrom: num(r.effective_from),
    reason: str(r.reason),
    author: str(r.author),
    createdAt: num(r.created_at),
    withdrawnAt: nnum(r.withdrawn_at),
    withdrawnBy: nstr(r.withdrawn_by),
  };
}

function syncRow(r: Row): SyncRunRow {
  return {
    id: num(r.id),
    list: str(r.list),
    source: str(r.source),
    startedAt: num(r.started_at),
    finishedAt: nnum(r.finished_at),
    status: str(r.status) as SyncStatus,
    reason: nstr(r.reason),
    rowsRead: num(r.rows_read),
    added: num(r.added),
    removed: num(r.removed),
    rejected: num(r.rejected),
    normalised: num(r.normalised),
    unchanged: num(r.unchanged),
    reportJson: nstr(r.report_json),
    planJson: nstr(r.plan_json),
  };
}

export function policyRow(r: Row): ContestRefPolicy {
  return {
    contestId: str(r.contest_id),
    countryPolicy: str(r.country_policy) as 'follow' | 'pinned',
    pinnedVersion: nstr(r.pinned_version),
    membershipAt: str(r.membership_at) as 'qso' | 'now',
    listPolicies: JSON.parse(str(r.list_policies_json)) as Record<string, ListPolicy>,
    uploadsCloseAt: num(r.uploads_close_at),
    status: str(r.status) as ContestRefPolicy['status'],
    frozenAt: nnum(r.frozen_at),
  };
}

export function appliedRow(r: Row): AppliedRow {
  return { contestId: str(r.contest_id), kind: str(r.kind) as AppliedRow['kind'], name: str(r.name), version: str(r.version), appliedAt: num(r.applied_at) };
}

export type RefStore = ReturnType<typeof createD1RefStore>;

export function createD1RefStore(db: D1Database) {
  const one = async (sql: string, ...args: unknown[]) =>
    (await db
      .prepare(sql)
      .bind(...args)
      .first<Row>()) ?? null;
  const all = async (sql: string, ...args: unknown[]) =>
    (
      await db
        .prepare(sql)
        .bind(...args)
        .all<Row>()
    ).results;
  const stmt = (sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args);

  return {
    db,
    /** Applies statements atomically (one D1 query). */
    async batch(stmts: D1PreparedStatement[]): Promise<void> {
      if (stmts.length > 0) await db.batch(stmts);
    },

    // Country file ------------------------------------------------------------------------------

    async latestVersion(opts: { compiled?: boolean } = {}): Promise<CountryVersionRow | null> {
      const r = await one(`SELECT ${VERSION_COLS}${opts.compiled ? ', compiled_json' : ''} FROM country_file_versions ORDER BY id DESC LIMIT 1`);
      return r ? versionRow(r) : null;
    },
    async getVersion(id: string, opts: { compiled?: boolean } = {}): Promise<CountryVersionRow | null> {
      const r = await one(`SELECT ${VERSION_COLS}${opts.compiled ? ', compiled_json' : ''} FROM country_file_versions WHERE id = ?`, id);
      return r ? versionRow(r) : null;
    },
    async listVersions(): Promise<CountryVersionRow[]> {
      return (await all(`SELECT ${VERSION_COLS} FROM country_file_versions ORDER BY id`)).map(versionRow);
    },
    insertVersionStmt(v: CountryVersionRow & { compiledJson: string }) {
      return stmt(
        'INSERT INTO country_file_versions (id, marker, source_url, retrieved_at, sha256, entity_count, prefix_count, exact_count, compiled_json, summary_json, previous_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        v.id,
        v.marker,
        v.sourceUrl,
        v.retrievedAt,
        v.sha256,
        v.entityCount,
        v.prefixCount,
        v.exactCount,
        v.compiledJson,
        v.summaryJson,
        v.previousId,
      );
    },
    setSummaryStmt(id: string, summaryJson: string | null, previousId: string | null) {
      return stmt('UPDATE country_file_versions SET summary_json = ?, previous_id = ? WHERE id = ?', summaryJson, previousId, id);
    },
    deleteVersionStmt(id: string) {
      return stmt('DELETE FROM country_file_versions WHERE id = ?', id);
    },

    async getStaging(): Promise<StagingRow | null> {
      const r = await one('SELECT * FROM country_file_staging WHERE id = 1');
      return r
        ? {
            marker: str(r.marker),
            sourceUrl: str(r.source_url),
            retrievedAt: num(r.retrieved_at),
            etag: nstr(r.etag),
            lastModified: nstr(r.last_modified),
            rawText: nstr(r.raw_text),
            sha256: nstr(r.sha256),
            stage: str(r.stage) as Stage,
            versionId: nstr(r.version_id),
            cursor: nstr(r.cursor),
          }
        : null;
    },
    putStagingStmt(s: StagingRow) {
      return stmt(
        'INSERT OR REPLACE INTO country_file_staging (id, marker, source_url, retrieved_at, etag, last_modified, raw_text, sha256, stage, version_id, cursor) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        s.marker,
        s.sourceUrl,
        s.retrievedAt,
        s.etag,
        s.lastModified,
        s.rawText,
        s.sha256,
        s.stage,
        s.versionId,
        s.cursor,
      );
    },
    advanceStagingStmt(stage: Stage, patch: { versionId?: string; cursor?: string | null; dropRaw?: boolean } = {}) {
      return stmt(
        `UPDATE country_file_staging SET stage = ?, version_id = COALESCE(?, version_id), cursor = ?${patch.dropRaw ? ', raw_text = NULL' : ''} WHERE id = 1`,
        stage,
        patch.versionId ?? null,
        patch.cursor ?? null,
      );
    },
    deleteStagingStmt() {
      return stmt('DELETE FROM country_file_staging');
    },

    addRefusalStmt(r: { at: number; reason: RefusalReason; seenMarker: string | null; detail: string }) {
      return stmt(
        'INSERT INTO country_file_refusals (at, reason, seen_marker, detail) VALUES (?, ?, ?, ?)',
        r.at,
        r.reason,
        r.seenMarker,
        r.detail.slice(0, 300),
      );
    },
    async listRefusals(limit = 20): Promise<RefusalRow[]> {
      return (await all('SELECT * FROM country_file_refusals ORDER BY at DESC, id DESC LIMIT ?', limit)).map((r) => ({
        id: num(r.id),
        at: num(r.at),
        reason: str(r.reason) as RefusalReason,
        seenMarker: nstr(r.seen_marker),
        detail: str(r.detail),
      }));
    },

    // Lists -------------------------------------------------------------------------------------

    async getList(name: string): Promise<ListRow | null> {
      const r = await one('SELECT * FROM lists WHERE name = ?', name);
      return r ? { name: str(r.name), kind: str(r.kind) as ListRow['kind'], revision: num(r.revision), updatedAt: num(r.updated_at) } : null;
    },
    async listLists(): Promise<ListRow[]> {
      return (await all('SELECT * FROM lists ORDER BY name')).map((r) => ({
        name: str(r.name),
        kind: str(r.kind) as ListRow['kind'],
        revision: num(r.revision),
        updatedAt: num(r.updated_at),
      }));
    },
    createListStmt(name: string, kind: ListRow['kind']) {
      return stmt('INSERT INTO lists (name, kind) VALUES (?, ?)', name, kind);
    },
    /** Bumps the list's revision; must be in the same batch as the period changes it versions. */
    bumpRevisionStmt(name: string, rev: number, at: number) {
      return stmt('UPDATE lists SET revision = ?, updated_at = ? WHERE name = ? AND revision = ?', rev, at, name, rev - 1);
    },
    async openPeriods(list: string, grp?: string): Promise<OpenPeriod[]> {
      const rows =
        grp === undefined
          ? await all('SELECT id, value, grp, valid_from FROM list_periods WHERE list = ? AND valid_to IS NULL ORDER BY value, grp', list)
          : await all('SELECT id, value, grp, valid_from FROM list_periods WHERE list = ? AND grp = ? AND valid_to IS NULL ORDER BY value', list, grp);
      return rows.map((r) => ({ id: num(r.id), value: str(r.value), grp: str(r.grp), validFrom: num(r.valid_from) }));
    },
    async periods(list: string, value?: string): Promise<Period[]> {
      const rows =
        value === undefined
          ? await all('SELECT * FROM list_periods WHERE list = ? ORDER BY value, grp, valid_from, id', list)
          : await all('SELECT * FROM list_periods WHERE list = ? AND value = ? ORDER BY grp, valid_from, id', list, value);
      return rows.map(periodRow);
    },
    /** Periods of several lists in one query, by list, each in `periods` order. */
    async periodsOf(lists: readonly string[]): Promise<Map<string, Period[]>> {
      const out = new Map<string, Period[]>(lists.map((l) => [l, []]));
      if (!lists.length) return out;
      const rows = await all(
        'SELECT * FROM list_periods WHERE list IN (SELECT value FROM json_each(?)) ORDER BY list, value, grp, valid_from, id',
        JSON.stringify(lists),
      );
      for (const r of rows) out.get(str(r.list))?.push(periodRow(r));
      return out;
    },
    async countOpen(list: string): Promise<number> {
      return num((await one('SELECT count(*) AS n FROM list_periods WHERE list = ? AND valid_to IS NULL', list))!.n);
    },
    openPeriodStmt(p: { list: string; value: string; grp: string; validFrom: number; openedRev: number; openedBy: string }) {
      return stmt(
        'INSERT INTO list_periods (list, value, grp, valid_from, valid_to, opened_rev, closed_rev, opened_by) VALUES (?, ?, ?, ?, NULL, ?, NULL, ?)',
        p.list,
        p.value,
        p.grp,
        p.validFrom,
        p.openedRev,
        p.openedBy,
      );
    },
    closePeriodStmt(p: { id: number; at: number; closedRev: number; closedBy: string }) {
      // A period closed before it opened (an earlier effective date) is clamped to zero length.
      return stmt(
        'UPDATE list_periods SET valid_to = MAX(?, valid_from), closed_rev = ?, closed_by = ? WHERE id = ? AND valid_to IS NULL',
        p.at,
        p.closedRev,
        p.closedBy,
        p.id,
      );
    },

    /** Latest end of each key's closed, non-empty periods, keyed by `keyOf(value, grp)` (sync planner input). */
    async closedUntil(list: string, value?: string): Promise<Map<string, number>> {
      const rows =
        value === undefined
          ? await all(
              'SELECT value, grp, MAX(valid_to) AS t FROM list_periods WHERE list = ? AND valid_to IS NOT NULL AND valid_to > valid_from GROUP BY value, grp',
              list,
            )
          : await all(
              'SELECT value, grp, MAX(valid_to) AS t FROM list_periods WHERE list = ? AND value = ? AND valid_to IS NOT NULL AND valid_to > valid_from GROUP BY value, grp',
              list,
              value,
            );
      return new Map(rows.map((r) => [keyOf(str(r.value), str(r.grp)), num(r.t)]));
    },
    /**
     * Statements applying a plan at revision `rev`: multi-row inserts and grouped updates, each
     * within D1's 100 bound parameters, so a first sync of 5,000 members is about 360 statements.
     */
    planStmts(list: string, plan: Pick<SyncPlan, 'open' | 'close'>, rev: number): D1PreparedStatement[] {
      const out: D1PreparedStatement[] = [];
      // Closes first: a re-dated period is closed before its replacement opens (one open period per key).
      const groups = new Map<string, { at: number; by: string; ids: number[] }>();
      for (const c of plan.close) {
        const k = `${c.at}\u0000${c.closedBy}`;
        const g = groups.get(k) ?? { at: c.at, by: c.closedBy, ids: [] };
        g.ids.push(c.id);
        groups.set(k, g);
      }
      for (const g of groups.values()) {
        for (let i = 0; i < g.ids.length; i += 90) {
          const ids = g.ids.slice(i, i + 90);
          out.push(
            stmt(
              `UPDATE list_periods SET valid_to = MAX(?, valid_from), closed_rev = ?, closed_by = ? WHERE valid_to IS NULL AND id IN (${ids.map(() => '?').join(', ')})`,
              g.at,
              rev,
              g.by,
              ...ids,
            ),
          );
        }
      }
      const ROWS = 16; // 6 parameters a row
      for (let i = 0; i < plan.open.length; i += ROWS) {
        const chunk = plan.open.slice(i, i + ROWS);
        out.push(
          stmt(
            `INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ${chunk.map(() => '(?, ?, ?, ?, ?, ?)').join(', ')}`,
            ...chunk.flatMap((o) => [list, o.value, o.grp, o.validFrom, rev, o.openedBy]),
          ),
        );
      }
      return out;
    },

    async activeOverrides(list: string): Promise<OverrideRow[]> {
      return (await all('SELECT * FROM list_overrides WHERE list = ? AND withdrawn_at IS NULL ORDER BY id', list)).map(overrideRow);
    },
    async overrides(list: string): Promise<OverrideRow[]> {
      return (await all('SELECT * FROM list_overrides WHERE list = ? ORDER BY id', list)).map(overrideRow);
    },
    async getOverride(id: number): Promise<OverrideRow | null> {
      const r = await one('SELECT * FROM list_overrides WHERE id = ?', id);
      return r ? overrideRow(r) : null;
    },
    async insertOverride(o: {
      list: string;
      value: string;
      grp: string;
      action: 'add' | 'remove';
      effectiveFrom: number;
      reason: string;
      author: string;
      createdAt: number;
    }): Promise<number> {
      const r = await one(
        'INSERT INTO list_overrides (list, value, grp, action, effective_from, reason, author, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
        o.list,
        o.value,
        o.grp,
        o.action,
        o.effectiveFrom,
        o.reason,
        o.author,
        o.createdAt,
      );
      return num(r!.id);
    },
    withdrawOverrideStmt(id: number, at: number, by: string) {
      return stmt('UPDATE list_overrides SET withdrawn_at = ?, withdrawn_by = ? WHERE id = ? AND withdrawn_at IS NULL', at, by, id);
    },
    deleteOverrideStmt(id: number) {
      return stmt('DELETE FROM list_overrides WHERE id = ?', id);
    },

    async insertSyncRun(r: { list: string; source: string; startedAt: number }): Promise<number> {
      return num(
        (await one("INSERT INTO sync_runs (list, source, started_at, status) VALUES (?, ?, ?, 'running') RETURNING id", r.list, r.source, r.startedAt))!.id,
      );
    },
    finishSyncRunStmt(
      id: number,
      f: { status: SyncStatus; finishedAt: number; reason?: string | null; counts?: Partial<SyncCounts>; reportJson?: string | null; planJson?: string | null },
    ) {
      const c = f.counts ?? {};
      return stmt(
        'UPDATE sync_runs SET status = ?, finished_at = ?, reason = ?, rows_read = ?, added = ?, removed = ?, rejected = ?, normalised = ?, unchanged = ?, report_json = ?, plan_json = ? WHERE id = ?',
        f.status,
        f.finishedAt,
        f.reason ?? null,
        c.rowsRead ?? 0,
        c.added ?? 0,
        c.removed ?? 0,
        c.rejected ?? 0,
        c.normalised ?? 0,
        c.unchanged ?? 0,
        f.reportJson ?? null,
        f.planJson ?? null,
        id,
      );
    },
    setSyncStatusStmt(id: number, status: SyncStatus, from: SyncStatus) {
      return stmt('UPDATE sync_runs SET status = ? WHERE id = ? AND status = ?', status, id, from);
    },
    supersedeHeldStmt(list: string, source: string) {
      return stmt("UPDATE sync_runs SET status = 'superseded' WHERE list = ? AND source = ? AND status = 'held'", list, source);
    },
    async getSyncRun(id: number): Promise<SyncRunRow | null> {
      const r = await one('SELECT * FROM sync_runs WHERE id = ?', id);
      return r ? syncRow(r) : null;
    },
    async syncRuns(list: string, limit = 20): Promise<SyncRunRow[]> {
      return (await all('SELECT * FROM sync_runs WHERE list = ? ORDER BY started_at DESC, id DESC LIMIT ?', list, limit)).map(syncRow);
    },

    // Contests ----------------------------------------------------------------------------------

    async getPolicy(contestId: string): Promise<ContestRefPolicy | null> {
      const r = await one('SELECT * FROM contest_refdata WHERE contest_id = ?', contestId);
      return r ? policyRow(r) : null;
    },
    async policies(): Promise<ContestRefPolicy[]> {
      return (await all('SELECT * FROM contest_refdata ORDER BY contest_id')).map(policyRow);
    },
    /** Open, unfrozen contests: the ones reference-data updates may still change. */
    async liveContests(): Promise<ContestRefPolicy[]> {
      return (await all("SELECT * FROM contest_refdata WHERE status = 'open' AND frozen_at IS NULL ORDER BY contest_id")).map(policyRow);
    },
    upsertPolicyStmt(p: ContestRefPolicy) {
      return stmt(
        `INSERT INTO contest_refdata (contest_id, country_policy, pinned_version, membership_at, list_policies_json, uploads_close_at, status, frozen_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT (contest_id) DO UPDATE SET country_policy = excluded.country_policy, pinned_version = excluded.pinned_version, membership_at = excluded.membership_at,
           list_policies_json = excluded.list_policies_json, uploads_close_at = excluded.uploads_close_at, status = excluded.status`,
        p.contestId,
        p.countryPolicy,
        p.pinnedVersion,
        p.membershipAt,
        JSON.stringify(p.listPolicies),
        p.uploadsCloseAt,
        p.status,
      );
    },
    setStatusStmt(contestId: string, status: ContestRefPolicy['status']) {
      return stmt('UPDATE contest_refdata SET status = ? WHERE contest_id = ?', status, contestId);
    },
    freezeStmt(now: number) {
      // Frozen at the uploads' close, or, for a contest opened only after it (025: re-running a
      // finished contest), at its opening, so the versions recorded then stay in force.
      return stmt(
        `UPDATE contest_refdata SET frozen_at = MAX(uploads_close_at, COALESCE((SELECT MIN(a.applied_at) FROM contest_refdata_applied a WHERE a.contest_id = contest_refdata.contest_id), 0))
          WHERE frozen_at IS NULL AND uploads_close_at <= ?`,
        now,
      );
    },

    appliedStmt(a: AppliedRow) {
      return stmt(
        'INSERT INTO contest_refdata_applied (contest_id, kind, name, version, applied_at) VALUES (?, ?, ?, ?, ?)',
        a.contestId,
        a.kind,
        a.name,
        a.version,
        a.appliedAt,
      );
    },
    async applied(contestId: string): Promise<AppliedRow[]> {
      return (await all('SELECT * FROM contest_refdata_applied WHERE contest_id = ? ORDER BY applied_at, id', contestId)).map(appliedRow);
    },
    /** Country versions any contest has used or is pinned to (never pruned, FR-033). */
    async versionsInUse(): Promise<Set<string>> {
      const rows = await all(
        "SELECT version AS v FROM contest_refdata_applied WHERE kind = 'country' UNION SELECT pinned_version AS v FROM contest_refdata WHERE pinned_version IS NOT NULL",
      );
      return new Set(rows.map((r) => str(r.v)));
    },

    changelogStmt(c: { contestId: string; at: number; kind: string; text: string; detail?: unknown }) {
      return stmt(
        'INSERT INTO changelog_entries (contest_id, at, kind, text, detail_json) VALUES (?, ?, ?, ?, ?)',
        c.contestId,
        c.at,
        c.kind,
        c.text,
        c.detail === undefined ? null : JSON.stringify(c.detail),
      );
    },
    async changelog(contestId: string): Promise<ChangelogRow[]> {
      return (await all('SELECT * FROM changelog_entries WHERE contest_id = ? ORDER BY at, id', contestId)).map((r) => ({
        id: num(r.id),
        contestId: str(r.contest_id),
        at: num(r.at),
        kind: str(r.kind),
        text: str(r.text),
        detailJson: nstr(r.detail_json),
      }));
    },

    rescoreStmt(r: { contestId: string; kind: 'country' | 'list'; detail: unknown; createdAt: number }) {
      return stmt(
        'INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES (?, ?, ?, ?)',
        r.contestId,
        r.kind,
        JSON.stringify(r.detail),
        r.createdAt,
      );
    },
    async rescoreRequests(opts: { pendingOnly?: boolean; contestId?: string } = {}): Promise<RescoreRow[]> {
      const where = [opts.pendingOnly ? 'done_at IS NULL' : null, opts.contestId ? 'contest_id = ?' : null].filter(Boolean);
      const rows = await all(
        `SELECT * FROM rescore_requests${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY id`,
        ...(opts.contestId ? [opts.contestId] : []),
      );
      return rows.map((r) => ({
        id: num(r.id),
        contestId: str(r.contest_id),
        kind: str(r.kind) as RescoreRow['kind'],
        detailJson: str(r.detail_json),
        createdAt: num(r.created_at),
        doneAt: nnum(r.done_at),
      }));
    },
    markRescoreDoneStmt(id: number, at: number) {
      return stmt('UPDATE rescore_requests SET done_at = ? WHERE id = ?', at, id);
    },

    // Jobs and audit ----------------------------------------------------------------------------

    async jobStates(): Promise<Map<JobName, JobStateRow>> {
      const rows = await all('SELECT * FROM job_state');
      return new Map(
        rows.map((r) => [
          str(r.job) as JobName,
          {
            job: str(r.job) as JobName,
            nextRunAt: num(r.next_run_at),
            lastRunAt: nnum(r.last_run_at),
            lastStatus: nstr(r.last_status),
            lastReason: nstr(r.last_reason),
            cursor: nstr(r.cursor),
            failures: num(r.failures),
          },
        ]),
      );
    },
    /** 015: `failed` adds one to the job's run of consecutive failures; anything else resets it. */
    jobStateStmt(j: {
      job: JobName;
      nextRunAt: number;
      lastRunAt: number;
      lastStatus: string;
      lastReason?: string | null;
      cursor?: string | null;
      failed?: boolean;
    }) {
      return stmt(
        'UPDATE job_state SET next_run_at = ?, last_run_at = ?, last_status = ?, last_reason = ?, cursor = ?, failures = CASE WHEN ? THEN failures + 1 ELSE 0 END WHERE job = ?',
        j.nextRunAt,
        j.lastRunAt,
        j.lastStatus,
        j.lastReason ?? null,
        j.cursor ?? null,
        j.failed ? 1 : 0,
        j.job,
      );
    },

    /**
     * 015 (research R2): the scheduler heartbeat, moved on only when at least 15 minutes old, so a
     * 5-minute schedule writes at most 96 rows a day (a no-op upsert writes nothing).
     */
    heartbeatStmt(now: number) {
      return stmt(
        'INSERT INTO scheduler_heartbeat (id, at) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET at = excluded.at WHERE scheduler_heartbeat.at <= excluded.at - 900',
        now,
      );
    },

    auditStmt(a: { at: number; actor: string; action: string; target: string; reason?: string | null; detail?: unknown }) {
      return stmt(
        'INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?, ?, ?, ?, ?, ?)',
        a.at,
        a.actor,
        a.action,
        a.target,
        a.reason ?? null,
        a.detail === undefined ? null : JSON.stringify(a.detail),
      );
    },
    async audit(opts: { target?: string; limit?: number } = {}): Promise<AuditRow[]> {
      const rows = opts.target
        ? await all('SELECT * FROM audit_log WHERE target = ? ORDER BY id DESC LIMIT ?', opts.target, opts.limit ?? 50)
        : await all('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?', opts.limit ?? 50);
      return rows.map((r) => ({
        id: num(r.id),
        at: num(r.at),
        actor: str(r.actor),
        action: str(r.action),
        target: str(r.target),
        reason: nstr(r.reason),
        detailJson: nstr(r.detail_json),
      }));
    },
  };
}
