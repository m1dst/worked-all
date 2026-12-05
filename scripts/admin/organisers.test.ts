/** 024 contracts/cli.md: `admin organisers list|add|remove`; the list never shows an address. */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { AdminContext } from './context.js';
import { runAdminCommand } from './commands.js';
import { route } from './dispatch.js';

const NOW = Date.UTC(2027, 0, 10) / 1000;
const ctx: AdminContext = { db: env.DB, now: NOW, actor: 'organiser:owner', environment: 'local', database: 'test', readFile: async () => '' };
const run = (argv: string[]) => runAdminCommand(ctx, 'organisers', argv[0] ?? null, argv.slice(1), { backups: () => [] });

async function entrant(callsign: string, status = 'active') {
  await env.DB.prepare('INSERT INTO players (callsign, status, created_at, updated_at) VALUES (?1, ?2, 0, 0)').bind(callsign, status).run();
}

describe('admin organisers', () => {
  it('routes as an admin group whose add and remove write', () => {
    expect(route(['organisers', 'add', 'M0AAA'])).toEqual({ kind: 'admin', group: 'organisers', command: 'add', argv: ['M0AAA'] });
  });

  it('adds the first organiser, lists without addresses, and removes the last only with --force', async () => {
    await entrant('M0AAA');
    expect((await run(['list'])).text).toMatch(/^No organisers yet/);
    expect((await run(['add', 'M0AAA'])).code).toBe(2);
    const added = await run(['add', 'm0aaa', '--reason', 'first organiser']);
    expect(added).toMatchObject({ code: 0, text: expect.stringContaining('M0AAA was made an organiser by owner.') });
    await env.DB.prepare("UPDATE organisers SET email = 'secret@club.example'").run();
    const list = await run(['list']);
    expect(list.text).toContain('M0AAA');
    expect(JSON.stringify(list)).not.toContain('secret@club.example');
    expect((await run(['remove', 'M0AAA', '--reason', 'x'])).text).toMatch(/only organiser/);
    expect((await run(['remove', 'M0AAA', '--reason', 'compromised key', '--force'])).code).toBe(0);
    expect(await env.DB.prepare('SELECT * FROM organisers').first()).toBeNull();
  });

  it('refuses a callsign that is not a registered, active entrant', async () => {
    await entrant('M0DEL', 'deleted');
    expect(await run(['add', 'M0DEL', '--reason', 'x'])).toMatchObject({ code: 1, json: { error: 'not_registered' } });
  });
});
