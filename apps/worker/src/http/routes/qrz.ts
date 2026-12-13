/**
 * 032: a member's QRZ logbook links (contracts/http.md). Every POST checks the
 * origin, the session and a limit. No response carries a key, a sealed key or a key's hash, and no
 * key is logged. The relay (`/me/qrz/fetch`) makes exactly one read of QRZ, built only from the
 * kit's option grammar, for a device link whose key the browser holds.
 */
import { consumeLimit } from '@sdarc/radio-kit/auth';
import { assertSameOrigin, jsonResponse, readJson, requireObject, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { QrzError, qrzFetch, QrzOptionError, QrzRefused, QrzUnreadable, qrzUserAgent, type FetchOptions } from '@sdarc/radio-kit/qrz';
import type { WorkerEnv } from '../../env.js';
import { auth, LIMITS } from '../../identity.js';
import { qrzEndpoint } from '../../qrz/endpoint.js';
import { pullOneNow, qrzDue, QRZ_ORIGIN_SETTING } from '../../qrz/job.js';
import { keyHash, normaliseKey, siteKeysOn } from '../../qrz/keys.js';
import { addLink, callsignsHeld, listLinks, ownLink, removeLink, updateLink, type Storage } from '../../qrz/links.js';
import {
  deleteLogidsStmt,
  excludeIfOrphaned,
  linkRecords,
  queueQrzRescore,
  removedFingerprints,
  replacedFingerprints,
  type LogidPair,
} from '../../qrz/records.js';
import { createD1RefStore } from '../../refdata/d1-store.js';
import { codes } from '../errors.js';

const SMALL_BODY = 4 * 1024;
const RECORDS_BODY = 64 * 1024;
const MAX_PAIRS = 500;
const LOGIDS_PAGE = 1000;
/** A contact fingerprint (`station|worked|time|band|mode`); linkRecords keeps only the member's own. */
const FINGERPRINT = /^[^\s]{1,200}$/;

type Outcome = 'ok' | 'empty' | 'refused' | 'failed' | 'unreadable';

const audit = (db: D1Database, at: number, playerId: number, action: string, callsign: string, detail: object) =>
  db
    .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, NULL, ?5)')
    .bind(at, `entrant:${playerId}`, action, callsign, JSON.stringify({ player: playerId, ...detail }));

function linkIdOf(c: RequestContext<WorkerEnv>, raw: unknown = c.params.id): number {
  const n = typeof raw === 'string' ? Number(raw) : raw;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 1) throw codes.fail('NOT_FOUND', 'No such logbook link.');
  return n;
}

const notFound = () => codes.fail('NOT_FOUND', 'No such logbook link.');

/** One read of QRZ. The key goes in the request body to QRZ and nowhere else. */
function readQrz(c: RequestContext<WorkerEnv>, key: string, options: FetchOptions) {
  return qrzFetch(fetch, {
    key,
    options,
    userAgent: qrzUserAgent('WorkedAll', c.env.APP_VERSION || 'dev', `+${c.url.origin}`),
    url: qrzEndpoint(c.env, c.request.url),
  });
}

function outcomeOf(e: QrzError): Outcome {
  if (e instanceof QrzRefused) return 'refused';
  if (e instanceof QrzUnreadable) return 'unreadable';
  return 'failed';
}

/** QRZ's errors as the API's (contracts/http.md). Anything else is rethrown. */
function apiError(e: unknown): never {
  if (e instanceof QrzOptionError) throw codes.fail('VALIDATION_FAILED', `That request can't be sent to QRZ: ${e.message}.`, { field: 'options' });
  if (e instanceof QrzRefused)
    throw codes.fail('QRZ_REFUSED', 'QRZ didn’t accept that key. Check it, and that the logbook has a subscription that allows API access.');
  if (e instanceof QrzUnreadable) throw codes.fail('QRZ_UNREADABLE', 'QRZ’s reply couldn’t be read. Try again later.');
  if (e instanceof QrzError) throw codes.fail('QRZ_UNAVAILABLE', 'QRZ isn’t answering at the moment. Try again later.');
  throw e;
}

/** Proves a key with the smallest read QRZ offers: one log id. */
const prove = (c: RequestContext<WorkerEnv>) => async (key: string) => {
  try {
    await readQrz(c, key, { max: 1, logidsOnly: true });
  } catch (e) {
    apiError(e);
  }
};

