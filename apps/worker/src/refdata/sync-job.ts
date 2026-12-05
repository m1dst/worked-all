/**
 * Syncing a list from a published CSV (research R5, R8; FR-010–FR-017). The sheet is fetched,
 * only the callsign column is read, and everything else is discarded in memory. Nothing from the
 * sheet but callsigns is stored or logged (constitution VII); the URL is a secret and never stored.
 */
import { CsvError, parseCsv, planImport, planSync, readCallsignColumn, RefdataError, type CallsignColumn, type SyncPlan } from '@worked-all/refdata';
import { auditStmt } from './audit.js';
import type { RefStore, SyncCounts } from './d1-store.js';
import type { JobResult } from './jobs.js';
import { applyListChange, normaliseGroup } from './lists.js';

export const MAX_CSV_BYTES = 1_000_000;
export const MAX_CSV_ROWS = 5_000;

export interface SyncSource {
  list: string;
  /** Recorded on the run: `members-csv`, `invited-csv:<GROUP>` or `import`. */
  source: string;
  /** For grouped lists (invited): replace only this group's entries. */
  group?: string;
}

/** What a held run keeps for confirmation: the plan, and the revision it was planned against. */
interface HeldPlan {
  baseRevision: number;
  plan: SyncPlan;
}

function report(col: CallsignColumn, plan: SyncPlan) {
  return {
    added: plan.open.filter((o) => !plan.close.some((c) => c.value === o.value && c.grp === o.grp)).map((o) => o.value),
    removed: plan.close.filter((c) => !plan.open.some((o) => o.value === c.value && o.grp === c.grp)).map((c) => c.value),
    rejected: col.rejected,
    normalised: col.normalised,
    notes: plan.notes,
  };
}

function counts(col: CallsignColumn, rows: number, plan: SyncPlan): SyncCounts {
  return {
    rowsRead: rows,
    added: plan.counts.added,
    removed: plan.counts.removed,
    rejected: col.rejected.filter((r) => r.reason !== 'empty').length,
    normalised: col.normalised.length,
    unchanged: plan.counts.unchanged,
  };
}

/** Fetches a CSV and returns its text, or a failure reason (never the URL or body). */
async function fetchCsv(fetchFn: typeof fetch, url: string): Promise<{ text: string } | { reason: string }> {
  let res: Response;
  try {
    res = await fetchFn(url, { headers: { Accept: 'text/csv' } });
  } catch {
    return { reason: 'unreachable' };
  }
  if (!res.ok) return { reason: `http-error ${res.status}` };
  const declared = Number(res.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > MAX_CSV_BYTES) return { reason: 'too-large' };
  const text = await res.text();
  return { text };
}

/**
 * Plans and applies (or holds) a sync from already-fetched CSV text. Used by the scheduled jobs,
 * the organiser CLI (`members sync`, `list import`) and tests.
 */
export async function syncFromText(
  store: RefStore,
  src: SyncSource,
  input: { text: string; column: string; now: number; actor?: string; reason?: string; lineOffset?: number },
): Promise<{ runId: number; outcome: 'applied' | 'held' | 'failed'; reason?: string; revision?: number | null }> {
  const { now } = input;
  const runId = await store.insertSyncRun({ list: src.list, source: src.source, startedAt: now });
  const fail = async (reason: string) => {
    await store.batch([store.finishSyncRunStmt(runId, { status: 'failed', finishedAt: now, reason })]);
    return { runId, outcome: 'failed' as const, reason };
  };

  let col: CallsignColumn;
  let rows: number;
  try {
    const t = parseCsv(input.text, { maxBytes: MAX_CSV_BYTES, maxRows: MAX_CSV_ROWS });
    rows = t.rows.length;
    col = readCallsignColumn(t, input.column, input.lineOffset ?? 0);
  } catch (e) {
    if (e instanceof CsvError) return fail(e.code);
    if (e instanceof RefdataError && e.code === 'REFDATA_COLUMN_MISSING') return fail('column-missing');
    throw e;
  }

  const list = await store.getList(src.list);
  if (!list) return fail('no-such-list');
  const group = normaliseGroup(src.group);
  const open = await store.openPeriods(src.list);
  const overrides = await store.activeOverrides(src.list);
  const closedUntil = await store.closedUntil(src.list);
  const by = `${src.source === 'import' ? 'import' : 'sync'}:${runId}`;
  const plan =
    src.group !== undefined
      ? planImport({ group, values: col.values, open, overrides, now, by, closedUntil })
      : planSync({ open, overrides, sheet: col.values, now, firstSync: list.revision === 0 && open.length === 0, by, closedUntil });

  const rep = JSON.stringify(report(col, plan));
  if (plan.held) {
    const held: HeldPlan = { baseRevision: list.revision, plan };
    await store.batch([
      store.finishSyncRunStmt(runId, {
        status: 'held',
        finishedAt: now,
        reason: plan.held,
        counts: counts(col, rows, plan),
        reportJson: rep,
        planJson: JSON.stringify(held),
      }),
    ]);
    return { runId, outcome: 'held', reason: plan.held };
  }
  const extra = [
    store.supersedeHeldStmt(src.list, src.source),
    store.finishSyncRunStmt(runId, { status: 'applied', finishedAt: now, counts: counts(col, rows, plan), reportJson: rep }),
  ];
  if (input.actor)
    extra.push(
      auditStmt(store, {
        at: now,
        actor: input.actor,
        action: 'list.import',
        target: group ? `${src.list}/${group}` : src.list,
        reason: input.reason ?? null,
        detail: { runId, added: plan.counts.added, removed: plan.counts.removed },
      }),
    );
  const revision = await applyListChange(store, { list: src.list, plan, now, extra });
  return { runId, outcome: 'applied', revision };
}

