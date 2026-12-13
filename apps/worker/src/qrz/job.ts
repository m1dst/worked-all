/**
 * 032: the `qrz` scheduled job (contracts/job.md; research R1, R6, R7; FR-012–FR-014, FR-017).
 * Keys kept on the site are pulled once a day each, at the link's own time, and checked for
 * deletions once a week. A run takes at most 2 due links and makes one QRZ request for each, together
 * (FR-012a). It then stores the replies in order while the CPU budget lasts; a reply it can't store
 * is dropped and asked for again next run (FR-012c). Each link keeps its place in its own row
 * (`pull_state`), and that place moves only after a page is stored. The job never logs a key, a
 * sealed key or a reply.
 */
import { qrzFetch, QrzRefused, qrzUserAgent, QrzUnreadable, type FetchOptions, type QrzReply } from '@sdarc/radio-kit/qrz';
import { foldUpload } from '../activity/fold.js';
import type { WorkerEnv } from '../env.js';
import type { JobContext, JobResult } from '../refdata/jobs.js';
import { STEP_CPU_MS } from '../scoring/jobs.js';
import { uploadsOpen } from '../scoring/usage.js';
import { qrzEndpoint } from './endpoint.js';
import { openKey, siteKeysOn } from './keys.js';
import { processPage, QRZ_PAGE } from './pull.js';
import { deleteLogidsStmt, excludeIfOrphaned, queueQrzRescore, removedFingerprints } from './records.js';

const DAY = 86_400;

/** Links a run takes, so a run makes at most this many QRZ requests (FR-012a). */
export const QRZ_JOB_LINKS = 2;
/** The site's address, kept when a member keeps a key on the site, so QRZ can see who is asking. */
export const QRZ_ORIGIN_SETTING = 'qrz.origin';
/** A pull's next time: a day on, give or take half an hour, so links don't bunch up. */
export const PULL_JITTER = 30 * 60;
/** The weekly deletion check. */
export const CHECK_EVERY = 7 * DAY;

/** Where a link's pull or check has got to; at most 256 characters in `pull_state`. */
export interface PullState {
  /** b: first pull (BETWEEN), a: new records (AFTERLOGID), m: changed records (MODSINCE), c: deletion check. */
  k: 'b' | 'a' | 'm' | 'c';
  /** The next AFTERLOGID; 0 for none. */
  n: number;
  /** b: the last day asked for. m: MODSINCE. */
  d?: string;
  /** So far in this pull: fetched, added, changed. */
  f: number;
  a: number;
  c: number;
}

interface DueLink {
  id: number;
  player_id: number;
  callsign: string;
  sealed_key: string;
  first_from: string;
  last_logid: number;
  pull_state: string | null;
  last_pull_at: number | null;
  next_due_at: number | null;
  failures: number;
  player_callsign: string;
  /** How the pull started, for the audit: the schedule, or the member's "Pull now". */
  trigger?: 'schedule' | 'now';
}

const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

const DUE_WHERE = "storage = 'site' AND paused IS NULL AND (next_due_at <= ?1 OR check_due_at <= ?1)";

/** True when a run would do something: the secret is set, uploads are open, a scheme takes them, and a link is due. */
export async function qrzDue(env: WorkerEnv, now: number): Promise<boolean> {
  if (!siteKeysOn(env)) return false;
  const due = await env.DB.prepare(`SELECT 1 AS x FROM qrz_links WHERE ${DUE_WHERE} LIMIT 1`).bind(now).first();
  if (!due) return false;
  const open = await env.DB.prepare("SELECT 1 AS x FROM contests WHERE status IN ('published', 'open', 'closed') AND ?1 < uploads_close_at LIMIT 1")
    .bind(now)
    .first();
  return !!open && (await uploadsOpen(env.DB, now)).open;
}

/** Where a link starts when it has no pull under way. */
export function startState(link: Pick<DueLink, 'last_logid'>, check: boolean, now: number): PullState {
  if (check) return { k: 'c', n: 0, f: 0, a: 0, c: 0 };
  if (link.last_logid > 0) return { k: 'a', n: link.last_logid + 1, f: 0, a: 0, c: 0 };
  return { k: 'b', n: 0, d: day(now), f: 0, a: 0, c: 0 };
}

function parseState(raw: string | null): PullState | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as PullState;
    return ['b', 'a', 'm', 'c'].includes(s.k) && Number.isSafeInteger(s.n) ? s : null;
  } catch {
    return null;
  }
}

/** The one request a link's state asks for next. */
export function optionsOf(s: PullState, link: Pick<DueLink, 'first_from'>, now: number): FetchOptions {
  const after = s.n > 0 ? { afterLogid: s.n } : {};
  switch (s.k) {
    case 'b':
      return { between: { from: link.first_from, to: s.d ?? day(now) }, max: QRZ_PAGE, ...after };
    case 'a':
      return { max: QRZ_PAGE, ...after };
    case 'm':
      return { modSince: s.d!, max: QRZ_PAGE, ...after };
    case 'c':
      return { logidsOnly: true, between: { from: link.first_from, to: day(now) } };
  }
}

