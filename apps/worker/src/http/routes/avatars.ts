/**
 * 027 (contracts/http.md): avatar photos. The entrant's own (`/me/avatar*`: save, see while waiting,
 * withdraw, remove, dismiss a notice), the public picture (`/avatars/:callsign`, approved photos of
 * active entrants only), and the organisers' review (`/organiser/avatars*`). Writes are same-origin,
 * signed in and bounded; saving is rate-limited per entrant; organiser writes go through
 * `organiserWrite`.
 */
import { consumeLimit } from '@sdarc/radio-kit/auth';
import { assertSameOrigin, jsonResponse, readJson, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { isoUtc } from '@sdarc/radio-kit/ham';
import { checkAvatarBody } from '../../avatars/check.js';
import { MAX_BODY } from '../../avatars/limits.js';
import { pictureResponse, type PictureCache, type StoredPicture } from '../../avatars/serve.js';
import {
  approveAvatar,
  avatarState,
  dismissNoticeStmt,
  rejectAvatar,
  removeAvatar,
  saveAvatar,
  withdrawAvatar,
  type AvatarState,
} from '../../avatars/store.js';
import type { WorkerEnv } from '../../env.js';
import { auth, LIMITS } from '../../identity.js';
import { organiserWrite, reasonOf, REASON_MAX, requireOrganiser } from '../../organisers/guard.js';
import { codes } from '../errors.js';

const noStore = { headers: { 'Cache-Control': 'no-store' } };
const sizeOf = (c: RequestContext<WorkerEnv>): 'large' | 'small' => (c.url.searchParams.get('size') === 'large' ? 'large' : 'small');

async function picture(c: RequestContext<WorkerEnv>, where: string, binds: unknown[], cache: (id: number) => PictureCache, missing: string): Promise<Response> {
  const row = await c.env.DB.prepare(`SELECT a.id, a.type, a.large, a.small FROM avatars a JOIN players p ON p.id = a.player_id WHERE ${where}`)
    .bind(...binds)
    .first<{ id: number; type: string; large: ArrayBuffer; small: ArrayBuffer }>();
  const stored: StoredPicture | null = row ? { type: row.type, large: new Uint8Array(row.large), small: new Uint8Array(row.small) } : null;
  const res = stored && pictureResponse(stored, sizeOf(c), { cache: cache(row!.id), head: c.request.method === 'HEAD' });
  if (!res) throw codes.fail('NOT_FOUND', missing);
  return res;
}

export function stateJson(s: AvatarState) {
  return {
    approved: s.approved,
    waiting: s.waiting ? { id: s.waiting.id, submittedAt: isoUtc(s.waiting.submittedAt) } : null,
    notice: s.notice ? { kind: s.notice.kind, reason: s.notice.reason, at: isoUtc(s.notice.at) } : null,
  };
}

// ── the entrant's own photo ────────────────────────────────────────────────────────────────────

async function own(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c, { allowSuspended: true });
  return jsonResponse(stateJson(await avatarState(c.env.DB, p.playerId)), noStore);
}

async function save(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const body = await readJson(c.request, MAX_BODY);
  const checked = await checkAvatarBody(body);
  await consumeLimit(c.env.DB, LIMITS.avatar, String(p.playerId), c.now);
  const w = await saveAvatar(c.env.DB, { playerId: p.playerId, checked, now: c.now });
  return jsonResponse({ waiting: { id: w.id, submittedAt: isoUtc(w.submittedAt) } }, { status: 201 });
}

async function ownWaiting(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c, { allowSuspended: true });
  return picture(c, "a.player_id = ?1 AND a.state = 'waiting'", [p.playerId], () => 'private', 'You have no photo waiting.');
}

async function withdraw(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  await withdrawAvatar(c.env.DB, { playerId: p.playerId, now: c.now });
  return jsonResponse({ ok: true });
}

async function removeOwn(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  await removeAvatar(c.env.DB, { playerId: p.playerId, now: c.now, actor: `entrant:${p.playerId}` });
  return jsonResponse({ ok: true });
}

async function dismiss(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c, { allowSuspended: true });
  await dismissNoticeStmt(c.env.DB, p.playerId).run();
  return jsonResponse({ ok: true });
}

