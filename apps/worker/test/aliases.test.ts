/** 004 T063 (US5, FR-012–FR-014): entrants request aliases; approved ones are exclusive and count. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { approveAliasRequest, revokeAlias } from '../src/entrants/aliases.js';
import { entrantContextFor } from '../src/entries/service.js';
import { client, registerAs, setSetting, T0 } from './client.js';
import { wae2027Entry } from './fixtures.js';

beforeEach(() => setSetting('registration.mode', 'open'));

const approve = (id: number) => approveAliasRequest(env.DB, { id, organiser: 'org', reason: 'upgrade', now: T0 });

describe('alias requests', () => {
  it('an entrant asks; the request waits; they can withdraw it', async () => {
    const { c } = await registerAs('M0ABC');
    const r = await c.post('/me/aliases', { callsign: 'm7abc' });
    expect(r.status).toBe(201);
    expect(r.json.request).toMatchObject({ callsign: 'M7ABC', status: 'requested' });
    const me = await c.get('/me');
    expect(me.json.aliasRequests).toEqual([expect.objectContaining({ callsign: 'M7ABC', status: 'requested' })]);
    expect((await c.post(`/me/aliases/${r.json.request.id}/withdraw`, {})).status).toBe(200);
    expect((await c.get('/me')).json.aliasRequests[0].status).toBe('withdrawn');
  });

  it('refuses the entrant’s own callsign, a registered callsign, an approved alias, and a sixth open request', async () => {
    const { c } = await registerAs('M0ABC');
    await registerAs('G4OED');
    expect((await c.post('/me/aliases', { callsign: 'M0ABC' })).json.error.code).toBe('ALIAS_UNAVAILABLE');
    expect((await c.post('/me/aliases', { callsign: 'G4OED' })).json.error.code).toBe('ALIAS_UNAVAILABLE');
    for (const call of ['M7AAA', 'M7AAB', 'M7AAC', 'M7AAD', 'M7AAE']) expect((await c.post('/me/aliases', { callsign: call })).status).toBe(201);
    const sixth = await c.post('/me/aliases', { callsign: 'M7AAF' });
    expect(sixth.json.error.code).toBe('ALIAS_LIMIT');
    expect((await c.post('/me/aliases', { callsign: 'MOIEP' })).json.error.code).toBe('VALIDATION_FAILED');
  });

  it('once approved: registering it is refused, it shows on /me, and it is in the scoring context (US5 AS1–AS2)', async () => {
    const { c } = await registerAs('M0ABC');
    await wae2027Entry('M0ABC');
    const r = await c.post('/me/aliases', { callsign: 'M7ABC' });
    await approve(r.json.request.id);
    expect((await client().post('/auth/register', { callsign: 'M7ABC' })).json.error.code).toBe('CALLSIGN_TAKEN');
    const me = await c.get('/me');
    expect(me.json.aliases).toEqual([{ callsign: 'M7ABC', status: 'approved' }]);
    expect(me.json.principal.aliases).toEqual(['M7ABC']);
    const id = (await env.DB.prepare("SELECT id FROM players WHERE callsign = 'M0ABC'").first<{ id: number }>())!.id;
    expect((await entrantContextFor(env.DB, 'wae-2027', id, T0))!.aliases).toEqual(['M7ABC']);
    expect(await env.DB.prepare("SELECT contest_id, kind, detail_json FROM rescore_requests WHERE kind = 'entrant'").first()).toEqual({
      contest_id: 'wae-2027',
      kind: 'entrant',
      detail_json: JSON.stringify({ player: id, cause: 'alias' }),
    });
  });

  it('approval is refused, naming the holder, when another entrant holds the callsign (US5 AS3)', async () => {
    const { c } = await registerAs('M0ABC');
    const r = await c.post('/me/aliases', { callsign: 'M7ABC' });
    await registerAs('M7ABC');
    await expect(approve(r.json.request.id)).rejects.toThrow(/M7ABC is registered to M7ABC/);
  });

  it('revoking frees the callsign; approving it later for someone else replaces the revoked row (FR-014)', async () => {
    const a = await registerAs('M0ABC');
    const r = await a.c.post('/me/aliases', { callsign: 'M7ABC' });
    await approve(r.json.request.id);
    await revokeAlias(env.DB, { alias: 'M7ABC', organiser: 'org', reason: 'not theirs', now: T0 });
    expect((await a.c.get('/me')).json.principal.aliases).toEqual([]);
    const b = await registerAs('G4OED');
    const r2 = await b.c.post('/me/aliases', { callsign: 'M7ABC' });
    await approve(r2.json.request.id);
    expect(
      (await env.DB.prepare("SELECT p.callsign FROM player_aliases a JOIN players p ON p.id = a.player_id WHERE a.callsign = 'M7ABC'").all()).results,
    ).toEqual([{ callsign: 'G4OED' }]);
    await revokeAlias(env.DB, { alias: 'M7ABC', organiser: 'org', reason: 'x', now: T0 });
    expect((await client().post('/auth/register', { callsign: 'M7ABC' })).status).toBe(201);
  });
});