/** After failures in a row: the next day, then 48 hours after the third, then a week (R6). */
export function backOff(failures: number): number {
  return failures >= 4 ? 7 * DAY : failures === 3 ? 2 * DAY : DAY;
}

const jitter = (random: () => number) => Math.round((random() * 2 - 1) * PULL_JITTER);

const audit = (db: D1Database, now: number, link: DueLink, action: string, detail: object) =>
  db
    .prepare("INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, 'job:qrz', ?2, ?3, NULL, ?4)")
    .bind(now, action, link.callsign, JSON.stringify({ player: link.player_id, link: link.id, trigger: link.trigger ?? 'schedule', ...detail }));

export interface QrzJobDeps {
  /** Milliseconds of CPU used, for the budget; performance.now by default. */
  cpu?: () => number;
  random?: () => number;
  /** Where QRZ is; QRZ's own address by default (only a request to this machine may use a stand-in). */
  url?: string;
  /** The site's address, for the User-Agent; the one kept in settings by default. */
  origin?: string;
}

const LINK_SELECT = `SELECT l.id, l.player_id, l.callsign, l.sealed_key, l.first_from, l.last_logid, l.pull_state, l.last_pull_at, l.next_due_at, l.failures,
       p.callsign AS player_callsign
  FROM qrz_links l JOIN players p ON p.id = l.player_id`;
const DUE_L = DUE_WHERE.replace(/\b(storage|paused|next_due_at|check_due_at)\b/g, 'l.$1');

export type QrzCounts = { links: number; pages: number; added: number; changed: number; removed: number; dropped: number };

export async function qrzJob(c: JobContext, deps: QrzJobDeps = {}): Promise<JobResult> {
  const db = c.env.DB;
  const now = c.now;
  if (!(await qrzDue(c.env, now))) return { outcome: 'idle', counts: {} };
  const links = (
    await db
      .prepare(`${LINK_SELECT} WHERE ${DUE_L} ORDER BY min(coalesce(l.next_due_at, 9e15), coalesce(l.check_due_at, 9e15)), l.id LIMIT ?2`)
      .bind(now, QRZ_JOB_LINKS)
      .all<DueLink>()
  ).results;
  const counts = await pullLinks(c, links, deps);
  const again = !!(await db.prepare(`SELECT 1 AS x FROM qrz_links WHERE ${DUE_WHERE} LIMIT 1`).bind(now).first());
  return { outcome: 'ok', counts, again };
}

/** "Pull now" (FR-015): one page of one due site link, inside the member's request. */
export async function pullOneNow(c: JobContext, linkId: number, deps: QrzJobDeps = {}): Promise<QrzCounts> {
  const link = await c.env.DB.prepare(`${LINK_SELECT} WHERE l.id = ?2 AND ${DUE_L}`).bind(c.now, linkId).first<DueLink>();
  return pullLinks(c, link ? [{ ...link, trigger: 'now' }] : [], deps);
}

/** One request per link, together; then the replies in order while the CPU budget lasts. */
async function pullLinks(c: JobContext, links: DueLink[], deps: QrzJobDeps): Promise<QrzCounts> {
  const db = c.env.DB;
  const now = c.now;
  const cpu = deps.cpu ?? (() => performance.now());
  const random = deps.random ?? Math.random;
  const counts: QrzCounts = { links: 0, pages: 0, added: 0, changed: 0, removed: 0, dropped: 0 };
  if (!links.length) return counts;
  let origin = deps.origin;
  if (origin === undefined) {
    const kept = await db.prepare('SELECT value_json FROM settings WHERE key = ?1').bind(QRZ_ORIGIN_SETTING).first<{ value_json: string }>();
    origin = kept ? (JSON.parse(kept.value_json) as string) : undefined;
  }
  const userAgent = qrzUserAgent('WorkedAll', c.env.APP_VERSION || 'dev', origin ? `+${origin}` : 'scheduled');
  const url = deps.url ?? qrzEndpoint(c.env, null);

  const plans = links.map((link) => {
    const pulling = link.next_due_at !== null && link.next_due_at <= now;
    const state = parseState(link.pull_state) ?? startState(link, !pulling, now);
    return { link, state };
  });
  // Waiting costs no CPU: the requests go out together.
  const replies = await Promise.all(
    plans.map(async ({ link, state }): Promise<{ reply: QrzReply } | { error: unknown }> => {
      try {
        const key = await openKey(c.env, link);
        return { reply: await qrzFetch(c.fetch, { key, options: optionsOf(state, link, now), userAgent, url }) };
      } catch (error) {
        return { error };
      }
    }),
  );

  const started = cpu();
  for (let i = 0; i < plans.length; i++) {
    if (i > 0 && cpu() - started > STEP_CPU_MS) {
      counts.dropped++;
      continue;
    }
    const { link, state } = plans[i]!;
    const got = replies[i]!;
    counts.links++;
    if ('error' in got) await failed(db, link, state, got.error, now, random);
    else if (state.k === 'c') counts.removed += await checked(db, link, got.reply, now, random);
    else {
      const r = await stored(c, link, state, got.reply, random);
      counts.pages += r.page ? 1 : 0;
      counts.added += r.added;
      counts.changed += r.changed;
    }
  }
  return counts;
}

