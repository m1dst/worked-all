/**
 * `npm run watch` (015; contracts/watch-cli.md): the season watch. It reads the installation's
 * status through a read-only guard (FR-011), and keeps one notice issue (research R4), or posts the
 * weekly summary. Every text passes the personal-data scan first (FR-007); a text that fails is
 * replaced by a fixed "withheld" one (research R13). The wiring to Node, Wrangler and GitHub is in
 * scripts/watch.ts; tests drive this with a local database and a fake tracker.
 */
import { parseArgs, UsageError } from '../admin/args.js';
import { readOnlyDb } from '../admin/read-only.js';
import { statusReport, type BackupSeen, type StatusAction, type StatusReport } from '../admin/status.js';
import { summaryReport, type SummaryReport } from '../admin/summary.js';
import { GitHubRefused, type IssueTracker } from './github.js';
import { NOTICE_MARKER, planNotice, type NoticePlan } from './notice.js';
import {
  assertNoPersonalData,
  PersonalDataFound,
  renderNewComment,
  renderNotice,
  renderResolved,
  renderSummary,
  summaryBody,
  summaryMarker,
  summaryTitle,
  unreadableAction,
  WITHHELD_ACTION,
  WITHHELD_SUMMARY,
} from './render.js';

export const WATCH_WORKFLOW = 'watch.yml';
export const USAGE = 'usage: npm run watch -- [--summary] [--print] [--local [--config <file>] [--persist-to <dir>] | --ci] [--json]';
const BOOLEANS = ['summary', 'print', 'local', 'ci', 'json'] as const;
/** With --local only: another local database (the season rehearsal's). */
const VALUES = ['config', 'persist-to'] as const;

export interface WatchOptions {
  summary: boolean;
  print: boolean;
  local: boolean;
  ci: boolean;
  json: boolean;
  config?: string;
  persistTo?: string;
}

export function parseWatchArgs(argv: readonly string[]): WatchOptions {
  const a = parseArgs(argv, BOOLEANS);
  const known: readonly string[] = [...BOOLEANS, ...VALUES];
  if (a.positional.length || [...a.flags.keys()].some((k) => !known.includes(k))) throw new UsageError(USAGE);
  if (a.has('local') && a.has('ci')) throw new UsageError(`--local and --ci can't be used together.\n${USAGE}`);
  if ((a.has('config') || a.has('persist-to')) && !a.has('local')) throw new UsageError(`--config and --persist-to go with --local.\n${USAGE}`);
  const config = a.get('config');
  const persistTo = a.get('persist-to');
  return {
    summary: a.has('summary'),
    print: a.has('print'),
    local: a.has('local'),
    ci: a.has('ci'),
    json: a.has('json'),
    ...(config ? { config } : {}),
    ...(persistTo ? { persistTo } : {}),
  };
}

export interface WatchDeps {
  /** Opens the installation's database (the guard is added here). */
  open(): Promise<{ db: D1Database; dispose(): Promise<void> }>;
  /** Null: print only. */
  tracker: IssueTracker | null;
  now: number;
  environment: 'local' | 'remote';
  backups(): Promise<BackupSeen[]>;
  out(line: string): void;
  /** Re-enable the workflow after sending (with --ci; research R7). */
  keepalive?: boolean;
  /** Tests: sees the guarded database the watch reads through. */
  onOpen?(db: D1Database): void;
}

export type WatchResult =
  | { mode: 'check'; plan: NoticePlan | { kind: 'print' }; actions: StatusAction[]; notice: number | null }
  | { mode: 'summary'; posted: number | null; summary: SummaryReport | null; text: string };