/** The job has no request to read the site's address from, so a kept key's request leaves it in settings for QRZ's User-Agent. */
const rememberOrigin = (c: RequestContext<WorkerEnv>) =>
  c.env.DB.prepare(
    'INSERT INTO settings (key, value_json, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at',
  )
    .bind(QRZ_ORIGIN_SETTING, JSON.stringify(c.url.origin), c.now)
    .run();

async function overview(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c);
  const db = c.env.DB;
  const [callsigns, links, pulls] = await Promise.all([
    callsignsHeld(db, p.playerId),
    listLinks(db, p.playerId),
    db
      .prepare(
        `SELECT at, target AS callsign, detail_json FROM audit_log
          WHERE action IN ('qrz.pull', 'qrz.check') AND actor IN (?1, 'job:qrz') AND json_extract(detail_json, '$.player') = ?2
          ORDER BY id DESC LIMIT 10`,
      )
      .bind(`entrant:${p.playerId}`, p.playerId)
      .all<{ at: number; callsign: string; detail_json: string }>(),
  ]);
  return jsonResponse({
    siteKeys: siteKeysOn(c.env),
    callsigns,
    links,
    pulls: pulls.results.map((r) => {
      const d = JSON.parse(r.detail_json) as Record<string, unknown>;
      return {
        at: r.at,
        callsign: r.callsign,
        trigger: d.trigger ?? null,
        added: d.added ?? 0,
        changed: d.changed ?? 0,
        removed: d.removed ?? 0,
        outcome: d.outcome ?? null,
      };
    }),
  });
}

async function add(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const body = requireObject(await readJson(c.request, SMALL_BODY));
  await consumeLimit(c.env.DB, LIMITS.qrzLink, String(p.playerId), c.now);
  const link = await addLink(c.env.DB, c.env, {
    playerId: p.playerId,
    callsign: body.callsign as string,
    key: body.key,
    storage: body.storage as Storage,
    now: c.now,
    prove: prove(c),
  });
  if (link.storage === 'site') await rememberOrigin(c);
  return jsonResponse({ link }, { status: 201 });
}

async function change(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const id = linkIdOf(c);
  const body = requireObject(await readJson(c.request, SMALL_BODY));
  await consumeLimit(c.env.DB, LIMITS.qrzLink, String(p.playerId), c.now);
  const link = await updateLink(c.env.DB, c.env, {
    playerId: p.playerId,
    linkId: id,
    storage: body.storage,
    key: body.key,
    callsign: body.callsign,
    now: c.now,
    prove: prove(c),
  });
  if (!link) throw notFound();
  if (link.storage === 'site') await rememberOrigin(c);
  return jsonResponse({ link });
}

/**
 * "Pull now" for a kept key (FR-015): due at once, and the first page inline when uploads are open
 * and a scheme takes them (FR-014); the job carries on from there.
 */
async function pullNow(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const id = linkIdOf(c);
  await consumeLimit(c.env.DB, LIMITS.qrzPullNow, String(p.playerId), c.now);
  const link = await ownLink(c.env.DB, p.playerId, id);
  if (!link) throw notFound();
  if (link.storage !== 'site') throw codes.fail('QRZ_SITE_KEYS_OFF', 'This logbook’s key is kept on your device: pull it from the upload page.');
  if (link.paused) throw codes.fail('WRONG_STATE', 'This logbook is paused. Give the key again, or move it to a callsign you hold, first.');
  await c.env.DB.prepare('UPDATE qrz_links SET next_due_at = ?2 WHERE id = ?1').bind(id, c.now).run();
  await rememberOrigin(c);
  if (!(await qrzDue(c.env, c.now))) return jsonResponse({ pulling: true }, { status: 202 });
  const r = await pullOneNow({ store: createD1RefStore(c.env.DB), env: c.env, now: c.now, fetch: (input, init) => fetch(input, init), cursor: null }, id, {
    url: qrzEndpoint(c.env, c.request.url),
    origin: c.url.origin,
  });
  return jsonResponse({ pulling: true, ...(r.links ? { added: r.added } : {}) }, { status: 202 });
}

async function remove(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const id = linkIdOf(c);
  await consumeLimit(c.env.DB, LIMITS.qrzLink, String(p.playerId), c.now);
  if (!(await removeLink(c.env.DB, p.playerId, id, c.now))) throw notFound();
  return jsonResponse({ removed: true });
}

