/**
 * 030 (contracts/cli.md; research R13; ADR-0031): `npm run admin -- activity backfill [--reason "…"]`.
 * Rebuilds `activity_weeks` and `member_activity` from the completed uploads already stored, in
 * local Node, as the live fold (apps/worker/src/activity/fold.ts) would have written them. Without
 * `--reason` it only previews. Organiser re-runs are left out, as the live fold leaves them out.
 */
import { isoWeek } from '../../apps/worker/src/public/snapshot.js';
import { UPLOAD_ROWS_PER_DAY } from '../../apps/worker/src/scoring/limits.js';
import { recordWritesStmt, rowsWrittenBy, rowsWrittenToday } from '../../apps/worker/src/scoring/usage.js';
import { ok, parseArgs, UsageError, type CommandResult } from '../admin/args.js';
import type { AdminContext } from '../admin/context.js';

const USAGE = 'usage: activity backfill [--reason "<why>"] [--json]';
/** Statements per D1 batch. */
const CHUNK = 50;

interface Upload {
  id: string;
  player_id: number;
  source: string | null;
  replace_games_json: string;
  affected_games_json: string;
  records_accepted: number;
  records_removed: number;
  completed_at: number;
}

interface Week {
  contest_id: string;
  week: string;
  uploads: number;
  uploaders: number;
  accepted: number;
  removed: number;
  hand: number;
  improved: number;
}

interface Member {
  player_id: number;
  last_upload_at: number | null;
  uploads: number;
  last_source: string | null;
  hand: number;
}

export interface Rebuilt {
  weeks: Week[];
  members: Member[];
  uploads: number;
}

/** Works out both tables from what is stored. Reads only. */
export async function rebuild(db: D1Database): Promise<Rebuilt> {
  const uploads = (
    await db
      .prepare(
        `SELECT id, player_id, source, replace_games_json, affected_games_json, records_accepted, records_removed, completed_at
           FROM imports WHERE status = 'completed' AND completed_at IS NOT NULL AND (source IS NULL OR source NOT LIKE 'Organiser re-run:%')
          ORDER BY completed_at, id`,
      )
      .all<Upload>()
  ).results;
  // Contacts each upload stored first, per scheme it touched whose period holds them.
  const firsts = (
    await db
      .prepare(
        `SELECT c.first_import_id AS imp, k.id AS contest, COUNT(*) AS n
           FROM contacts c JOIN imports i ON i.id = c.first_import_id
           JOIN contests k ON k.id IN (SELECT value FROM json_each(i.affected_games_json)) AND c.qso_at >= k.starts_at AND c.qso_at < k.ends_at
          GROUP BY c.first_import_id, k.id`,
      )
      .all<{ imp: string; contest: string; n: number }>()
  ).results;
  const removedRows = (
    await db
      .prepare(
        'SELECT import_id AS imp, contest_id AS contest, COUNT(*) AS n FROM contact_exclusions WHERE import_id IS NOT NULL GROUP BY import_id, contest_id',
      )
      .all<{ imp: string; contest: string; n: number }>()
  ).results;
  const improvedRows = (
    await db.prepare('SELECT contest_id AS contest, player_id AS player, at FROM activity ORDER BY at').all<{ contest: string; player: number; at: number }>()
  ).results;

  const key = (a: string, b: string) => `${a}\u0000${b}`;
  const accepted = new Map(firsts.map((f) => [key(f.imp, f.contest), f.n]));
  const removed = new Map(removedRows.map((r) => [key(r.imp, r.contest), r.n]));
  const weeks = new Map<string, Week>();
  const week = (contest: string, w: string) => {
    const k = key(contest, w);
    let row = weeks.get(k);
    if (!row) weeks.set(k, (row = { contest_id: contest, week: w, uploads: 0, uploaders: 0, accepted: 0, removed: 0, hand: 0, improved: 0 }));
    return row;
  };
  const uploaded = new Set<string>();
  const members = new Map<number, Member>();

  for (const u of uploads) {
    const w = isoWeek(u.completed_at);
    const hand = u.source === 'hand';
    const schemes = [...new Set([...(JSON.parse(u.affected_games_json) as string[]), ...(JSON.parse(u.replace_games_json) as string[])])];
    for (const s of schemes) {
      const row = week(s, w);
      const n = accepted.get(key(u.id, s)) ?? 0;
      row.removed += removed.get(key(u.id, s)) ?? 0;
      if (hand) row.hand += n;
      else {
        row.uploads++;
        row.accepted += n;
        const who = `${s}|${w}|${u.player_id}`;
        if (!uploaded.has(who)) {
          uploaded.add(who);
          row.uploaders++;
        }
      }
    }
    const all = week('*', w);
    all.removed += u.records_removed;
    const m = members.get(u.player_id) ?? { player_id: u.player_id, last_upload_at: null, uploads: 0, last_source: null, hand: 0 };
    if (hand) {
      all.hand += u.records_accepted;
      m.hand += u.records_accepted;
    } else {
      all.uploads++;
      all.accepted += u.records_accepted;
      const who = `*|${w}|${u.player_id}`;
      if (!uploaded.has(who)) {
        uploaded.add(who);
        all.uploaders++;
      }
      m.uploads++;
      m.last_upload_at = u.completed_at;
      m.last_source = u.source === null ? null : u.source.slice(0, 60);
    }
    members.set(u.player_id, m);
  }

  // Members whose score went up: one per member, scheme and week with an activity row (006).
  const improved = new Set<string>();
  for (const a of improvedRows) {
    const w = isoWeek(a.at);
    const k = `${a.contest}|${w}|${a.player}`;
    if (improved.has(k)) continue;
    improved.add(k);
    week(a.contest, w).improved++;
  }

  return {
    weeks: [...weeks.values()].sort((a, b) => a.contest_id.localeCompare(b.contest_id) || a.week.localeCompare(b.week)),
    members: [...members.values()].sort((a, b) => a.player_id - b.player_id),
    uploads: uploads.length,
  };
}

