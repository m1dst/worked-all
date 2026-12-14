/** 032 T038 (contracts/cli.md): `qrz status` (reads only, names nobody) and `qrz rotate-secret`. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from '../../apps/worker/test/helpers.js';
import { openKey, sealKey } from '../../apps/worker/src/qrz/keys.js';
import { route, writes } from './dispatch.js';
import { qrzCommand } from './qrz.js';
import { adminContext } from './test-helpers.js';

const NOW = Date.UTC(2027, 2, 3, 12) / 1000;
const DAY = 86_400;
const OLD = 'b2xkLXNlY3JldC1vbGQtb2xkLW9sZC1vbGQtb2xkLW9sZA==';
const NEW = 'bmV3LXNlY3JldC1uZXctbmV3LW5ldy1uZXctbmV3LW5ldw==';
const db = () => env.DB;
const secrets = (s: Record<string, string>) => ({ secret: async (name: string) => s[name] ?? null });

async function player(call: string) {
  return (await db()
    .prepare("INSERT INTO players (callsign, status, created_at, updated_at) VALUES (?1, 'active', 0, 0) RETURNING id")
    .bind(call)
    .first<{ id: number }>())!.id;
}

async function siteLink(id: number, pid: number, key: string, secret: string, o: { due?: number; paused?: string; pausedAt?: number } = {}) {
  await db()
    .prepare(
      `INSERT INTO qrz_links (id, player_id, callsign, storage, key_hash, key_tail, sealed_key, first_from, paused, paused_at, next_due_at, created_at)
       VALUES (?1, ?2, ?3, 'site', ?4, ?5, ?6, '2027-01-01', ?7, ?8, ?9, 0)`,
    )
    .bind(
      id,
      pid,
      `G${id}ABC`,
      String(id).repeat(64).slice(0, 64),
      key.slice(-4),
      await sealKey({ QRZ_KEY_SECRET: secret }, id, key),
      o.paused ?? null,
      o.pausedAt ?? null,
      o.due ?? NOW + DAY,
    )
    .run();
}

beforeEach(() => resetDb(env.DB));

describe('qrz (admin)', () => {
  it('routes; status reads, rotate-secret writes only with --yes', () => {
    expect(route(['qrz', 'status'])).toMatchObject({ kind: 'admin', group: 'qrz', command: 'status' });
    expect(writes('qrz', 'status')).toBe(false);
    expect(writes('qrz', 'rotate-secret')).toBe(false);
    expect(writes('qrz', 'rotate-secret', ['--yes'])).toBe(true);
  });

  it('status counts links, overdue and refused keys and the day’s pulls, naming no member', async () => {
    const pid = await player('G4ZZZ');
    await siteLink(1, pid, 'KEY1-AAAA-BBBB', OLD, { due: NOW - 4 * 3600 });
    await siteLink(2, pid, 'KEY2-AAAA-BBBB', OLD, { paused: 'refused', pausedAt: NOW - 9 * DAY });
    await db()
      .prepare(
        "INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, 'job:qrz', 'qrz.pull', 'G1ABC', NULL, '{\"outcome\":\"ok\"}')",
      )
      .bind(NOW - 3600)
      .run();
    const r = await qrzCommand(adminContext(NOW), 'status', []);
    expect(r.code).toBe(0);
    expect(r.json).toMatchObject({ overdue: 1, refusedOverAWeek: 1, pullsLastDay: [{ outcome: 'ok', count: 1 }] });
    expect(r.text).toContain('Kept keys over 3 hours overdue: 1');
    expect(`${r.text}${JSON.stringify(r.json)}`).not.toMatch(/G\dABC|G4ZZZ/);
  });

  it('rotate-secret: a dry run by default, then re-seals from the old secret to the new and audits a count', async () => {
    const pid = await player('G4ZZZ');
    await siteLink(1, pid, 'KEY1-AAAA-BBBB', OLD);
    await siteLink(2, pid, 'KEY2-AAAA-BBBB', OLD);
    const c = adminContext(NOW, secrets({ QRZ_KEY_SECRET: NEW, QRZ_KEY_SECRET_OLD: OLD }));
    const dry = await qrzCommand(c, 'rotate-secret', []);
    expect(dry.json).toMatchObject({ dryRun: true, resealed: 2 });
    const before = (await db().prepare('SELECT sealed_key FROM qrz_links WHERE id = 1').first<{ sealed_key: string }>())!.sealed_key;
    expect(await openKey({ QRZ_KEY_SECRET: OLD }, { id: 1, sealed_key: before })).toBe('KEY1-AAAA-BBBB');

    const r = await qrzCommand(c, 'rotate-secret', ['--yes']);
    expect(r.code).toBe(0);
    expect(r.json).toEqual({ resealed: 2, already: 0 });
    expect(r.text).toContain('npx wrangler secret delete QRZ_KEY_SECRET_OLD');
    const rows = (
      await db().prepare('SELECT id, sealed_key, seal_version FROM qrz_links ORDER BY id').all<{ id: number; sealed_key: string; seal_version: number }>()
    ).results;
    for (const row of rows) {
      expect(row.seal_version).toBe(2);
      expect(await openKey({ QRZ_KEY_SECRET: NEW }, row)).toBe(`KEY${row.id}-AAAA-BBBB`);
    }
    expect((await db().prepare("SELECT detail_json FROM audit_log WHERE action = 'qrz.rotate'").first<{ detail_json: string }>())!.detail_json).toBe(
      '{"resealed":2,"already":0}',
    );
    // Again: nothing left to do.
    expect((await qrzCommand(c, 'rotate-secret', ['--yes'])).json).toEqual({ resealed: 0, already: 2 });
    expect(`${r.text}${JSON.stringify(r.json)}`).not.toContain(NEW);
  });

  it('rotate-secret stops at a key neither secret opens, and needs both secrets', async () => {
    const pid = await player('G4ZZZ');
    await siteLink(1, pid, 'KEY1-AAAA-BBBB', OLD);
    await siteLink(2, pid, 'KEY2-AAAA-BBBB', 'c29tZS1vdGhlci1zZWNyZXQtdGhhdC1pcy1ub3QtZWl0aGVy');
    await siteLink(3, pid, 'KEY3-AAAA-BBBB', OLD);
    expect((await qrzCommand(adminContext(NOW, secrets({ QRZ_KEY_SECRET: NEW })), 'rotate-secret', ['--yes'])).json).toEqual({ error: 'secrets_missing' });
    const r = await qrzCommand(adminContext(NOW, secrets({ QRZ_KEY_SECRET: NEW, QRZ_KEY_SECRET_OLD: OLD })), 'rotate-secret', ['--yes']);
    expect(r.code).toBe(1);
    expect(r.json).toEqual({ error: 'unopenable', link: 2, resealed: 1 });
    const v = (await db().prepare('SELECT id, seal_version FROM qrz_links ORDER BY id').all<{ id: number; seal_version: number }>()).results.map(
      (x) => x.seal_version,
    );
    expect(v).toEqual([2, 1, 1]);
  });
});
