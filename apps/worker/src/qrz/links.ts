/**
 * 032: a member's QRZ logbook links (data-model.md qrz_links; FR-001, FR-003, FR-008a). One link per
 * callsign the member holds. A key kept on the site is sealed to its row; a key kept on the device
 * leaves only its salted hash here. Neither the key nor its tail reaches the audit trail.
 */
import type { WorkerEnv } from '../env.js';
import { codes } from '../http/errors.js';
import { keyHash, keyTail, normaliseKey, sealKey, siteKeysOn } from './keys.js';

export type Storage = 'device' | 'site';

export interface HeldCallsign {
  callsign: string;
  kind: 'registered' | 'alias';
}

/** What the member's page sees of a link: never the sealed key or the hash. */
export interface PublicLink {
  id: number;
  callsign: string;
  storage: Storage;
  keyTail: string | null;
  maxLogid: number;
  firstFrom: string;
  lastPullAt: number | null;
  lastOutcome: string | null;
  lastAdded: number;
  lastChanged: number;
  paused: 'refused' | 'alias' | null;
  nextDueAt: number | null;
  pulling: boolean;
}

const HOUR = 3600;
const DAY = 24 * HOUR;

const audit = (db: D1Database, at: number, playerId: number, action: string, target: string, detail: object) =>
  db
    .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, NULL, ?5)')
    .bind(at, `entrant:${playerId}`, action, target, JSON.stringify(detail));

/** The registered callsign, then approved aliases. */
export async function callsignsHeld(db: D1Database, playerId: number): Promise<HeldCallsign[]> {
  const r = await db
    .prepare(
      "SELECT callsign, 'registered' AS kind, 0 AS o FROM players WHERE id = ?1 UNION ALL SELECT callsign, 'alias', 1 FROM player_aliases WHERE player_id = ?1 AND status = 'approved' ORDER BY o, callsign",
    )
    .bind(playerId)
    .all<HeldCallsign & { o: number }>();
  return r.results.map(({ callsign, kind }) => ({ callsign, kind }));
}

/** FR-008a: the earliest start of the schemes open for uploads at `now`, as a date; today if none is. */
export async function firstFrom(db: D1Database, now: number): Promise<string> {
  const r = await db
    .prepare("SELECT min(starts_at) AS s FROM contests WHERE status IN ('published', 'open', 'closed') AND ?1 < uploads_close_at")
    .bind(now)
    .first<{ s: number | null }>();
  return new Date((r?.s ?? now) * 1000).toISOString().slice(0, 10);
}

export interface AddLinkInput {
  playerId: number;
  callsign: string;
  key: unknown;
  storage: Storage;
  now: number;
  /** [0, 1); spreads site links' first pull over a day and first check over a week (R6). */
  random?: () => number;
  /** Proves the key with QRZ (contracts/http.md step 4), after every check here and before storing. */
  prove?: (key: string) => Promise<void>;
}

interface LinkRow {
  id: number;
  callsign: string;
  storage: Storage;
  key_tail: string | null;
  first_from: string;
  last_pull_at: number | null;
  last_outcome: string | null;
  last_added: number;
  last_changed: number;
  paused: 'refused' | 'alias' | null;
  next_due_at: number | null;
  pull_state: string | null;
  max_logid: number | null;
}

const LINK_COLUMNS = `l.id, l.callsign, l.storage, l.key_tail, l.first_from, l.last_pull_at, l.last_outcome, l.last_added,
  l.last_changed, l.paused, l.next_due_at, l.pull_state, (SELECT max(r.logid) FROM qrz_records r WHERE r.link_id = l.id) AS max_logid`;

const toPublic = (r: LinkRow): PublicLink => ({
  id: r.id,
  callsign: r.callsign,
  storage: r.storage,
  keyTail: r.key_tail,
  maxLogid: r.max_logid ?? 0,
  firstFrom: r.first_from,
  lastPullAt: r.last_pull_at,
  lastOutcome: r.last_outcome,
  lastAdded: r.last_added,
  lastChanged: r.last_changed,
  paused: r.paused,
  nextDueAt: r.next_due_at,
  pulling: r.pull_state !== null,
});

export async function listLinks(db: D1Database, playerId: number): Promise<PublicLink[]> {
  const r = await db.prepare(`SELECT ${LINK_COLUMNS} FROM qrz_links l WHERE l.player_id = ?1 ORDER BY l.id`).bind(playerId).all<LinkRow>();
  return r.results.map(toPublic);
}

async function getLink(db: D1Database, playerId: number, id: number): Promise<PublicLink | null> {
  const r = await db.prepare(`SELECT ${LINK_COLUMNS} FROM qrz_links l WHERE l.id = ?1 AND l.player_id = ?2`).bind(id, playerId).first<LinkRow>();
  return r ? toPublic(r) : null;
}

const keyLinked = () => codes.fail('QRZ_KEY_LINKED', 'That logbook key is already linked on this site.');
const unique = (e: unknown, column: string) => e instanceof Error && e.message.includes('UNIQUE') && e.message.includes(column);