/** Fetches and syncs one source (the scheduled jobs and `members sync`). */
export async function syncFromUrl(store: RefStore, src: SyncSource, input: { url: string; column: string; now: number; fetch: typeof fetch }) {
  const got = await fetchCsv(input.fetch, input.url);
  if ('reason' in got) {
    const runId = await store.insertSyncRun({ list: src.list, source: src.source, startedAt: input.now });
    await store.batch([store.finishSyncRunStmt(runId, { status: 'failed', finishedAt: input.now, reason: got.reason })]);
    return { runId, outcome: 'failed' as const, reason: got.reason };
  }
  return syncFromText(store, src, { text: got.text, column: input.column, now: input.now });
}

/** Applies a held run after the organiser confirms it (FR-015). Refused if the list changed since. */
export async function confirmSync(store: RefStore, input: { runId: number; actor: string; reason: string; now: number }): Promise<number | null> {
  const run = await store.getSyncRun(input.runId);
  if (!run) throw new RefdataError('REFDATA_NOT_FOUND', `No sync run ${input.runId}.`);
  if (run.status !== 'held' || !run.planJson) throw new RefdataError('REFDATA_INVALID', `Sync run ${input.runId} is ${run.status}, not held.`);
  if (!input.reason.trim()) throw new RefdataError('REFDATA_INVALID', 'A reason is required to confirm a held sync.');
  const held = JSON.parse(run.planJson) as HeldPlan;
  const list = (await store.getList(run.list))!;
  if (list.revision !== held.baseRevision)
    throw new RefdataError('REFDATA_INVALID', `The ${run.list} list has changed since run ${input.runId} was held; run the sync again.`);
  return applyListChange(store, {
    list: run.list,
    plan: held.plan,
    now: input.now,
    extra: [
      store.setSyncStatusStmt(input.runId, 'confirmed', 'held'),
      auditStmt(store, {
        at: input.now,
        actor: input.actor,
        action: 'sync.confirm',
        target: run.list,
        reason: input.reason.trim(),
        detail: { runId: input.runId, held: run.reason, removed: held.plan.counts.removed },
      }),
    ],
  });
}

/**
 * 024 (research R5): rejects a held run: it becomes `superseded` (never applied), with an audit row.
 * Nothing on the list changes. The next sync plans afresh.
 */
export async function rejectSync(store: RefStore, input: { runId: number; actor: string; reason: string; now: number }): Promise<void> {
  const run = await store.getSyncRun(input.runId);
  if (!run) throw new RefdataError('REFDATA_NOT_FOUND', `No sync run ${input.runId}.`);
  if (run.status !== 'held' || !run.planJson) throw new RefdataError('REFDATA_INVALID', `Sync run ${input.runId} is ${run.status}, not held.`);
  if (!input.reason.trim()) throw new RefdataError('REFDATA_INVALID', 'A reason is required to reject a held sync.');
  const { plan } = JSON.parse(run.planJson) as HeldPlan;
  await store.batch([
    store.setSyncStatusStmt(input.runId, 'superseded', 'held'),
    auditStmt(store, {
      at: input.now,
      actor: input.actor,
      action: 'members.reject',
      target: `${run.list}:${input.runId}`,
      reason: input.reason.trim(),
      detail: { runId: input.runId, held: run.reason, removed: plan.counts.removed },
    }),
  ]);
}

/** 024: the held runs with what each would add and remove, for the organiser page. */
export async function heldSyncs(
  db: D1Database,
): Promise<{ runId: number; list: string; startedAt: number; reason: string | null; adds: string[]; removes: string[] }[]> {
  const rows = await db
    .prepare("SELECT id, list, started_at, reason, plan_json FROM sync_runs WHERE status = 'held' AND plan_json IS NOT NULL ORDER BY started_at, id")
    .all<{ id: number; list: string; started_at: number; reason: string | null; plan_json: string }>();
  return rows.results.map((r) => {
    const { plan } = JSON.parse(r.plan_json) as HeldPlan;
    const adds = plan.open.filter((o) => !plan.close.some((c) => c.value === o.value && c.grp === o.grp)).map((o) => o.value);
    const removes = plan.close.filter((c) => !plan.open.some((o) => o.value === c.value && o.grp === c.grp)).map((c) => c.value);
    return { runId: r.id, list: r.list, startedAt: r.started_at, reason: r.reason, adds: [...new Set(adds)].sort(), removes: [...new Set(removes)].sort() };
  });
}

/** The scheduled `members-sync` job. */
export async function membersSyncJob(c: {
  store: RefStore;
  now: number;
  fetch: typeof fetch;
  env: { MEMBERS_CSV_URL?: string; MEMBERS_CSV_COLUMN?: string };
}): Promise<JobResult> {
  if (!c.env.MEMBERS_CSV_URL) return { outcome: 'not-configured', counts: {} };
  const r = await syncFromUrl(
    c.store,
    { list: 'members', source: 'members-csv' },
    { url: c.env.MEMBERS_CSV_URL, column: c.env.MEMBERS_CSV_COLUMN || 'Callsign', now: c.now, fetch: c.fetch },
  );
  return { outcome: r.outcome, counts: { run: r.runId } };
}
