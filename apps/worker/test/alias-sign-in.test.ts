/**
 * 040 US3 (FR-010, FR-011; contract kit-auth.md): after a switch nothing about signing in breaks.
 * Any approved callsign signs in with the account's one key; the principal always carries the
 * primary; a revoked, unknown or wrong-key sign-in gets exactly the wrong-key response.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { runCommand } from '../../../scripts/entrants/commands.js';
import { addAlias, revokeAlias } from '../src/entrants/aliases.js';
import { switchPrimary } from '../src/entrants/primary.js';
import { client, DAY, registerAs, setSetting, T0 } from './client.js';
import { resetDb } from './helpers.js';

const db = () => env.DB;

beforeEach(async () => {
  await resetDb();
  await setSetting('registration.mode', 'open');
});

/** 2E0WHQ registered, M9WHQ approved and then made the primary. */
async function switched() {
  const r = await registerAs('2E0WHQ');
  const id = (await db().prepare("SELECT id FROM players WHERE callsign = '2E0WHQ'").first<{ id: number }>())!.id;
  await addAlias(db(), { playerId: id, alias: 'M9WHQ', organiser: 'M0ORG', reason: 'second licence', now: T0 - DAY });
  await switchPrimary(db(), { playerId: id, to: 'M9WHQ', actor: `entrant:${id}`, reason: null, now: T0, by: 'entrant' });
  return { ...r, id };
}

/** The parts of a refusal a caller could tell apart. */
const shape = (r: { status: number; json: { error?: { code: string; message: string; details?: unknown } } }) => ({
  status: r.status,
  code: r.json.error?.code,
  message: r.json.error?.message,
  details: r.json.error?.details,
});

describe('signing in after a switch', () => {
  it('the existing session still works and shows the new primary', async () => {
    const { c } = await switched();
    const me = await c.get('/auth/me');
    expect(me.json).toMatchObject({ authenticated: true, principal: { callsign: 'M9WHQ', aliases: ['2E0WHQ'] } });
  });

  it('the old primary and the new one both sign in with the same key, as the primary', async () => {
    const { key } = await switched();
    for (const callsign of ['2E0WHQ', 'm9whq']) {
      const r = await client().post('/auth/login', { callsign, accessKey: key });
      expect(r.status).toBe(200);
      expect(r.json.principal).toMatchObject({ callsign: 'M9WHQ', aliases: ['2E0WHQ'] });
    }
  });

  it('a revoked alias, an unknown callsign and a wrong key get the identical response', async () => {
    const { key, id } = await switched();
    await addAlias(db(), { playerId: id, alias: 'M7WHQ', organiser: 'M0ORG', reason: 'x', now: T0 });
    await revokeAlias(db(), { alias: 'M7WHQ', organiser: 'M0ORG', reason: 'x', now: T0 });
    const wrongKey = `${key.slice(0, -2)}${key.at(-2) === 'A' ? 'B' : 'A'}${key.slice(-1)}`;
    expect(wrongKey).not.toBe(key);
    const revoked = shape(await client({ ip: '10.0.0.1' }).post('/auth/login', { callsign: 'M7WHQ', accessKey: key }));
    const unknown = shape(await client({ ip: '10.0.0.2' }).post('/auth/login', { callsign: 'G4NONE', accessKey: key }));
    const wrong = shape(await client({ ip: '10.0.0.3' }).post('/auth/login', { callsign: 'M9WHQ', accessKey: wrongKey }));
    expect(wrong.status).toBe(401);
    expect(revoked).toEqual(wrong);
    expect(unknown).toEqual(wrong);
  });

  it('organiser-approved recovery accepts an approved alias', async () => {
    const { key } = await switched();
    const issued = await runCommand({ db: db(), now: T0, actor: 'organiser' }, ['recovery', 'issue', 'M9WHQ', '--reason', 'lost key']);
    expect(issued.code).toBe(0);
    const code = (issued.json as { code: string }).code;
    const r = await client().post('/auth/recover', { callsign: '2E0WHQ', recoveryCode: code });
    expect(r.status).toBe(200);
    expect(r.json.principal).toMatchObject({ callsign: 'M9WHQ' });
    expect((await client().post('/auth/login', { callsign: '2E0WHQ', accessKey: key })).status).toBe(401);
    expect((await client().post('/auth/login', { callsign: '2E0WHQ', accessKey: r.json.accessKey })).status).toBe(200);
  });
});