/** Checks and stores a new link; `prove` (QRZ) runs once the cheap checks have passed. */
export async function addLink(
  db: D1Database,
  env: Pick<WorkerEnv, 'QRZ_KEY_SECRET' | 'IP_HASH_SALT' | 'INSTALLATION_ID'>,
  input: AddLinkInput,
): Promise<PublicLink> {
  const key = normaliseKey(input.key);
  if (!key) throw codes.fail('VALIDATION_FAILED', 'A logbook key is 8 to 64 letters, digits and dashes.', { field: 'key' });
  if (input.storage !== 'device' && input.storage !== 'site') throw codes.fail('VALIDATION_FAILED', 'Choose where the key is kept.', { field: 'storage' });
  if (input.storage === 'site' && !siteKeysOn(env)) throw codes.fail('QRZ_SITE_KEYS_OFF', 'Keys can’t be kept on the site at the moment.');
  const callsign = typeof input.callsign === 'string' ? input.callsign.trim().toUpperCase() : '';
  const held = await callsignsHeld(db, input.playerId);
  if (!held.some((h) => h.callsign === callsign))
    throw codes.fail('VALIDATION_FAILED', 'Link a logbook for your own callsign or one of your approved aliases.', { field: 'callsign' });

  const [hash, from, taken] = await Promise.all([
    keyHash(env, key),
    firstFrom(db, input.now),
    db.prepare('SELECT 1 AS x FROM qrz_links WHERE player_id = ?1 AND callsign = ?2').bind(input.playerId, callsign).first(),
  ]);
  if (taken) throw codes.fail('QRZ_LINK_LIMIT', `${callsign} already has a logbook linked.`);
  if (await db.prepare('SELECT 1 AS x FROM qrz_links WHERE key_hash = ?1').bind(hash).first()) throw keyLinked();
  await input.prove?.(key);

  // A site key is sealed to its row's id, so the row starts as a device link and gains its sealed
  // key straight after; both CHECKs hold at every step.
  let id: number;
  try {
    const r = await db
      .prepare("INSERT INTO qrz_links (player_id, callsign, storage, key_hash, first_from, created_at) VALUES (?1, ?2, 'device', ?3, ?4, ?5) RETURNING id")
      .bind(input.playerId, callsign, hash, from, input.now)
      .first<{ id: number }>();
    if (!r) throw new Error('qrz_links insert returned no row');
    id = r.id;
  } catch (e) {
    if (unique(e, 'key_hash')) throw keyLinked();
    if (unique(e, 'callsign')) throw codes.fail('QRZ_LINK_LIMIT', `${callsign} already has a logbook linked.`);
    throw e;
  }

  const writes: D1PreparedStatement[] = [];
  if (input.storage === 'site') {
    const random = input.random ?? Math.random;
    let sealed: string;
    try {
      sealed = await sealKey(env, id, key);
    } catch (e) {
      await db.prepare('DELETE FROM qrz_links WHERE id = ?1').bind(id).run();
      throw e;
    }
    writes.push(
      db
        .prepare("UPDATE qrz_links SET storage = 'site', sealed_key = ?2, key_tail = ?3, next_due_at = ?4, check_due_at = ?5 WHERE id = ?1")
        .bind(id, sealed, keyTail(key), input.now + Math.floor(random() * DAY), input.now + Math.floor(random() * 7 * DAY)),
    );
  }
  writes.push(audit(db, input.now, input.playerId, 'qrz.link.add', callsign, { link: id, storage: input.storage }));
  await db.batch(writes);
  const link = await getLink(db, input.playerId, id);
  if (!link) throw new Error('qrz link vanished after insert');
  return link;
}

/** Deletes the member's link and, by cascade, the records it brought. False if it isn't theirs. */
export async function removeLink(db: D1Database, playerId: number, linkId: number, now: number): Promise<boolean> {
  const r = await db
    .prepare('SELECT callsign, storage FROM qrz_links WHERE id = ?1 AND player_id = ?2')
    .bind(linkId, playerId)
    .first<{ callsign: string; storage: Storage }>();
  if (!r) return false;
  await db.batch([
    db.prepare('DELETE FROM qrz_records WHERE link_id = ?1').bind(linkId),
    db.prepare('DELETE FROM qrz_links WHERE id = ?1 AND player_id = ?2').bind(linkId, playerId),
    audit(db, now, playerId, 'qrz.link.remove', r.callsign, { link: linkId, storage: r.storage }),
  ]);
  return true;
}

/** What the relay and the records call need of a member's own link; null if it isn't theirs. */
export async function ownLink(
  db: D1Database,
  playerId: number,
  linkId: number,
): Promise<{ id: number; player_id: number; callsign: string; storage: Storage; key_hash: string; paused: string | null } | null> {
  return db.prepare('SELECT id, player_id, callsign, storage, key_hash, paused FROM qrz_links WHERE id = ?1 AND player_id = ?2').bind(linkId, playerId).first();
}