function writeStmts(db: D1Database, r: Rebuilt): D1PreparedStatement[] {
  return [
    db.prepare('DELETE FROM activity_weeks'),
    db.prepare('DELETE FROM member_activity'),
    ...r.weeks.map((w) =>
      db
        .prepare('INSERT INTO activity_weeks (contest_id, week, uploads, uploaders, accepted, removed, hand, improved) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)')
        .bind(w.contest_id, w.week, w.uploads, w.uploaders, w.accepted, w.removed, w.hand, w.improved),
    ),
    ...r.members.map((m) =>
      db
        .prepare('INSERT INTO member_activity (player_id, last_upload_at, uploads, last_source, hand) VALUES (?1, ?2, ?3, ?4, ?5)')
        .bind(m.player_id, m.last_upload_at, m.uploads, m.last_source, m.hand),
    ),
  ];
}

export async function activityCommand(c: AdminContext, command: string | null, argv: readonly string[]): Promise<CommandResult> {
  if (command !== 'backfill') throw new UsageError(USAGE);
  const a = parseArgs(argv);
  if (a.positional.length) throw new UsageError(USAGE);
  const reason = a.has('reason') ? (a.get('reason') ?? '').trim() : null;
  if (reason === '') throw new UsageError('--reason needs a few words saying why.');

  const r = await rebuild(c.db);
  const schemes = new Set(r.weeks.filter((w) => w.contest_id !== '*').map((w) => w.contest_id)).size;
  const summary = { weeks: r.weeks.length, schemes, members: r.members.length, uploads: r.uploads };
  const what = `${r.weeks.length} weekly rows for ${schemes} scheme${schemes === 1 ? '' : 's'} and ${r.members.length} member${r.members.length === 1 ? '' : 's'} (from ${r.uploads} upload${r.uploads === 1 ? '' : 's'})`;
  const note = "Note: for past uploads, contacts per scheme are those each upload stored first, so re-sent contacts aren't counted.";
  if (reason === null) return { code: 0, text: `Would write ${what}.\n${note}\n\nPreview: nothing was written. Add --reason "<why>" to write.`, json: summary };

  // All or nothing: about two rows written per row (the row and its index), plus the deletes' rows.
  const estimate = 2 * (r.weeks.length + r.members.length) + 2 * summary.weeks + 10;
  const used = await rowsWrittenToday(c.db, c.now);
  if (used + estimate > UPLOAD_ROWS_PER_DAY)
    return {
      code: 4,
      text: `Stopped before writing: about ${estimate} rows are needed and ${used.toLocaleString('en-GB')} of today's write budget of ${UPLOAD_ROWS_PER_DAY.toLocaleString('en-GB')} rows is used. Run it again after 00:00 UTC.`,
      json: { ...summary, stoppedForBudget: true },
    };
  const stmts = writeStmts(c.db, r);
  let written = 0;
  for (let i = 0; i < stmts.length; i += CHUNK) written += rowsWrittenBy(await c.db.batch(stmts.slice(i, i + CHUNK)));
  await c.db.batch([
    recordWritesStmt(c.db, written, c.now),
    c.db
      .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(c.now, c.actor, 'activity.backfill', `${r.weeks.length + r.members.length} rows`, reason, JSON.stringify(summary)),
  ]);
  return ok(`Wrote ${what}.\n${note}`, { ...summary, written });
}