/** Stores one page; moves the link's place on, or ends its pull. */
async function stored(c: JobContext, link: DueLink, s: PullState, reply: QrzReply, random: () => number) {
  const db = c.env.DB;
  const now = c.now;
  let full = false;
  let page = false;
  let added = 0;
  let changed = 0;
  let highest = 0;
  if (reply.kind === 'records') {
    const r = await processPage(db, c.store, link, reply.adif, {
      playerCallsign: link.player_callsign,
      now,
      importToken: `qrz-${link.id}-${now}-${s.k}${s.n}`,
    });
    if (r.fetched > 0) await foldUpload(db, r.importId, now);
    page = true;
    added = r.added;
    changed = r.changed;
    highest = r.highestLogid;
    s.f += r.fetched;
    s.a += r.added;
    s.c += r.changed;
    full = r.fetched >= QRZ_PAGE && highest >= s.n;
  }
  let next: PullState | null = null;
  if (full) next = { ...s, n: highest + 1 };
  else if (s.k === 'a' && link.last_pull_at) next = { k: 'm', n: 0, d: day(link.last_pull_at - DAY), f: s.f, a: s.a, c: s.c };

  if (next) {
    await db.prepare('UPDATE qrz_links SET pull_state = ?2, last_logid = max(last_logid, ?3) WHERE id = ?1').bind(link.id, JSON.stringify(next), highest).run();
    return { page, added, changed };
  }
  const outcome = s.a > 0 || s.c > 0 ? 'ok' : 'empty';
  const writes = [
    db
      .prepare(
        `UPDATE qrz_links SET pull_state = NULL, last_logid = max(last_logid, ?2), last_pull_at = ?3, last_outcome = ?4, last_added = ?5,
                last_changed = ?6, failures = 0, next_due_at = ?7 WHERE id = ?1`,
      )
      .bind(link.id, highest, now, outcome, s.a, s.c, now + DAY + jitter(random)),
    audit(db, now, link, 'qrz.pull', { fetched: s.f, added: s.a, changed: s.c, outcome }),
  ];
  // Pulled contacts are scored as an upload's are once finished: by the scoring job.
  if (s.a > 0) writes.push(queueQrzRescore(db, link.player_id, now));
  await db.batch(writes);
  return { page, added, changed };
}

/** The weekly check: log ids the site holds that QRZ no longer lists, within the ids QRZ sent. */
async function checked(db: D1Database, link: DueLink, reply: QrzReply, now: number, random: () => number): Promise<number> {
  let gone: number[] = [];
  if (reply.kind === 'logids' && reply.ids.length) {
    const theirs = new Set(reply.ids);
    const lo = Math.min(...reply.ids);
    const hi = Math.max(...reply.ids);
    const held = await db
      .prepare('SELECT logid FROM qrz_records WHERE link_id = ?1 AND logid BETWEEN ?2 AND ?3')
      .bind(link.id, lo, hi)
      .all<{ logid: number }>();
    gone = held.results.map((r) => r.logid).filter((id) => !theirs.has(id));
  }
  const writes: D1PreparedStatement[] = [];
  if (gone.length) {
    const fps = await removedFingerprints(db, link.id, gone);
    writes.push(deleteLogidsStmt(db, link.id, gone));
    if (fps.length) writes.push(excludeIfOrphaned(db, link.player_id, fps, null, now), queueQrzRescore(db, link.player_id, now));
  }
  writes.push(
    db
      .prepare('UPDATE qrz_links SET pull_state = NULL, check_due_at = ?2, last_changed = last_changed + ?3 WHERE id = ?1')
      .bind(link.id, now + CHECK_EVERY + jitter(random), gone.length),
    audit(db, now, link, 'qrz.check', { removed: gone.length, outcome: 'ok' }),
  );
  await db.batch(writes);
  return gone.length;
}

/** A refusal pauses the link (FR-014); anything else counts a failure and waits (R6). */
async function failed(db: D1Database, link: DueLink, s: PullState, e: unknown, now: number, random: () => number): Promise<void> {
  if (e instanceof QrzRefused) {
    await db.batch([
      db.prepare("UPDATE qrz_links SET paused = 'refused', paused_at = ?2, last_outcome = 'refused', pull_state = NULL WHERE id = ?1").bind(link.id, now),
      audit(db, now, link, s.k === 'c' ? 'qrz.check' : 'qrz.pull', { outcome: 'refused' }),
    ]);
    return;
  }
  const outcome = e instanceof QrzUnreadable ? 'unreadable' : 'failed';
  const failures = link.failures + 1;
  const wait = now + backOff(failures) + (failures < 3 ? jitter(random) : 0);
  const due = s.k === 'c' ? 'check_due_at' : 'next_due_at';
  await db.batch([
    db.prepare(`UPDATE qrz_links SET failures = ?2, last_outcome = ?3, ${due} = ?4 WHERE id = ?1`).bind(link.id, failures, outcome, wait),
    audit(db, now, link, s.k === 'c' ? 'qrz.check' : 'qrz.pull', { outcome, failures }),
  ]);
}