/** A device link of the member's whose hash matches the key the browser sent. */
async function deviceLink(c: RequestContext<WorkerEnv>, playerId: number, id: number, key?: string) {
  const link = await ownLink(c.env.DB, playerId, id);
  if (!link) throw notFound();
  if (link.storage !== 'device') throw codes.fail('VALIDATION_FAILED', 'The site pulls this logbook itself.', { field: 'linkId' });
  if (link.paused === 'alias')
    throw codes.fail('WRONG_STATE', `${link.callsign} is no longer one of your callsigns. Move this logbook to one you hold, or remove it.`);
  if (key !== undefined && (await keyHash(c.env, key)) !== link.key_hash)
    throw codes.fail('VALIDATION_FAILED', 'That isn’t the key this logbook was linked with.', { field: 'key' });
  return link;
}

async function relay(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const body = requireObject(await readJson(c.request, SMALL_BODY));
  await consumeLimit(c.env.DB, LIMITS.qrzRelay, String(p.playerId), c.now);
  const key = normaliseKey(body.key);
  if (!key) throw codes.fail('VALIDATION_FAILED', 'A logbook key is 8 to 64 letters, digits and dashes.', { field: 'key' });
  const link = await deviceLink(c, p.playerId, linkIdOf(c, body.linkId), key);
  const options = body.options;
  if (typeof options !== 'object' || options === null || Array.isArray(options))
    throw codes.fail('VALIDATION_FAILED', 'options must be an object.', { field: 'options' });
  try {
    return jsonResponse(await readQrz(c, key, options as FetchOptions));
  } catch (e) {
    if (e instanceof QrzError && !(e instanceof QrzOptionError)) {
      // FR-017: a failed pull is recorded; a refusal also shows on the link.
      const outcome = outcomeOf(e);
      const writes = [audit(c.env.DB, c.now, p.playerId, 'qrz.pull', link.callsign, { link: link.id, trigger: 'button', outcome })];
      if (outcome === 'refused') writes.push(c.env.DB.prepare("UPDATE qrz_links SET last_outcome = 'refused' WHERE id = ?1").bind(link.id));
      await c.env.DB.batch(writes);
    }
    apiError(e);
  }
}

function count(v: unknown, field: string): number {
  if (v === undefined) return 0;
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) throw codes.fail('VALIDATION_FAILED', `${field} must be a whole number.`, { field });
  return v;
}

function logidsOf(v: unknown, field: string): number[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > MAX_PAIRS) throw codes.fail('VALIDATION_FAILED', `${field} is a list of at most ${MAX_PAIRS} log ids.`, { field });
  return v.map((x) => {
    if (typeof x !== 'number' || !Number.isSafeInteger(x) || x < 1) throw codes.fail('VALIDATION_FAILED', `${field} holds log ids.`, { field });
    return x;
  });
}

/** The end of every device pull: link what was sent, set aside what changed or went, audit once. */
async function records(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const id = linkIdOf(c);
  const body = requireObject(await readJson(c.request, RECORDS_BODY));
  await consumeLimit(c.env.DB, LIMITS.qrzRelay, String(p.playerId), c.now);
  const link = await deviceLink(c, p.playerId, id);
  const db = c.env.DB;

  if (body.pairs !== undefined && (!Array.isArray(body.pairs) || body.pairs.length > MAX_PAIRS))
    throw codes.fail('VALIDATION_FAILED', `pairs is a list of at most ${MAX_PAIRS}.`, { field: 'pairs' });
  const pairs: LogidPair[] = ((body.pairs as unknown[] | undefined) ?? []).map((x) => {
    const o = x as { logid?: unknown; fingerprint?: unknown } | null;
    if (
      !o ||
      typeof o.logid !== 'number' ||
      !Number.isSafeInteger(o.logid) ||
      o.logid < 1 ||
      typeof o.fingerprint !== 'string' ||
      !FINGERPRINT.test(o.fingerprint)
    )
      throw codes.fail('VALIDATION_FAILED', 'Each pair is a log id and a contact fingerprint.', { field: 'pairs' });
    return [o.logid, o.fingerprint];
  });
  const removed = logidsOf(body.removed, 'removed');
  const fetched = count(body.fetched, 'fetched');
  const added = count(body.added, 'added');
  const lastLogid = count(body.lastLogid, 'lastLogid');
  let importId: string | null = null;
  if (typeof body.importId === 'string' && /^[0-9a-f]{32}$/.test(body.importId))
    importId =
      (await db.prepare('SELECT id FROM imports WHERE id = ?1 AND player_id = ?2').bind(body.importId, p.playerId).first<{ id: string }>())?.id ?? null;

  const [replaced, gone] = await Promise.all([replacedFingerprints(db, link.id, pairs), removedFingerprints(db, link.id, removed)]);
  const orphans = [...new Set([...replaced, ...gone])];
  const writes: D1PreparedStatement[] = [];
  // The import protocol keeps only plain characters of a source, so the browser's `qrz:CALL`
  // arrives without its colon: name the import as the stored-key path does, so the contacts it
  // brought count as QRZ's when their records change or go (excludeIfOrphaned).
  if (importId) writes.push(db.prepare('UPDATE imports SET source = ?2 WHERE id = ?1').bind(importId, `qrz:${link.callsign}`));
  if (removed.length) writes.push(deleteLogidsStmt(db, link.id, removed));
  const linkAt = writes.length;
  if (pairs.length) writes.push(linkRecords(db, link, pairs));
  const excludeAt = writes.length;
  if (orphans.length) writes.push(excludeIfOrphaned(db, p.playerId, orphans, importId, c.now));
  const outcome: Outcome = added > 0 || pairs.length > 0 || removed.length > 0 ? 'ok' : 'empty';
  const changed = replaced.length + gone.length;
  // A pull sent in several parts (`more: true` on all but the last) is recorded once, by its last part.
  if (body.more !== true)
    writes.push(
      db
        .prepare(
          'UPDATE qrz_links SET last_pull_at = ?2, last_outcome = ?3, last_added = ?4, last_changed = ?5, failures = 0, last_logid = max(last_logid, ?6) WHERE id = ?1',
        )
        .bind(link.id, c.now, outcome, added, changed, lastLogid),
      audit(db, c.now, p.playerId, 'qrz.pull', link.callsign, { link: link.id, trigger: 'button', fetched, added, changed, removed: removed.length, outcome }),
    );
  const done = await db.batch(writes);
  const excluded = orphans.length ? (done[excludeAt]?.meta.changes ?? 0) : 0;
  if (excluded) await queueQrzRescore(db, p.playerId, c.now).run();
  const linked = pairs.length ? (done[linkAt]?.meta.changes ?? 0) : 0;
  return jsonResponse({ linked, excluded, removed: removed.length });
}