async function read(o: WatchOptions, d: WatchDeps): Promise<{ status: StatusReport; summary: SummaryReport | null }> {
  const { db, dispose } = await d.open();
  try {
    const ro = readOnlyDb(db).db;
    d.onOpen?.(ro);
    if (!(await ro.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'scheduler_heartbeat'").first()))
      throw new Error('the database is missing migration 0008_watch (npm run deploy applies it; locally, npm run dev -- --setup-only)');
    const status = await statusReport(ro, d.now, await d.backups(), d.environment);
    return { status, summary: o.summary ? await summaryReport(ro, d.now, status.lastBackup) : null };
  } finally {
    await dispose();
  }
}

/** The texts to send, scanned; a text that fails becomes the withheld notice. */
function noticeFor(actions: StatusAction[], at: number): { actions: StatusAction[]; withheld: boolean } {
  try {
    assertNoPersonalData(renderNotice(actions, at));
    assertNoPersonalData(renderNewComment(actions, at));
    return { actions, withheld: false };
  } catch (e) {
    if (e instanceof PersonalDataFound) return { actions: [WITHHELD_ACTION], withheld: true };
    throw e;
  }
}

async function sendNotice(t: IssueTracker, actions: StatusAction[], at: number): Promise<{ plan: NoticePlan; notice: number | null }> {
  const open = await t.findOpen(NOTICE_MARKER);
  const n = renderNotice(actions, at);
  const plan = planNotice(open, actions, n.body);
  switch (plan.kind) {
    case 'none':
      return { plan, notice: open?.number ?? null };
    case 'open':
      return { plan, notice: await t.create(n.title, n.body) };
    case 'comment':
      await t.comment(open!.number, renderNewComment(plan.added, at));
      await t.edit(open!.number, n.title, n.body);
      return { plan, notice: open!.number };
    case 'edit':
      await t.edit(open!.number, n.title, n.body);
      return { plan, notice: open!.number };
    case 'close':
      await t.comment(open!.number, renderResolved(at));
      await t.close(open!.number);
      return { plan, notice: open!.number };
  }
}

const describe = (r: { plan: NoticePlan | { kind: 'print' }; notice: number | null }) =>
  r.plan.kind === 'print'
    ? 'print only: nothing sent'
    : r.notice === null
      ? 'no notice open'
      : `notice #${r.notice}: ${{ none: 'unchanged', open: 'opened', comment: 'commented', edit: 'updated', close: 'closed' }[r.plan.kind]}`;

export async function runWatch(o: WatchOptions, d: WatchDeps): Promise<{ code: number; result: WatchResult }> {
  let read_: { status: StatusReport; summary: SummaryReport | null } | null = null;
  let unreadable: StatusAction | null = null;
  try {
    read_ = await read(o, d);
  } catch (e) {
    unreadable = unreadableAction(e);
  }

  try {
    // The weekly summary (unless the site couldn't be read: then the notice says so).
    if (o.summary && read_) {
      const year = new Date(d.now * 1000).getUTCFullYear();
      let text = renderSummary(read_.summary!, d.now);
      let withheld = false;
      try {
        assertNoPersonalData(text);
      } catch (e) {
        if (!(e instanceof PersonalDataFound)) throw e;
        text = WITHHELD_SUMMARY;
        withheld = true;
      }
      let posted: number | null = null;
      if (o.print || !d.tracker) d.out(text);
      else {
        const t = d.tracker;
        posted = (await t.findOpen(summaryMarker(year)))?.number ?? (await t.create(summaryTitle(year), summaryBody(year)));
        await t.comment(posted, text);
        d.out(`Season summary: posted to #${posted}${withheld ? ' (withheld: it looked like it held personal data)' : ''}`);
        await keepalive(d);
      }
      return { code: withheld ? 3 : 0, result: { mode: 'summary', posted, summary: withheld ? null : read_.summary, text } };
    }

    const found = unreadable ? [unreadable] : read_!.status.actions;
    const { actions, withheld } = noticeFor(found, d.now);
    let r: { plan: NoticePlan | { kind: 'print' }; notice: number | null };
    if (o.print || !d.tracker) {
      r = { plan: { kind: 'print' }, notice: null };
      if (actions.length) {
        const n = renderNotice(actions, d.now);
        d.out(`${n.title}\n\n${n.body}`);
      }
    } else {
      r = await sendNotice(d.tracker, actions, d.now);
      await keepalive(d);
    }
    d.out(
      actions.length
        ? [
            `Season watch: ${actions.length} thing${actions.length === 1 ? ' needs' : 's need'} you (${describe(r)})`,
            ...actions.map((a) => `- ${a.code}: ${a.text}`),
          ].join('\n')
        : `Season watch: nothing needs you (${describe(r)})`,
    );
    return { code: unreadable ? 1 : withheld ? 3 : 0, result: { mode: 'check', plan: r.plan, actions, notice: r.notice } };
  } catch (e) {
    if (e instanceof GitHubRefused) {
      d.out(`✗ ${e.message}. Check the workflow's permissions (issues: write) in .github/workflows/${WATCH_WORKFLOW}.`);
      return { code: 4, result: { mode: 'check', plan: { kind: 'none' }, actions: [], notice: null } };
    }
    throw e;
  }
}

async function keepalive(d: WatchDeps): Promise<void> {
  if (!d.keepalive || !d.tracker) return;
  try {
    await d.tracker.keepalive(WATCH_WORKFLOW);
  } catch (e) {
    d.out(`! couldn't keep the schedule alive (${e instanceof Error ? e.message : String(e)}); see docs/OPERATIONS.md, "The season watch"`);
  }
}
