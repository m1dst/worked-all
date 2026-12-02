/** 006 T027 (US4): the archive commands, over the test D1. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import bad from '../../apps/worker/test/fixtures/archive/bad.json?raw';
import wac2015 from '../../apps/worker/test/fixtures/archive/wac-2015.json?raw';
import { resetDb } from '../../apps/worker/test/helpers.js';
import { runCommand } from './commands.js';

const FILES: Record<string, string> = { 'wac-2015.json': wac2015, 'bad.json': bad };
const ctx = () => ({ db: env.DB, now: 1_800_000_000, actor: 'tester', readFile: async (p: string) => FILES[p] ?? Promise.reject(new Error('ENOENT')) });
const run = (...argv: string[]) => runCommand(ctx(), argv);
const count = async (t: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>())!.n;

beforeEach(() => resetDb());

describe('npm run archive', () => {
  it('validate reports problems or "valid"', async () => {
    expect((await run('validate', 'wac-2015.json')).text).toBe('valid: 2 table(s), 12 row(s).');
    const r = await run('validate', 'bad.json');
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/tables\[0\]\.rows\[3\]\.callsign/);
  });

  it('import stores the scheme exactly, audited; re-import replaces; list and show', async () => {
    expect((await run('import', 'wac-2015.json')).code).toBe(2);
    const r = await run('import', 'wac-2015.json', '--reason', 'from the 2015 results page');
    expect(r.code).toBe(0);
    expect(await count('archive_rows')).toBe(12);
    const show = await run('show', 'wac-2015');
    const parsed = JSON.parse(wac2015) as { tables: { rows: { place: number; callsign: string; score: string; extra?: string[] }[] }[] };
    const stored = show.json as { tables: { rows: { place: number; callsign: string; score: string; extra: string[] }[] }[] };
    expect(stored.tables.map((t) => t.rows)).toEqual(parsed.tables.map((t) => t.rows.map((x) => ({ ...x, extra: x.extra ?? [] }))));
    expect((await run('import', 'wac-2015.json', '--reason', 'again')).text).toMatch(/^Replaced wac-2015/);
    expect(await count('archive_rows')).toBe(12);
    expect((await run('list')).text).toMatch(/wac-2015\s+2015/);
    expect(await env.DB.prepare("SELECT actor, action, target, reason FROM audit_log WHERE action = 'archive.import' ORDER BY id LIMIT 1").first()).toEqual({
      actor: 'organiser:tester',
      action: 'archive.import',
      target: 'wac-2015',
      reason: 'from the 2015 results page',
    });
  });

  it('a bad file changes nothing', async () => {
    const r = await run('import', 'bad.json', '--reason', 'x');
    expect(r.code).toBe(1);
    expect(await count('archive_schemes')).toBe(0);
  });

  it('remove-row and delete, with reasons', async () => {
    await run('import', 'wac-2015.json', '--reason', 'r');
    expect((await run('remove-row', 'wac-2015', '0', 'm0zbb')).code).toBe(2);
    expect((await run('remove-row', 'wac-2015', '0', 'm0zbb', '--reason', 'asked to be removed')).code).toBe(0);
    expect(await count('archive_rows')).toBe(11);
    expect(await env.DB.prepare("SELECT place FROM archive_rows WHERE callsign = 'G0ZCC'").first()).toEqual({ place: 2 });
    expect((await run('remove-row', 'wac-2015', '0', 'M0ZBB', '--reason', 'again')).code).toBe(1);
    expect((await run('delete', 'wac-2015', '--reason', 'r')).code).toBe(0);
    expect(await count('archive_rows')).toBe(0);
    expect((await run('nonsense')).code).toBe(2);
  });
});
