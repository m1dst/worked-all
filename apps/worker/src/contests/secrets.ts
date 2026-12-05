/**
 * Secret bonus rules (023, ADR-0024, data-model §4). A contest's public rules carry one fingerprint
 * per scope; the rules and salts are stored here, privately, after `checkSecrets` has matched them
 * to those fingerprints. A scope is revealed when its uploads close (its segment's, else the
 * contest's); before that no public route may read `salt` or `rules_json`.
 */
import { revealAt, type Contest, type SecretScope } from '@worked-all/rules-engine';

export interface SecretRow {
  contest_id: string;
  scope: string;
  salt: string;
  rules_json: string;
  fingerprint: string;
  stored_at: number;
}

/**
 * The statements storing `scopes` for a contest (for a batch, after the contest's own row, so the
 * 0010 triggers see the new fingerprints): scopes no longer given are removed, the rest upserted.
 */
export function secretsStmts(
  db: D1Database,
  contestId: string,
  scopes: readonly (SecretScope & { fingerprint: string })[],
  now: number,
): D1PreparedStatement[] {
  const keep = scopes.map((s) => s.scope);
  return [
    db.prepare(`DELETE FROM contest_secrets WHERE contest_id = ?1 AND scope NOT IN (SELECT value FROM json_each(?2))`).bind(contestId, JSON.stringify(keep)),
    ...scopes.map((s) =>
      db
        .prepare(
          `INSERT INTO contest_secrets (contest_id, scope, salt, rules_json, fingerprint, stored_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
           ON CONFLICT (contest_id, scope) DO UPDATE SET salt = ?3, rules_json = ?4, fingerprint = ?5, stored_at = ?6
           WHERE contest_secrets.fingerprint <> ?5`,
        )
        .bind(contestId, s.scope, s.salt, JSON.stringify(s.rules), s.fingerprint, now),
    ),
  ];
}

/** A contest's stored scopes, with their fingerprints. For scoring and organisers only: never serve them unrevealed. */
export async function loadSecretRows(db: D1Database, contestId: string): Promise<SecretRow[]> {
  return (await db.prepare('SELECT * FROM contest_secrets WHERE contest_id = ?1 ORDER BY scope').bind(contestId).all<SecretRow>()).results;
}

export function scopesOf(rows: readonly SecretRow[]): SecretScope[] {
  return rows.map((r) => ({ scope: r.scope, salt: r.salt, rules: JSON.parse(r.rules_json) as SecretScope['rules'] }));
}

/** The commitments with no stored row of the same fingerprint (empty when everything is in place). */
export function unmatchedCommitments(contest: Contest, rows: readonly SecretRow[]): string[] {
  const stored = new Map(rows.map((r) => [r.scope, r.fingerprint]));
  return (contest.secretBonuses?.commitments ?? []).filter((c) => stored.get(c.scope) !== c.fingerprint).map((c) => c.scope);
}

/** Whether a scope's rules are public at `now` (epoch seconds). */
export function isScopeRevealed(contest: Contest, scope: string, now: number): boolean {
  return now >= Date.parse(revealAt(contest, scope)) / 1000;
}

/** The scopes revealed at `now`. */
export function revealedScopes(contest: Contest, rows: readonly SecretRow[], now: number): SecretScope[] {
  return scopesOf(rows.filter((r) => isScopeRevealed(contest, r.scope, now)));
}

/**
 * For cache versions (like 011's REVEALED_SQL): how many of contest `c`'s stored scopes are revealed
 * at ?2, so the first request after a reveal rebuilds. A scope's reveal is its segment's
 * uploadsCloseAt in the rules, else the contest's uploads_close_at.
 */
export const REVEALED_SECRETS_SQL = `(SELECT count(*) FROM contest_secrets s WHERE s.contest_id = c.id AND ?2 >= COALESCE(
    (SELECT unixepoch(json_extract(j.value, '$.uploadsCloseAt')) FROM json_each(c.rules_json, '$.period.segments') j WHERE json_extract(j.value, '$.id') = s.scope),
    c.uploads_close_at))`;

/** What the public may know about a contest's secret bonuses at `now`: fingerprints, reveal times, and revealed scopes in full. */
export interface PublicSecretScope {
  scope: string;
  fingerprint: string;
  revealsAt: string;
  revealed: { salt: string; rules: SecretScope['rules'] } | null;
}

export async function publicSecrets(db: D1Database, contest: Contest, now: number): Promise<PublicSecretScope[] | null> {
  const sb = contest.secretBonuses;
  if (!sb) return null;
  const rows = new Map((await loadSecretRows(db, contest.id)).map((r) => [r.scope, r]));
  return sb.commitments.map((c) => {
    const row = rows.get(c.scope);
    const open = row !== undefined && row.fingerprint === c.fingerprint && isScopeRevealed(contest, c.scope, now);
    return {
      scope: c.scope,
      fingerprint: c.fingerprint,
      revealsAt: revealAt(contest, c.scope),
      revealed: open ? { salt: row.salt, rules: JSON.parse(row.rules_json) as SecretScope['rules'] } : null,
    };
  });
}
