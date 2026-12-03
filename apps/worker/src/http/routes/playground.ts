/**
 * The rules playground's two reads (010 research R4, R5; contracts/http.md). Public, cached and
 * read only: the reference-data versions the browser scores a draft with (names and versions,
 * never list entries), and the stored rules of contests that aren't drafts.
 */
import type { RequestContext, Router } from '@sdarc/radio-kit/http';
import type { WorkerEnv } from '../../env.js';
import { cachedJson, publicJson } from '../../public/cache.js';
import { SHIPPED_LISTS } from '@worked-all/refdata';
import { createD1RefStore } from '../../refdata/d1-store.js';
import { codes } from '../errors.js';

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const PUBLIC = "status IN ('published', 'open', 'closed', 'judging', 'final')";

class NotPublic extends Error {}

async function playground(c: RequestContext<WorkerEnv>): Promise<Response> {
  const db = c.env.DB;
  const version = db.prepare(
    `SELECT COALESCE((SELECT id FROM country_file_versions ORDER BY id DESC LIMIT 1), '') || '|' ||
            COALESCE((SELECT group_concat(name || '@' || revision) FROM (SELECT name, revision FROM lists ORDER BY name)), '') || '|' ||
            COALESCE((SELECT MAX(updated_at) || ':' || COUNT(*) FROM contests WHERE ${PUBLIC}), '') AS v`,
  );
  const json = await cachedJson(
    db,
    'playground',
    version,
    async () => {
      const latest = await createD1RefStore(db).latestVersion();
      const synced = (await db.prepare('SELECT name, revision FROM lists ORDER BY name').all<{ name: string; revision: number }>()).results;
      const contests = (
        await db.prepare(`SELECT id, title, status FROM contests WHERE ${PUBLIC} ORDER BY starts_at, id`).all<{ id: string; title: string; status: string }>()
      ).results;
      const lists = [
        ...Object.entries(SHIPPED_LISTS).map(([name, l]) => ({ name, version: `${name}@${l.version}` })),
        ...synced.filter((l) => !SHIPPED_LISTS[l.name]).map((l) => ({ name: l.name, version: `${l.name}@${l.revision}` })),
      ];
      return { local: false, country: latest ? { version: latest.id } : null, lists, contests };
    },
    c.now,
  );
  return publicJson(json);
}

async function document(c: RequestContext<WorkerEnv>): Promise<Response> {
  const id = c.params.id!;
  if (!ID.test(id)) throw codes.fail('NOT_FOUND', 'No such contest.');
  const db = c.env.DB;
  try {
    const json = await cachedJson(
      db,
      `document:${id}`,
      db.prepare("SELECT rules_hash || ':' || status AS v FROM contests WHERE id = ?1").bind(id),
      async () => {
        const row = await db
          .prepare(`SELECT id, title, status, rules_json FROM contests WHERE id = ?1 AND ${PUBLIC}`)
          .bind(id)
          .first<{ id: string; title: string; status: string; rules_json: string }>();
        if (!row) throw new NotPublic();
        return { id: row.id, title: row.title, status: row.status, rules: JSON.parse(row.rules_json) as unknown };
      },
      c.now,
    );
    return publicJson(json);
  } catch (e) {
    if (e instanceof NotPublic) throw codes.fail('NOT_FOUND', 'No such contest.');
    throw e;
  }
}

export function registerPlaygroundRoutes(router: Router<WorkerEnv>): void {
  router.get('/playground', playground);
  router.get('/contests/:id/document', document);
}
