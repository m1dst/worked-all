/** 008 T005 (US1 AS1, AS2; FR-001, FR-002): `admin` routes to the existing commands unchanged. */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { registerAs, setSetting, T0 } from '../../apps/worker/test/client.js';
import { runCommand as entrantsCommand } from '../entrants/commands.js';
import { route, writes } from './dispatch.js';
import { GROUPS } from './help.js';

describe('admin routing', () => {
  it.each([
    [['entrants', 'show', 'G4OED'], 'entrants', ['entrants', 'show', 'G4OED']],
    [['recovery', 'issue', 'G4OED', '--reason', 'r'], 'entrants', ['recovery', 'issue', 'G4OED', '--reason', 'r']],
    [['aliases', 'pending'], 'entrants', ['aliases', 'pending']],
    [['settings', 'club-name', 'X', '--reason', 'r'], 'entrants', ['settings', 'club-name', 'X', '--reason', 'r']],
    [['members', 'confirm', '3'], 'refdata', ['members', 'confirm', '3']],
    [['country', 'versions', '--env', 'remote'], 'refdata', ['country', 'versions', '--env', 'remote']],
    [['lists', 'show', 'members'], 'refdata', ['list', 'show', 'members']],
    [['list', 'show', 'members'], 'refdata', ['list', 'show', 'members']],
    [['contest', 'register', 'f.json', '--status', 'draft'], 'refdata', ['contest', 'register', 'f.json', '--status', 'draft']],
    [['contest', 'pin', 'wae-2027', '2027-01-01'], 'refdata', ['contest', 'pin', 'wae-2027', '2027-01-01']],
    [['contest', 'score', 'f.json', '--log', 'a.adi'], 'contest', ['score', 'f.json', '--log', 'a.adi']],
    [['contest', 'explain', 'f.json'], 'contest', ['explain', 'f.json']],
    [['scoring', 'rebuild', 'wae-2027'], 'scoring', ['scoring', 'rebuild', 'wae-2027']],
    [['archive', 'list'], 'archive', ['archive', 'list']],
    [['results', 'status', 'wae-2027', '--json'], 'results', ['results', 'status', 'wae-2027', '--json']],
  ])('%j runs %s with %j', (argv, runner, expected) => {
    expect(route(argv)).toEqual({ kind: 'delegate', runner, argv: expected });
  });

  it("routes 008's own commands to admin", () => {
    expect(route(['status', '--json'])).toEqual({ kind: 'admin', group: 'status', command: null, argv: ['--json'] });
    expect(route(['contest', 'new', '--from', 'wae-2027'])).toEqual({ kind: 'admin', group: 'contest', command: 'new', argv: ['--from', 'wae-2027'] });
    expect(route(['backup', '--encrypt'])).toEqual({ kind: 'admin', group: 'backup', command: null, argv: ['--encrypt'] });
    expect(route(['restore', '--file', 'x'])).toMatchObject({ kind: 'admin', group: 'restore' });
  });

  it('with nothing, lists every group with a line', () => {
    const r = route([]);
    expect(r.kind).toBe('help');
    for (const g of GROUPS) expect((r as { text: string }).text).toContain(g.name);
    expect(route(['help'])).toEqual(r);
  });

  it("help <group> lists the group's commands with their arguments", () => {
    const r = route(['help', 'results']) as { kind: string; text: string };
    expect(r.kind).toBe('help');
    for (const c of ['status', 'advance', 'adjust', 'adjustments', 'undo', 'awards', 'finalise', 'correct']) expect(r.text).toContain(`results ${c}`);
    expect(r.text).toContain('<contest> --reason');
    expect(route(['results'])).toEqual(r);
  });

  it('suggests the closest name for an unknown group or command (exit 2)', () => {
    const g = route(['entrant', 'show']) as { kind: string; text: string };
    expect(g.kind).toBe('usage');
    expect(g.text).toContain('Did you mean entrants?');
    const c = route(['results', 'finalize', 'x']) as { kind: string; text: string };
    expect(c.text).toContain('Did you mean finalise?');
    expect((route(['zzzzzzzz']) as { text: string }).text).not.toContain('Did you mean');
  });

  it('knows which commands write', () => {
    expect(writes('contest', 'amend')).toBe(true);
    expect(writes('contest', 'preview')).toBe(false);
    expect(writes('restore', null)).toBe(true);
    expect(writes('status', null)).toBe(false);
    // 026: the fun awards preview reads; switching on or off writes.
    expect(writes('results', 'fun', ['wae-2027'])).toBe(false);
    expect(writes('results', 'fun', ['wae-2027', 'on', '--reason', 'r'])).toBe(true);
    expect(writes('results', 'fun', ['wae-2027', 'off', '--reason', 'r'])).toBe(true);
  });

  it('`admin entrants show` prints exactly what `entrants show` does, over the test database', async () => {
    await setSetting('registration.mode', 'open');
    await registerAs('M1DST');
    const ctx = { db: env.DB, now: T0, actor: 'org' };
    const r = route(['entrants', 'show', 'M1DST']);
    expect(r.kind).toBe('delegate');
    const viaAdmin = await entrantsCommand(ctx, (r as { argv: string[] }).argv);
    const direct = await entrantsCommand(ctx, ['entrants', 'show', 'M1DST']);
    expect(viaAdmin).toEqual(direct);
    expect(viaAdmin.code).toBe(0);
  });
});
