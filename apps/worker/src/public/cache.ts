/**
 * Cached public responses (006 research R2). A response is stored in D1 with the version it was
 * computed for; a request reads the current version, then the stored row, and returns the stored
 * JSON when they match. An isolate memo of the last response per key, checked against
 * the same version, saves reading the stored JSON again. Public data only: never call this for
 * anything personal.
 */
import { API_SECURITY_HEADERS } from '@sdarc/radio-kit/http';

const MAX_CACHED_BYTES = 1_048_576;

/**
 * The shape of the public responses (028 research R13). It is part of every cached version, so a
 * deploy that changes what a response holds rebuilds what was cached before, instead of serving it
 * until the data next changes. Bump it whenever a public response gains, loses or changes a field.
 * f1: 028 country flags.
 * f2: awards in showing order, the whole-contest awards last (owner, 2026-12-13).
 * f3: 034 period tables' bonus detail and introductions.
 * f4: a period board counts only those who took part (owner, 2026-12-13, not bumped then), and
 *     the progress grid's column cap.
 * f5: a period table's best contact carries the worked callsign's flag; period column headings
 *     start with a capital; no callsign tiles beside breakdown columns (owner, 2026-12-14).
 * f6: no progress grid on a board of open callsigns (owner, 2026-12-15).
 */
export const PUBLIC_VIEWS_FORMAT = 'f6';
const memo = new Map<string, { version: string; json: string; at: number }>();
const MAX_MEMO = 200;

/** For tests and benches. */
export function clearPublicMemo(): void {
  memo.clear();
}

/**
 * The JSON text for `key` at the version `versionStmt` returns (column `v`): from the isolate memo
 * or `public_cache` when their version matches, else from `compute()` (then stored). A response over 1 MB is
 * served uncached and counted in the log (a count and the key's kind, never contents).
 */
export async function cachedJson(db: D1Database, key: string, versionStmt: D1PreparedStatement, compute: () => Promise<unknown>, now: number): Promise<string> {
  const version = `${PUBLIC_VIEWS_FORMAT}|${String((await versionStmt.first<{ v?: unknown }>())?.v ?? '')}`;
  const hit = memo.get(key);
  if (hit && hit.version === version) return hit.json;
  const stored = (await db.prepare('SELECT version, json FROM public_cache WHERE key = ?1').bind(key).first<{ version: string; json: string }>()) ?? undefined;
  let json: string;
  if (stored && stored.version === version) json = stored.json;
  else {
    json = JSON.stringify(await compute());
    if (json.length <= MAX_CACHED_BYTES) {
      await db
        .prepare(
          'INSERT INTO public_cache (key, version, json, created_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (key) DO UPDATE SET version = ?2, json = ?3, created_at = ?4',
        )
        .bind(key, version, json, now)
        .run();
    } else console.log(JSON.stringify({ event: 'public_cache_oversize', kind: key.split(':')[0], bytes: json.length }));
  }
  if (memo.size >= MAX_MEMO) memo.delete(memo.keys().next().value!);
  memo.set(key, { version, json, at: Date.now() });
  return json;
}

/** A public JSON response from cached text. */
export function publicJson(json: string): Response {
  return new Response(json, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=30', ...API_SECURITY_HEADERS } });
}
