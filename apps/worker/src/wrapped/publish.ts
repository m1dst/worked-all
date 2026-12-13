/**
 * 029 (contracts/cli.md; data-model.md): the statements that publish, republish and take down a
 * Year on the Air edition, sent by the organiser's command in one batch (all or nothing).
 */
import type { ClubYear, MemberYear } from '@worked-all/rules-engine';

export interface Edition {
  year: number;
  from: number;
  to: number;
  countryVersion: string;
  publishedAt: number;
}

/** Member rows per insert: each is at most 8 KB, so a statement's JSON stays well under D1's limits. */
const MEMBERS_PER_INSERT = 25;

export function publishStmts(
  db: D1Database,
  e: Edition,
  members: readonly { playerId: number; figures: MemberYear }[],
  club: ClubYear | null,
  audit: { actor: string; reason: string; detail: unknown },
): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO wrapped_years (year, period_from, period_to, country_version, published_at, showing, members)
         VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6)
         ON CONFLICT (year) DO UPDATE SET period_from = excluded.period_from, period_to = excluded.period_to,
           country_version = excluded.country_version, published_at = excluded.published_at, showing = 1, members = excluded.members`,
      )
      .bind(e.year, e.from, e.to, e.countryVersion, e.publishedAt, members.length),
    db.prepare('DELETE FROM wrapped_members WHERE year = ?1').bind(e.year),
    db.prepare('DELETE FROM wrapped_club WHERE year = ?1').bind(e.year),
  ];
  for (let i = 0; i < members.length; i += MEMBERS_PER_INSERT) {
    const chunk = members.slice(i, i + MEMBERS_PER_INSERT).map((m) => ({ p: m.playerId, f: JSON.stringify(m.figures) }));
    stmts.push(
      db
        .prepare(
          "INSERT INTO wrapped_members (year, player_id, figures_json) SELECT ?1, json_extract(value, '$.p'), json_extract(value, '$.f') FROM json_each(?2)",
        )
        .bind(e.year, JSON.stringify(chunk)),
    );
  }
  if (club) stmts.push(db.prepare('INSERT INTO wrapped_club (year, figures_json) VALUES (?1, ?2)').bind(e.year, JSON.stringify(club)));
  stmts.push(auditStmt(db, e.publishedAt, audit.actor, 'wrapped.publish', String(e.year), audit.reason, audit.detail));
  return stmts;
}

export function offStmts(db: D1Database, year: number, now: number, audit: { actor: string; reason: string; members: number }): D1PreparedStatement[] {
  return [
    db.prepare('DELETE FROM wrapped_members WHERE year = ?1').bind(year),
    db.prepare('DELETE FROM wrapped_club WHERE year = ?1').bind(year),
    db.prepare('DELETE FROM wrapped_years WHERE year = ?1').bind(year),
    auditStmt(db, now, audit.actor, 'wrapped.off', String(year), audit.reason, { members: audit.members }),
  ];
}

export function pictureStmts(db: D1Database, year: number, png: Uint8Array, now: number, audit: { actor: string; reason: string }): D1PreparedStatement[] {
  return [
    db.prepare('UPDATE wrapped_years SET og_png = ?2, og_version = og_version + 1 WHERE year = ?1').bind(year, png),
    auditStmt(db, now, audit.actor, 'wrapped.picture', String(year), audit.reason, { bytes: png.byteLength }),
  ];
}

export function auditStmt(
  db: D1Database,
  at: number,
  actor: string,
  action: string,
  target: string,
  reason: string | null,
  detail: unknown,
): D1PreparedStatement {
  return db
    .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(at, actor, action, target, reason, JSON.stringify(detail));
}
