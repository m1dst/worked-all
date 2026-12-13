/**
 * 030 `GET /organiser/activity/members` and its CSV (contracts/http.md; research R5; US3): each
 * member taking part in the season with a status, and members-list callsigns that aren't registered.
 * One D1 batch over `players`, approved aliases, `entries`, `member_activity` and the open members
 * list periods.
 */
import { SEASON } from './overview.js';
import { quietDaysOf, quietDaysStmt } from './settings.js';

const DAY = 86_400;

export type Status = 'active' | 'quiet' | 'never' | 'unregistered';
export const STATUSES: readonly Status[] = ['active', 'quiet', 'never', 'unregistered'];
export const STATUS_WORDS: Record<Status, string> = {
  active: 'Active',
  quiet: 'Gone quiet',
  never: 'Entered, never uploaded',
  unregistered: 'Not registered',
};

export interface MemberRow {
  callsign: string;
  status: Status;
  aliases?: string[];
  schemes?: string[];
  lastUploadAt?: string | null;
  uploads?: number;
  enteredAt?: string;
  lastSource?: string;
}

export interface MembersView {
  quietDays: number;
  schemes: { id: string; title: string }[];
  members: MemberRow[];
}

const TAKING_PART = `taking AS (
  SELECT e.player_id, group_concat(e.contest_id, ' ') AS schemes, MIN(e.entered_at) AS entered, MAX(e.first_upload_at) AS up
    FROM entries e JOIN players p ON p.id = e.player_id AND p.status = 'active'
   WHERE e.status = 'active' AND e.contest_id IN (SELECT id FROM season)
   GROUP BY e.player_id)`;

const iso = (s: number) => new Date(s * 1000).toISOString();

export async function activityMembers(db: D1Database, now: number): Promise<MembersView> {
  const [season, quiet, members, aliases, unregistered] = await db.batch([
    db.prepare(`WITH ${SEASON} SELECT id, title FROM contests WHERE id IN (SELECT id FROM season) ORDER BY starts_at, id`),
    quietDaysStmt(db),
    db.prepare(
      `WITH ${SEASON}, ${TAKING_PART}
       SELECT p.id, p.callsign, t.schemes, t.entered, t.up, m.last_upload_at, m.uploads, m.last_source
         FROM taking t JOIN players p ON p.id = t.player_id LEFT JOIN member_activity m ON m.player_id = t.player_id`,
    ),
    db.prepare(
      `WITH ${SEASON}, ${TAKING_PART}
       SELECT a.player_id, a.callsign FROM player_aliases a JOIN taking t ON t.player_id = a.player_id WHERE a.status = 'approved' ORDER BY a.callsign`,
    ),
    db
      .prepare(
        `SELECT DISTINCT l.value AS callsign FROM list_periods l
          WHERE l.list = 'members' AND l.valid_to IS NULL AND l.valid_from <= ?1
            AND NOT EXISTS (SELECT 1 FROM players p WHERE p.callsign = l.value)
            AND NOT EXISTS (SELECT 1 FROM player_aliases a WHERE a.callsign = l.value AND a.status = 'approved')`,
      )
      .bind(now),
  ]);
  const quietDays = quietDaysOf((quiet!.results[0] as { value_json?: string } | undefined)?.value_json);
  const cutoff = now - quietDays * DAY;
  const aliasesOf = new Map<number, string[]>();
  for (const a of aliases!.results as { player_id: number; callsign: string }[])
    aliasesOf.set(a.player_id, [...(aliasesOf.get(a.player_id) ?? []), a.callsign]);
  type Row = {
    id: number;
    callsign: string;
    schemes: string;
    entered: number;
    up: number | null;
    last_upload_at: number | null;
    uploads: number | null;
    last_source: string | null;
  };
  const rows: MemberRow[] = (members!.results as Row[]).map((r) => {
    const status: Status = r.up === null ? 'never' : r.last_upload_at !== null && r.last_upload_at >= cutoff ? 'active' : 'quiet';
    return {
      callsign: r.callsign,
      aliases: aliasesOf.get(r.id) ?? [],
      schemes: r.schemes.split(' ').sort(),
      status,
      lastUploadAt: r.last_upload_at === null ? null : iso(r.last_upload_at),
      uploads: r.uploads ?? 0,
      ...(status === 'never' ? { enteredAt: iso(r.entered) } : {}),
      ...(r.last_source ? { lastSource: r.last_source } : {}),
    };
  });
  for (const u of unregistered!.results as { callsign: string }[]) rows.push({ callsign: u.callsign, status: 'unregistered' });
  rows.sort((a, b) => a.callsign.localeCompare(b.callsign));
  return { quietDays, schemes: season!.results as { id: string; title: string }[], members: rows };
}

/** A quoted CSV cell; one a spreadsheet would run as a formula gets a leading `'`. */
export function csvCell(value: string): string {
  const v = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${v.replaceAll('"', '""')}"`;
}

export function filterMembers(members: readonly MemberRow[], filter: { status: Status[] | null; scheme: string | null }): MemberRow[] {
  return members.filter((m) => (!filter.status || filter.status.includes(m.status)) && (!filter.scheme || (m.schemes ?? []).includes(filter.scheme)));
}

export function membersCsv(members: readonly MemberRow[]): string {
  const lines = ['callsign,aliases,schemes,last_upload,uploads,status'];
  for (const m of members)
    lines.push(
      [
        m.callsign,
        (m.aliases ?? []).join(' '),
        (m.schemes ?? []).join(' '),
        m.lastUploadAt ? m.lastUploadAt.slice(0, 10) : '',
        m.uploads === undefined ? '' : String(m.uploads),
        STATUS_WORDS[m.status],
      ]
        .map(csvCell)
        .join(','),
    );
  return `${lines.join('\r\n')}\r\n`;
}
