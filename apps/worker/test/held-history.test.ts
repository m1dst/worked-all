/**
 * 040 US3 (FR-007, FR-014; research R9): after a switch the account's history and its data download
 * still include what was recorded under its earlier callsigns. A callsign it once held that another
 * account holds now contributes only rows that name this account.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { addAlias, revokeAlias } from '../src/entrants/aliases.js';
import { suspendAccount, restoreAccount } from '../src/entrants/moderation.js';
import { switchPrimary } from '../src/entrants/primary.js';
import { addOrganiser } from '../src/organisers/role.js';
import { DAY, registerAs, setSetting, T0, type Client } from './client.js';
import { wae2027Entry } from './fixtures.js';
import { resetDb } from './helpers.js';

const db = () => env.DB;
const idOf = async (call: string) => (await db().prepare('SELECT id FROM players WHERE callsign = ?1').bind(call).first<{ id: number }>())!.id;

beforeEach(async () => {
  await resetDb();
  await setSetting('registration.mode', 'open');
});

async function story(): Promise<{ c: Client; o: Client; id: number }> {
  const { c: o } = await registerAs('M0ORG');
  await addOrganiser(db(), { callsign: 'M0ORG', actor: 'organiser:cli', reason: 'test', now: T0 });
  const { c, key } = await registerAs('2E0WHQ');
  await wae2027Entry('2E0WHQ'); // entry.enter, target wae-2027:2E0WHQ
  const id = await idOf('2E0WHQ');
  const guard = { on: false };
  await suspendAccount(db(), { callsign: '2E0WHQ', actor: 'organiser:M0ORG', reason: 'logs under review', now: T0 - 3 * DAY, guard });
  await restoreAccount(db(), { callsign: '2E0WHQ', actor: 'organiser:M0ORG', reason: 'sorted', now: T0 - 2 * DAY, guard });
  // M7WHQ was this account's alias once; revoked, then approved for G4XYZ, who was suspended under it.
  await addAlias(db(), { playerId: id, alias: 'M7WHQ', organiser: 'M0ORG', reason: 'once mine', now: T0 - 2 * DAY });
  await revokeAlias(db(), { alias: 'M7WHQ', organiser: 'M0ORG', reason: 'not any more', now: T0 - 2 * DAY + 60 });
  await registerAs('G4XYZ');
  await addAlias(db(), { playerId: await idOf('G4XYZ'), alias: 'M7WHQ', organiser: 'M0ORG', reason: 'now theirs', now: T0 - DAY });
  await db()
    .prepare("INSERT INTO audit_log (at, actor, action, target, reason) VALUES (?1, 'organiser:M0ORG', 'entrant.suspend', 'M7WHQ', 'about G4XYZ')")
    .bind(T0 - DAY + 60)
    .run();
  await addAlias(db(), { playerId: id, alias: 'M9WHQ', organiser: 'M0ORG', reason: 'second licence', now: T0 - DAY });
  await switchPrimary(db(), { playerId: id, to: 'M9WHQ', actor: `entrant:${id}`, reason: null, now: T0, by: 'entrant' });
  // The suspension signed them out everywhere; sign in again.
  expect((await c.post('/auth/login', { callsign: 'M9WHQ', accessKey: key })).status).toBe(200);
  return { c, o, id };
}

describe('after a switch', () => {
  it("the organiser account page's history keeps the old primary's rows, and not another account's", async () => {
    const { o } = await story();
    const r = await o.get('/organiser/accounts/M9WHQ');
    expect(r.status).toBe(200);
    const history = r.json.history as { action: string; reason: string | null }[];
    expect(history.map((h) => h.action)).toEqual(['entrant.primary', 'entrant.restore', 'entrant.suspend']);
    expect(history.some((h) => h.reason === 'about G4XYZ')).toBe(false);
  });

  it("the data download keeps the old primary's rows, entry targets included, and not another account's", async () => {
    const { c } = await story();
    const r = await c.get('/me/export');
    expect(r.status).toBe(200);
    const actions = (r.json.activity as { action: string }[]).map((a) => a.action);
    for (const a of ['entry.enter', 'entrant.suspend', 'entrant.restore', 'entrant.primary', 'alias.approve', 'alias.revoke']) expect(actions).toContain(a);
    // G4XYZ's approval of M7WHQ and the suspension recorded under it are not in this account's download.
    expect(actions.filter((a) => a === 'entrant.suspend')).toHaveLength(1);
    expect(actions.filter((a) => a === 'alias.approve')).toHaveLength(2); // M7WHQ (then) and M9WHQ, both this account's
  });
});
