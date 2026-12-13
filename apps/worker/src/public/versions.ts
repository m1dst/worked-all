/**
 * Versions for cached public responses (006 research R2). A contest's `scores_version` is bumped
 * in the same D1 batch as every write that changes what its public pages show: scores (005 finish,
 * job final step, rebuild apply, deletion) and who is visible (004 enter, withdraw, group and
 * declaration changes, account deletion). A failed batch bumps nothing.
 */

import { REVEALED_SECRETS_SQL } from '../contests/secrets.js';

export function bumpScoresStmt(db: D1Database, contestId: string, now: number): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO contest_versions (contest_id, scores_version, updated_at) SELECT ?1, 1, ?2 WHERE EXISTS (SELECT 1 FROM contests WHERE id = ?1)
       ON CONFLICT (contest_id) DO UPDATE SET scores_version = scores_version + 1, updated_at = excluded.updated_at`,
    )
    .bind(contestId, now);
}

/** Bumps every contest a player has an entry in (account deletion, alias changes). */
export function bumpPlayerContestsStmt(db: D1Database, playerId: number, now: number): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO contest_versions (contest_id, scores_version, updated_at) SELECT contest_id, 1, ?2 FROM entries WHERE player_id = ?1 AND true
       ON CONFLICT (contest_id) DO UPDATE SET scores_version = scores_version + 1, updated_at = excluded.updated_at`,
    )
    .bind(playerId, now);
}

export function bumpSiteStmt(db: D1Database, name: 'hall-of-fame', now: number): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO site_versions (name, version, updated_at) VALUES (?1, 1, ?2)
       ON CONFLICT (name) DO UPDATE SET version = version + 1, updated_at = excluded.updated_at`,
    )
    .bind(name, now);
}

/** A statement reading a contest's public version: its rules, status and scores (one row). */
export function contestVersionStmt(db: D1Database, contestId: string): D1PreparedStatement {
  return db
    .prepare(
      `SELECT c.rules_hash || ':' || c.status || ':' || c.updated_at || ':' || COALESCE(v.scores_version, 0) AS v
         FROM contests c LEFT JOIN contest_versions v ON v.contest_id = c.id WHERE c.id = ?1`,
    )
    .bind(contestId);
}

/**
 * 034: a board's public version — the contest's, and how many of its secret-bonus scopes are
 * revealed at `now`, so a period table's bonus detail appears on the first request after a reveal.
 */
export function boardVersionStmt(db: D1Database, contestId: string, now: number): D1PreparedStatement {
  return db
    .prepare(
      `SELECT c.rules_hash || ':' || c.status || ':' || c.updated_at || ':' || COALESCE(v.scores_version, 0) || ':' || ${REVEALED_SECRETS_SQL} AS v
         FROM contests c LEFT JOIN contest_versions v ON v.contest_id = c.id WHERE c.id = ?1`,
    )
    .bind(contestId, now);
}

/** The site-wide public version: every contest's version, and the Hall of Fame's (an SQL expression). */
export const SITE_VERSION_SQL = `SELECT COALESCE((SELECT group_concat(c.id || ':' || c.status || ':' || c.updated_at || ':' || COALESCE(v.scores_version, 0), ',')
                        FROM contests c LEFT JOIN contest_versions v ON v.contest_id = c.id), '')
            || '|' || COALESCE((SELECT version FROM site_versions WHERE name = 'hall-of-fame'), 0)`;

export function siteVersionStmt(db: D1Database): D1PreparedStatement {
  return db.prepare(`${SITE_VERSION_SQL} AS v`);
}
