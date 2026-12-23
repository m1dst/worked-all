/**
 * 038 T002 (research R3): a precondition statement at the head of a D1 batch aborts the whole batch,
 * so an account action can't land on an account that became an organiser, or changed status, after
 * it was read. Measured on the Workers pool: the batch rejects and no statement in it is applied.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { accountNoticeText, findAccount, preconditionRefusal, preconditionStmt, runGuarded } from '../../src/entrants/moderation.js';
import { addOrganiser } from '../../src/organisers/role.js';
import { registerAs, setSetting, T0 } from '../client.js';
import { resetDb } from '../helpers.js';

const db = () => env.DB;

const PRE = `SELECT CASE
  WHEN ?2 = 1 AND EXISTS (SELECT 1 FROM organisers WHERE player_id = ?1) THEN json('refused')
  WHEN (SELECT status FROM players WHERE id = ?1) NOT IN (SELECT value FROM json_each(?3)) THEN json('refused')
END`;

async function idOf(callsign: string): Promise<number> {
  return (await db().prepare('SELECT id FROM players WHERE callsign = ?1').bind(callsign).first<{ id: number }>())!.id;
}

function batch(id: number, refuseOrganiser: 0 | 1, statuses: string[]) {
  return db().batch([
    db().prepare(PRE).bind(id, refuseOrganiser, JSON.stringify(statuses)),
    db().prepare("UPDATE players SET status = 'suspended', updated_at = ?2 WHERE id = ?1").bind(id, T0),
    db().prepare("INSERT INTO audit_log (at, actor, action, target, reason) VALUES (?1, 'test', 'guard.check', 'x', 'r')").bind(T0),
  ]);
}

const status = async (id: number) => (await db().prepare('SELECT status FROM players WHERE id = ?1').bind(id).first<{ status: string }>())!.status;
const audits = async () => (await db().prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'guard.check'").first<{ n: number }>())!.n;

describe('038 R3: the precondition statement', () => {
  beforeEach(async () => {
    await resetDb();
    await setSetting('registration.mode', 'open');
    await registerAs('G4ABC');
  });

  it('aborts the batch when the target is an organiser, writing nothing', async () => {
    await addOrganiser(db(), { callsign: 'G4ABC', actor: 'organiser:cli', reason: 't', now: T0 });
    const id = await idOf('G4ABC');
    const err = await batch(id, 1, ['active']).then(
      () => null,
      (e: unknown) => e as Error,
    );
    expect(err).not.toBeNull();
    // The message the service matches (moderation.ts PRECONDITION_FAILED).
    expect(err!.message).toMatch(/malformed JSON/);
    expect(await status(id)).toBe('active');
    expect(await audits()).toBe(0);
  });

  it('aborts the batch when the status is not the expected one', async () => {
    const id = await idOf('G4ABC');
    await db().prepare("UPDATE players SET status = 'suspended' WHERE id = ?1").bind(id).run();
    await expect(batch(id, 1, ['active'])).rejects.toThrow(/malformed JSON/);
    expect(await audits()).toBe(0);
  });

  it('lets an organiser through when the organiser condition is off (the command line)', async () => {
    await addOrganiser(db(), { callsign: 'G4ABC', actor: 'organiser:cli', reason: 't', now: T0 });
    const id = await idOf('G4ABC');
    await batch(id, 0, ['active']);
    expect(await status(id)).toBe('suspended');
    expect(await audits()).toBe(1);
  });

  it('applies every statement for an active non-organiser', async () => {
    const id = await idOf('G4ABC');
    await batch(id, 1, ['active', 'suspended']);
    expect(await status(id)).toBe('suspended');
    expect(await audits()).toBe(1);
  });
});

describe('038 T007: runGuarded and the account notice', () => {
  beforeEach(async () => {
    await resetDb();
    await setSetting('registration.mode', 'open');
    await registerAs('G4ABC');
  });

  const write = (_id?: number) => [db().prepare("INSERT INTO audit_log (at, actor, action, target, reason) VALUES (?1, 'test', 'guard.check', 'x', 'r')").bind(T0)];
  const reason = (e: unknown) => (e as { details?: { reason?: string } }).details?.reason;

  it('refuses an organiser in the site, and lets the command line through', async () => {
    await addOrganiser(db(), { callsign: 'G4ABC', actor: 'organiser:cli', reason: 't', now: T0 });
    const p = await findAccount(db(), 'g4abc');
    await expect(runGuarded(db(), p, write(p.id), { refuseOrganiser: true, statuses: ['active'] })).rejects.toSatisfy((e) => reason(e) === 'target_organiser');
    expect(await audits()).toBe(0);
    await runGuarded(db(), p, write(p.id), { refuseOrganiser: false, statuses: ['active'] });
    expect(await audits()).toBe(1);
  });

  it('refuses by the status now: already_deleted, not_active, not_suspended', async () => {
    const p = await findAccount(db(), 'G4ABC');
    await expect(runGuarded(db(), p, write(p.id), { refuseOrganiser: true, statuses: ['suspended'] })).rejects.toSatisfy((e) => reason(e) === 'not_suspended');
    await db().prepare("UPDATE players SET status = 'suspended' WHERE id = ?1").bind(p.id).run();
    await expect(runGuarded(db(), p, write(p.id), { refuseOrganiser: true, statuses: ['active'] })).rejects.toSatisfy((e) => reason(e) === 'not_active');
    await db().prepare("UPDATE players SET status = 'deleted' WHERE id = ?1").bind(p.id).run();
    await expect(runGuarded(db(), p, write(p.id), { refuseOrganiser: true, statuses: ['active', 'suspended'] })).rejects.toSatisfy(
      (e) => reason(e) === 'already_deleted',
    );
    expect(await audits()).toBe(0);
  });

  it('a batch built before the account changed aborts, and the refusal names the change', async () => {
    // As in a race: the account is read while it qualifies, then becomes an organiser before the
    // batch runs. The batch (the precondition at its head) is what stops it.
    const p = await findAccount(db(), 'G4ABC');
    const pre = { refuseOrganiser: true, statuses: ['active' as const] };
    expect(await preconditionRefusal(db(), p, pre)).toBeNull();
    const stmts = [preconditionStmt(db(), p.id, pre), ...write(p.id)];
    await addOrganiser(db(), { callsign: 'G4ABC', actor: 'organiser:cli', reason: 't', now: T0 });
    await expect(db().batch(stmts)).rejects.toThrow(/malformed JSON/);
    expect(await audits()).toBe(0);
    expect(reason(await preconditionRefusal(db(), p, pre))).toBe('target_organiser');
  });

  it('words the notice and keeps it within 300 characters', () => {
    expect(accountNoticeText('entrant.suspend', 'G4ABC', 'organiser:M0XYZ', 'logs under review')).toBe("G4ABC's account was suspended by M0XYZ: logs under review");
    expect(accountNoticeText('entrant.restore', 'G4ABC', 'organiser:organiser', 'ok')).toBe("G4ABC's account was restored from the command line: ok");
    const long = accountNoticeText('entrant.delete', 'G4ABC', 'organiser:M0XYZ', 'x'.repeat(300));
    expect(long).toHaveLength(300);
    expect(long.endsWith('…')).toBe(true);
  });
});
