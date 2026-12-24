/**
 * 040 US3 (FR-013; research R7): links under a callsign the account no longer uses as its primary
 * keep working. An entrant page under an approved alias answers a redirect to the primary; the
 * picture is served under either; wrapped's ETag changes with the callsign it shows.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { AVATAR_FIXTURES } from '../../../tests/fixtures/avatars/fixtures.js';
import { addAlias, revokeAlias } from '../src/entrants/aliases.js';
import { switchPrimary } from '../src/entrants/primary.js';
import { addOrganiser } from '../src/organisers/role.js';
import { clearPublicMemo } from '../src/public/cache.js';
import { memberView } from '../src/wrapped/view.js';
import { client, DAY, registerAs, setSetting } from './client.js';
import { resetDb } from './helpers.js';
import { NOW, setupWae } from './scoring-helpers.js';

const db = () => env.DB;
const idOf = async (call: string) => (await db().prepare('SELECT id FROM players WHERE callsign = ?1').bind(call).first<{ id: number }>())!.id;

beforeEach(async () => {
  await resetDb();
  clearPublicMemo();
  await setSetting('registration.mode', 'open');
});

/** 2E0WHQ on the WAE 2027 board, M9WHQ approved, then made the primary; M7WHQ approved and revoked. */
async function switched() {
  await setupWae(['2E0WHQ']);
  const r = await registerAs('2E0WHQ', { now: NOW });
  const id = await idOf('2E0WHQ');
  // An entry and a score straight into the tables (as public/avatars-views.test.ts): on the public
  // board, so the entrant page is public (004 FR-035).
  await db().batch([
    db()
      .prepare(
        "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at, grp) VALUES ('wae-2027', ?1, 'active', 0, 'entrant', 0, NULL)",
      )
      .bind(id),
    db()
      .prepare(
        `INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at)
         VALUES ('wae-2027', 'overall', ?1, 10, 10, 10, 1000, NULL, '{}', '[]', '{}', 'x', 'h', 0)`,
      )
      .bind(id),
  ]);
  await addAlias(db(), { playerId: id, alias: 'M9WHQ', organiser: 'M0ORG', reason: 'x', now: NOW - DAY });
  await addAlias(db(), { playerId: id, alias: 'M7WHQ', organiser: 'M0ORG', reason: 'x', now: NOW - DAY });
  await revokeAlias(db(), { alias: 'M7WHQ', organiser: 'M0ORG', reason: 'x', now: NOW - DAY });
  await switchPrimary(db(), { playerId: id, to: 'M9WHQ', actor: `entrant:${id}`, reason: null, now: NOW, by: 'entrant' });
  return { ...r, id };
}

const visitor = () => client({ now: NOW });

describe('GET /contests/:id/entrants/:callsign after a switch', () => {
  it('under the old primary: a redirect to the new one, never cached', async () => {
    await switched();
    const r = await visitor().get('/contests/wae-2027/entrants/2e0whq');
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ redirect: 'M9WHQ' });
    expect(r.headers.get('Cache-Control')).toBe('no-store');
  });

  it('under the new primary: the page; under a revoked or unknown callsign: 404', async () => {
    await switched();
    const page = await visitor().get('/contests/wae-2027/entrants/M9WHQ');
    expect(page.status).toBe(200);
    expect(page.json.callsign).toBe('M9WHQ');
    expect((await visitor().get('/contests/wae-2027/entrants/M7WHQ')).status).toBe(404);
    expect((await visitor().get('/contests/wae-2027/entrants/G4NONE')).status).toBe(404);
  });
});

describe('GET /avatars/:callsign after a switch', () => {
  it('serves the picture under the old primary and the new one', async () => {
    const { c } = await switched();
    const uri = (name: string, type: string) => `data:${type};base64,${AVATAR_FIXTURES[name]!}`;
    const id = (await c.post('/me/avatar', { large: uri('large.webp', 'image/webp'), small: uri('small.webp', 'image/webp') })).json.waiting.id;
    const { c: o } = await registerAs('G0ORG', { now: NOW });
    await addOrganiser(db(), { callsign: 'G0ORG', actor: 'organiser:cli', reason: 'test', now: NOW });
    expect((await o.post(`/organiser/avatars/${id}/approve`, {})).status).toBe(200);
    const now = await visitor().raw('GET', '/avatars/M9WHQ');
    const old = await visitor().raw('GET', '/avatars/2E0WHQ');
    expect(now.status).toBe(200);
    expect(old.status).toBe(200);
    expect(old.bytes).toEqual(now.bytes);
    expect((await visitor().raw('GET', '/avatars/M7WHQ')).status).toBe(404);
  });
});

describe("wrapped's ETag", () => {
  it('changes when the callsign it shows changes', async () => {
    const { id } = await switched();
    await db()
      .prepare(
        "INSERT INTO wrapped_years (year, period_from, period_to, country_version, published_at, showing, members, og_version) VALUES (2026, 1, 2, 'cty', 1000, 1, 0, 3)",
      )
      .run();
    await db().prepare('INSERT INTO wrapped_members (year, player_id, figures_json) VALUES (2026, ?1, \'{"v":1}\')').bind(id).run();
    const after = await memberView(db(), 2026, 'M9WHQ');
    await db().prepare("UPDATE players SET callsign = '2E0WHQ' WHERE id = ?1").bind(id).run();
    await db().prepare("UPDATE player_aliases SET callsign = 'M9WHQ' WHERE callsign = '2E0WHQ'").run();
    const before = await memberView(db(), 2026, '2E0WHQ');
    expect(after.view.status).toBe(before.view.status);
    expect(after.etag).not.toBe(before.etag);
  });
});