// ── the public picture ─────────────────────────────────────────────────────────────────────────

async function publicPicture(c: RequestContext<WorkerEnv>): Promise<Response> {
  const callsign = (c.params.callsign ?? '').toUpperCase();
  if (!/^[A-Z0-9/]{1,20}$/.test(callsign)) throw codes.fail('NOT_FOUND', 'No such photo.');
  const v = c.url.searchParams.get('v');
  return picture(
    c,
    // 040 (research R7): the primary or an approved alias, so a link under an old primary still shows the photo.
    `p.id = (SELECT id FROM players WHERE callsign = ?1 UNION ALL SELECT player_id FROM player_aliases WHERE callsign = ?1 AND status = 'approved' LIMIT 1)
     AND p.status = 'active' AND a.state = 'approved'`,
    [callsign],
    (id) => (v === String(id) ? 'versioned' : 'short'),
    'No such photo.',
  );
}

// ── organisers ─────────────────────────────────────────────────────────────────────────────────

const idParam = (c: RequestContext<WorkerEnv>): number => {
  const n = Number(c.params.id);
  if (!Number.isInteger(n) || n <= 0) throw codes.fail('NOT_FOUND', 'Not found.');
  return n;
};

async function waitingList(c: RequestContext<WorkerEnv>): Promise<Response> {
  await requireOrganiser(c);
  const r = await c.env.DB.prepare(
    "SELECT a.id, p.callsign, a.submitted_at FROM avatars a JOIN players p ON p.id = a.player_id WHERE a.state = 'waiting' ORDER BY a.submitted_at, a.id LIMIT 200",
  ).all<{ id: number; callsign: string; submitted_at: number }>();
  return jsonResponse({ waiting: r.results.map((x) => ({ id: x.id, callsign: x.callsign, submittedAt: isoUtc(x.submitted_at) })) }, noStore);
}

async function reviewImage(c: RequestContext<WorkerEnv>): Promise<Response> {
  await requireOrganiser(c);
  return picture(c, "a.id = ?1 AND a.state = 'waiting'", [idParam(c)], () => 'private', 'That photo is no longer waiting.');
}

function optionalReason(body: Record<string, unknown>): string | null {
  const r = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (r.length > REASON_MAX) throw codes.fail('VALIDATION_FAILED', `Keep the reason to ${REASON_MAX} characters.`, { field: 'reason' });
  return r || null;
}

async function approve(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  return jsonResponse(await approveAvatar(c.env.DB, { id: idParam(c), actor: o.actor.prefixed, reason: optionalReason(body), now: c.now }));
}

async function reject(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  return jsonResponse(await rejectAvatar(c.env.DB, { id: idParam(c), actor: o.actor.prefixed, reason: reasonOf(body), now: c.now }));
}

async function removeByOrganiser(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const callsign = (typeof body.callsign === 'string' ? body.callsign : '').trim().toUpperCase();
  if (!callsign) throw codes.fail('VALIDATION_FAILED', 'Which callsign?', { field: 'callsign' });
  const reason = reasonOf(body);
  const p = await c.env.DB.prepare('SELECT id FROM players WHERE callsign = ?1').bind(callsign).first<{ id: number }>();
  if (!p) throw codes.fail('NOT_FOUND', 'That entrant has no approved photo.');
  await removeAvatar(c.env.DB, { playerId: p.id, now: c.now, actor: o.actor.prefixed, organiserReason: reason });
  return jsonResponse({ callsign });
}

export function registerAvatarRoutes(router: Router<WorkerEnv>): void {
  router.get('/me/avatar', own);
  router.post('/me/avatar', save);
  router.get('/me/avatar/waiting', ownWaiting);
  router.post('/me/avatar/withdraw', withdraw);
  router.post('/me/avatar/remove', removeOwn);
  router.post('/me/avatar/notice/dismiss', dismiss);
  router.get('/avatars/:callsign', publicPicture);
  router.get('/organiser/avatars', waitingList);
  router.get('/organiser/avatars/:id/image', reviewImage);
  router.post('/organiser/avatars/:id/approve', approve);
  router.post('/organiser/avatars/:id/reject', reject);
  router.post('/organiser/avatars/remove', removeByOrganiser);
}