/** The log ids the site holds for a device link, for the browser's deletion check. */
async function logids(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c);
  const link = await deviceLink(c, p.playerId, linkIdOf(c));
  const after = Number(c.url.searchParams.get('after') ?? 0);
  if (!Number.isSafeInteger(after) || after < 0) throw codes.fail('VALIDATION_FAILED', 'after must be a whole number.', { field: 'after' });
  const r = await c.env.DB.prepare('SELECT logid FROM qrz_records WHERE link_id = ?1 AND logid >= ?2 ORDER BY logid LIMIT ?3')
    .bind(link.id, after, LOGIDS_PAGE + 1)
    .all<{ logid: number }>();
  const ids = r.results.slice(0, LOGIDS_PAGE).map((x) => x.logid);
  return jsonResponse({ ids, next: r.results.length > LOGIDS_PAGE ? r.results[LOGIDS_PAGE]!.logid : null });
}

/** At most this many log ids in one `held` request. */
const HELD_MAX = 250;

/** The fingerprints the site holds for given log ids of a device link: the preview counts edits by them (US4-5). */
async function held(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c);
  const link = await deviceLink(c, p.playerId, linkIdOf(c));
  const raw = c.url.searchParams.get('logids') ?? '';
  const ids = raw ? raw.split(',').map(Number) : [];
  if (ids.length > HELD_MAX || ids.some((n) => !Number.isSafeInteger(n) || n < 0))
    throw codes.fail('VALIDATION_FAILED', `logids must be up to ${HELD_MAX} whole numbers.`, { field: 'logids' });
  if (!ids.length) return jsonResponse({ pairs: [] });
  const r = await c.env.DB.prepare(
    'SELECT logid, fingerprint FROM qrz_records WHERE link_id = ?1 AND logid IN (SELECT value FROM json_each(?2)) ORDER BY logid',
  )
    .bind(link.id, JSON.stringify(ids))
    .all<{ logid: number; fingerprint: string }>();
  return jsonResponse({ pairs: r.results.map((x) => [x.logid, x.fingerprint]) });
}

export function registerQrzRoutes(router: Router<WorkerEnv>): void {
  router.get('/me/qrz', overview);
  router.post('/me/qrz/links', add);
  router.post('/me/qrz/links/:id', change);
  router.post('/me/qrz/links/:id/remove', remove);
  router.post('/me/qrz/links/:id/pull', pullNow);
  router.post('/me/qrz/fetch', relay);
  router.post('/me/qrz/links/:id/records', records);
  router.get('/me/qrz/links/:id/logids', logids);
  router.get('/me/qrz/links/:id/held', held);
}
