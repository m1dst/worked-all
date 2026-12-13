/** 032 T038 (FR-012d, FR-018): the season watch counts overdue and long-refused kept QRZ keys, never whose. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { statusReport, waitingItems } from '../../src/organisers/attention.js';
import { registerAs, setSetting, T0 } from '../client.js';
import { resetDb } from '../helpers.js';

const DAY = 86_400;
const db = () => env.DB;

async function link(id: number, o: { storage?: string; due?: number | null; paused?: string | null; pausedAt?: number | null }) {
  const pid = (await db().prepare("SELECT id FROM players WHERE callsign = 'M1ABC'").first<{ id: number }>())!.id;
  const site = (o.storage ?? 'site') === 'site';
  await db()
    .prepare(
      `INSERT INTO qrz_links (id, player_id, callsign, storage, key_hash, key_tail, sealed_key, first_from, paused, paused_at, next_due_at, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, '2027-01-01', ?8, ?9, ?10, 0)`,
    )
    .bind(
      id,
      pid,
      `M1ABC/${id}`,
      site ? 'site' : 'device',
      String(id).repeat(64).slice(0, 64),
      site ? 'ABCD' : null,
      site ? 'v1.x' : null,
      o.paused ?? null,
      o.pausedAt ?? null,
      o.due ?? null,
    )
    .run();
}

describe('the season watch and QRZ (032)', () => {
  beforeEach(async () => {
    await resetDb();
    await setSetting('registration.mode', 'open');
    await registerAs('M1ABC');
  });

  it('counts kept keys over 3 hours overdue and refused for over a week, with no callsigns', async () => {
    await link(1, { due: T0 - 4 * 3600 });
    await link(2, { due: T0 - 2 * 3600 });
    await link(3, { due: T0 - 9 * 3600, paused: 'refused', pausedAt: T0 - 8 * DAY });
    await link(4, { due: T0 - 9 * 3600, paused: 'refused', pausedAt: T0 - 2 * DAY });
    await link(5, { storage: 'device' });
    const r = await statusReport(db(), T0, [], 'remote');
    const qrz = r.actions.filter((a) => a.code.startsWith('qrz-'));
    expect(qrz.map((a) => a.code)).toEqual(['qrz-overdue:1', 'qrz-refused:1']);
    expect(qrz.every((a) => a.command === 'npm run admin -- qrz status --env remote')).toBe(true);
    expect(JSON.stringify(qrz)).not.toContain('M1ABC');
    expect(
      waitingItems(r)
        .filter((w) => w.code.startsWith('qrz-'))
        .map((w) => w.count),
    ).toEqual([1, 1]);
  });

  it('says nothing when all is well', async () => {
    await link(1, { due: T0 + 3600 });
    const r = await statusReport(db(), T0, [], 'remote');
    expect(r.actions.some((a) => a.code.startsWith('qrz-'))).toBe(false);
  });
});
