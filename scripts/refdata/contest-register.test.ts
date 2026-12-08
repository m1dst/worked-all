/** 004 T040 (research R7; contracts/cli.md "Contest registry"): loading a rules document into the registry. */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import wae2027 from '../../contests/presets/wae-2027.json';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { runCommand, type CommandContext } from './commands.js';

const NOW = Date.UTC(2026, 11, 2) / 1000;
const swl = { ...wae2027, entry: { ...wae2027.entry, swl: true } };
const FILES: Record<string, string> = {
  'wae-2027.json': JSON.stringify(wae2027),
  'bad.json': JSON.stringify({ ...wae2027, leaderboards: [] }),
  'swl.json': JSON.stringify(swl),
  'amended.json': JSON.stringify({ ...wae2027, title: 'Worked All Europe 2027 (amended)' }),
};
const ctx = (now = NOW): CommandContext => ({
  store: createD1RefStore(env.DB),
  now,
  actor: 'organiser@club',
  fetch: (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch,
  readFile: async (p) => {
    const f = FILES[p];
    if (f === undefined) throw new Error(`no such file ${p}`);
    return f;
  },
});
const run = (argv: string[], now = NOW) => runCommand(ctx(now), argv);

describe('contest register', () => {
  it('writes the registry and 003’s policy, audited; published maps to draft for reference data', async () => {
    const r = await run(['contest', 'register', 'wae-2027.json', '--status', 'published', '--reason', 'WAE 2027 published']);
    expect(r.code).toBe(0);
    expect(r.text).toContain('wae-2027');
    const row = await env.DB.prepare('SELECT id, title, status, rules_hash, starts_at, ends_at, uploads_close_at FROM contests').first();
    expect(row).toMatchObject({
      id: 'wae-2027',
      title: 'Worked All Europe 2027',
      status: 'published',
      rules_hash: expect.stringMatching(/^sha256:|^[0-9a-f]{16,}/),
      starts_at: Date.UTC(2027, 0, 1) / 1000,
      ends_at: Date.UTC(2027, 11, 1) / 1000,
      uploads_close_at: Date.UTC(2027, 11, 5) / 1000,
    });
    expect(await env.DB.prepare('SELECT status FROM contest_refdata WHERE contest_id = ?1').bind('wae-2027').first()).toEqual({ status: 'draft' });
    expect(await env.DB.prepare("SELECT actor, action, target, reason FROM audit_log WHERE action = 'contest.register'").first()).toEqual({
      actor: 'organiser@club',
      action: 'contest.register',
      target: 'wae-2027',
      reason: 'WAE 2027 published',
    });
  });

  it('maps open to open and closed to closed', async () => {
    expect((await run(['contest', 'register', 'wae-2027.json', '--status', 'open', '--reason', 'x'])).code).toBe(0);
    expect(await env.DB.prepare('SELECT status FROM contest_refdata').first()).toEqual({ status: 'open' });
    expect((await run(['contest', 'register', 'wae-2027.json', '--status', 'closed', '--reason', 'x'])).code).toBe(0);
    expect(await env.DB.prepare('SELECT c.status AS a, r.status AS b FROM contests c JOIN contest_refdata r ON r.contest_id = c.id').first()).toEqual({
      a: 'closed',
      b: 'closed',
    });
  });

  it('refuses an invalid document with the engine’s errors, and a listener document with D12', async () => {
    const bad = await run(['contest', 'register', 'bad.json', '--status', 'draft', '--reason', 'x']);
    expect(bad.code).toBe(1);
    expect(bad.text).toMatch(/leaderboards/);
    const old = await run(['contest', 'register', 'swl.json', '--status', 'draft', '--reason', 'x']);
    expect(old.code).toBe(1);
    expect(old.text).toMatch(/ENTRY_SWL_REMOVED/);
    expect(old.text).toMatch(/D12/);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM contests').first<{ n: number }>())!.n).toBe(0);
  });

  it('refuses to change the rules of an open contest (amendments are feature 007)', async () => {
    await run(['contest', 'register', 'wae-2027.json', '--status', 'open', '--reason', 'x']);
    const r = await run(['contest', 'register', 'amended.json', '--status', 'open', '--reason', 'x']);
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/amendment/);
    expect(await env.DB.prepare('SELECT title FROM contests').first()).toEqual({ title: 'Worked All Europe 2027' });
  });

  it('needs a reason and a known status', async () => {
    expect((await run(['contest', 'register', 'wae-2027.json', '--status', 'open'])).code).toBe(2);
    expect((await run(['contest', 'register', 'wae-2027.json', '--status', 'final', '--reason', 'x'])).code).toBe(2);
    expect((await run(['contest', 'register', '--status', 'open', '--reason', 'x'])).code).toBe(2);
  });
});