export interface UpdateLinkInput {
  playerId: number;
  linkId: number;
  storage?: unknown;
  key?: unknown;
  callsign?: unknown;
  now: number;
  random?: () => number;
  prove?: (key: string) => Promise<void>;
}

/**
 * PATCH (contracts/http.md): move to another callsign held (clears an alias pause), give the key
 * again or a new one (clears a refusal), or switch where the key is kept. A switch to the site
 * needs the key, since a device link's key was never held here. Each change is audited.
 */
export async function updateLink(
  db: D1Database,
  env: Pick<WorkerEnv, 'QRZ_KEY_SECRET' | 'IP_HASH_SALT' | 'INSTALLATION_ID'>,
  input: UpdateLinkInput,
): Promise<PublicLink | null> {
  const link = await db
    .prepare('SELECT id, callsign, storage, key_hash, paused FROM qrz_links WHERE id = ?1 AND player_id = ?2')
    .bind(input.linkId, input.playerId)
    .first<{ id: number; callsign: string; storage: Storage; key_hash: string; paused: string | null }>();
  if (!link) return null;
  if (input.storage !== undefined && input.storage !== 'device' && input.storage !== 'site')
    throw codes.fail('VALIDATION_FAILED', 'Choose where the key is kept.', { field: 'storage' });
  const storage = (input.storage as Storage | undefined) ?? link.storage;
  const key = input.key === undefined ? null : normaliseKey(input.key);
  if (input.key !== undefined && !key) throw codes.fail('VALIDATION_FAILED', 'A logbook key is 8 to 64 letters, digits and dashes.', { field: 'key' });
  if (storage === 'site' && link.storage === 'device' && !key)
    throw codes.fail('VALIDATION_FAILED', 'Give the key again to keep it on the site.', { field: 'key' });
  if (storage === 'site' && !siteKeysOn(env)) throw codes.fail('QRZ_SITE_KEYS_OFF', 'Keys can’t be kept on the site at the moment.');

  const sets: string[] = [];
  const binds: unknown[] = [];
  // Numbered placeholders after ?1 (the link id), in the order the values are given.
  const set = (sql: string, ...v: unknown[]) => {
    let k = 0;
    sets.push(sql.replace(/\?/g, () => `?${binds.length + 2 + k++}`));
    binds.push(...v);
  };
  const writes: D1PreparedStatement[] = [];

  let callsign = link.callsign;
  if (input.callsign !== undefined) {
    callsign = typeof input.callsign === 'string' ? input.callsign.trim().toUpperCase() : '';
    if (callsign !== link.callsign) {
      if (!(await callsignsHeld(db, input.playerId)).some((h) => h.callsign === callsign))
        throw codes.fail('VALIDATION_FAILED', 'Link a logbook for your own callsign or one of your approved aliases.', { field: 'callsign' });
      if (await db.prepare('SELECT 1 AS x FROM qrz_links WHERE player_id = ?1 AND callsign = ?2').bind(input.playerId, callsign).first())
        throw codes.fail('QRZ_LINK_LIMIT', `${callsign} already has a logbook linked.`);
      set('callsign = ?', callsign);
      writes.push(audit(db, input.now, input.playerId, 'qrz.link.move', callsign, { link: link.id, from: link.callsign }));
    }
  }
  const clearPause = (link.paused === 'alias' && callsign !== link.callsign) || (link.paused === 'refused' && key !== null);

  if (key) {
    const hash = await keyHash(env, key);
    if (hash !== link.key_hash) {
      if (await db.prepare('SELECT 1 AS x FROM qrz_links WHERE key_hash = ?1 AND id <> ?2').bind(hash, link.id).first()) throw keyLinked();
      set('key_hash = ?', hash);
    }
    await input.prove?.(key);
  }
  if (storage === 'site' && key) {
    const random = input.random ?? Math.random;
    set("storage = 'site', sealed_key = ?, key_tail = ?", await sealKey(env, link.id, key), keyTail(key));
    if (link.storage === 'device') set('next_due_at = ?, check_due_at = ?', input.now + Math.floor(random() * DAY), input.now + Math.floor(random() * 7 * DAY));
  } else if (storage === 'device' && link.storage === 'site') {
    set("storage = 'device', sealed_key = NULL, key_tail = NULL, next_due_at = NULL, check_due_at = NULL, pull_state = NULL");
  }
  if (storage !== link.storage) writes.push(audit(db, input.now, input.playerId, 'qrz.link.storage', callsign, { link: link.id, storage }));
  if (clearPause) set('paused = NULL, paused_at = NULL, failures = 0');

  if (sets.length) {
    const sql = `UPDATE qrz_links SET ${sets.join(', ')} WHERE id = ?1`;
    try {
      await db.batch([db.prepare(sql).bind(link.id, ...binds), ...writes]);
    } catch (e) {
      if (unique(e, 'key_hash')) throw keyLinked();
      if (unique(e, 'callsign')) throw codes.fail('QRZ_LINK_LIMIT', `${callsign} already has a logbook linked.`);
      throw e;
    }
  }
  return getLink(db, input.playerId, link.id);
}
