/** 003 T070: every organiser command in contracts/cli.md, over Miniflare D1 (FR-040–FR-042). */
import { env } from 'cloudflare:test';
import { fakeFetch } from '@sdarc/radio-kit/testing';
import type { Contest } from '@worked-all/rules-engine';
import { describe, expect, it } from 'vitest';
import wae2027 from '../../contests/presets/wae-2027.json';
import olderText from '../../packages/refdata/test/fixtures/cty-older.dat?raw';
import newerText from '../../packages/refdata/test/fixtures/cty-newer.dat?raw';
import { registerContest } from '../../apps/worker/src/refdata/contest-policy.js';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { runCommand, type CommandContext } from './commands.js';

const JAN_15 = Date.UTC(2027, 0, 15, 12) / 1000;
const DAY = 86_400;
const FILES: Record<string, string> = {
  'cty-older.dat': olderText,
  'cty-newer.dat': newerText,
  // A compiled table over 100 KB (D1's statement limit): proves values are bound parameters.
  'cty-big.dat':
    newerText.replace(/=VER\d{8}/, '=VER20270201') +
    `Big Land: 1: 1: EU: 0: 0: 0: XB0:\n    ${Array.from({ length: 9_000 }, (_, i) => `=XB${i}ABC`).join(',')};\n`,
  'members.csv': 'Name,Callsign,Email\nAnn,G0AAA,ann@example.test\nBob,G0BBB,\nCat,G0CCC,\nDan,G0DDD,\nEve,G0EEE,\nFay,MOIEP,\n',
  'members-fewer.csv': 'Callsign\nG0AAA\nG0BBB\n',
  'andover.txt': 'M0ANA\nM0ANB\n',
};

const ctx = (now = JAN_15, over: Partial<CommandContext> = {}): CommandContext => ({
  store: createD1RefStore(env.DB),
  now,
  actor: 'organiser@club',
  fetch: fakeFetch([{ status: 200, body: newerText }]),
  readFile: async (p) => {
    const f = FILES[p];
    if (f === undefined) throw new Error(`no such file ${p}`);
    return f;
  },
  ...over,
});
const run = (argv: string[], c = ctx()) => runCommand(c, argv);

async function seed() {
  expect((await run(['country', 'import', 'cty-older.dat'])).code).toBe(0);
  expect((await run(['members', 'sync', '--file', 'members.csv'])).code).toBe(0);
}

describe('refdata CLI commands', () => {
  it('status: country version, lists with revision, size and last sync, shipped lists with source, pending requests', async () => {
    await seed();
    const r = await run(['status']);
    expect(r.code).toBe(0);
    expect(r.text).toContain('Country file: 2026-11-30');
    expect(r.text).toMatch(/members\s+synced\s+members@1\s+5/);
    expect(r.text).toMatch(/uk-counties-2015\s+uk-counties-2015@1\s+88\s+SDARC Worked All UK Counties Progress Form 2015/);
    expect((r.json as { shipped: unknown[] }).shipped).toHaveLength(4);
  });

  it('country import: stores the file with source import:<name>, audited; a big table goes in as a bound value', async () => {
    await seed();
    const r = await run(['country', 'import', 'cty-big.dat']);
    expect(r.code).toBe(0);
    const s = ctx().store;
    expect(await s.getVersion('2027-02-01')).toMatchObject({ sourceUrl: 'import:cty-big.dat' });
    expect(((await s.getVersion('2027-02-01', { compiled: true }))?.compiledJson?.length ?? 0) > 100_000).toBe(true);
    expect((await s.audit()).find((a) => a.action === 'country.import')).toMatchObject({ actor: 'organiser@club', target: 'import:cty-big.dat' });
  });

  it('028: country import names the entities that have no flag, and says nothing when all do', async () => {
    const r1 = await run(['country', 'import', 'cty-older.dat']);
    expect(r1.text).not.toMatch(/without a flag/);
    expect((r1.json as { flagless: string[] }).flagless).toEqual([]);
    const r2 = await run(['country', 'import', 'cty-big.dat']);
    expect(r2.text).toMatch(/^Entities without a flag: XB0$/m);
    expect((r2.json as { flagless: string[] }).flagless).toEqual(['XB0']);
  });

  it('country import refuses an older file with exit code 1 and says why', async () => {
    await run(['country', 'import', 'cty-newer.dat']);
    const r = await run(['country', 'import', 'cty-older.dat']);
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/Refused: not-newer/);
  });

  it('country check: fetches and runs every stage at once', async () => {
    await seed();
    const r = await run(['country', 'check']);
    expect(r.code).toBe(0);
    expect(r.text).toContain('Accepted country file 2027-01-15');
    expect(r.text).toContain('R9X AS→EU');
  });

  it('country versions and diff', async () => {
    await seed();
    await run(['country', 'check']);
    const v = await run(['country', 'versions', '--json']);
    expect((v.json as { id: string }[]).map((x) => x.id)).toEqual(['2026-11-30', '2027-01-15']);
    const d = await run(['country', 'diff', '2026-11-30', '2027-01-15']);
    expect(d.text).toContain('Entities added (1): Kosovo (Z6)');
    expect(d.text).toContain('Exact calls removed (1): MM0ZET');
    expect((await run(['country', 'diff', '2026-11-30', '1999-01-01'])).code).toBe(1);
  });

  it('members sync from a file reports rejected rows; a large removal is held and confirmed', async () => {
    await run(['country', 'import', 'cty-older.dat']);
    const r = await run(['members', 'sync', '--file', 'members.csv']);
    expect(r.text).toContain('row 7: "MOIEP" is not a valid callsign');
    const held = await run(['members', 'sync', '--file', 'members-fewer.csv'], ctx(JAN_15 + DAY));
    expect(held.code).toBe(0);
    expect(held.text).toMatch(/held \(too-many-removals\)[\s\S]*members confirm \d+ --reason/);
    const runId = /members confirm (\d+)/.exec(held.text)![1]!;
    expect((await run(['members', 'confirm', runId])).code).toBe(2); // reason required
    const ok = await run(['members', 'confirm', runId, '--reason', 'Three members left'], ctx(JAN_15 + 2 * DAY));
    expect(ok.code).toBe(0);
    expect((await run(['list', 'show', 'members', '--json'], ctx(JAN_15 + 3 * DAY))).json).toEqual([{ value: 'G0AAA' }, { value: 'G0BBB' }]);
  });

  it('members sync needs a sheet', async () => {
    const r = await run(['members', 'sync']);
    expect(r.code).toBe(2);
    expect(r.text).toContain('--file');
  });

  it('list add, remove, withdraw and overrides, each audited with its reason', async () => {
    await seed();
    expect((await run(['list', 'add', 'members', 'm7new', '--from', '2027-03-03'])).code).toBe(2);
    const add = await run(['list', 'add', 'members', 'm7new', '--from', '2027-03-03', '--reason', 'joined 3 March, sheet not yet updated']);
    expect(add.code).toBe(0);
    expect(add.text).toContain('Added M7NEW to members');
    const bad = await run(['list', 'add', 'members', 'MOIEP', '--reason', 'x']);
    expect(bad.code).toBe(1);
    const rem = await run(['list', 'remove', 'members', 'G0EEE', '--reason', 'listed by mistake']);
    expect(rem.code).toBe(0);
    const id = (rem.json as { id: number }).id;
    expect((await run(['list', 'withdraw', String(id), '--reason', 'a member after all'])).code).toBe(0);
    const ov = await run(['list', 'overrides', 'members']);
    expect(ov.text).toMatch(/M7NEW\s+add\s+2027-03-03\s+joined 3 March/);
    expect((await ctx().store.audit()).map((a) => a.action)).toEqual(expect.arrayContaining(['list.add', 'list.remove', 'list.withdraw']));
  });

  it('list import and show for an invited club; list diff between revisions', async () => {
    await seed();
    const r = await run(['list', 'import', 'invited', '--group', 'andover', 'andover.txt', '--reason', 'List from Andover ARC']);
    expect(r.code).toBe(0);
    expect((await run(['list', 'show', 'invited'])).text).toMatch(/M0ANA\s+ANDOVER/);
    await run(['list', 'add', 'members', 'M7NEW', '--reason', 'new member']);
    const d = await run(['list', 'diff', 'members', '1', '2']);
    expect(d.text).toBe('members@1 → members@2: 1 added, 0 removed\n  added: M7NEW');
    expect((await run(['list', 'show', 'uk-ei-squares', '--json'])).json).toHaveLength(49);
  });

  it('contest pin: a draft only, to a held version, audited', async () => {
    await seed();
    const s = ctx().store;
    await registerContest(s, { contest: wae2027 as unknown as Contest, status: 'draft', now: JAN_15 });
    expect((await run(['contest', 'pin', 'wae-2027', '1999-01-01', '--reason', 'x'])).code).toBe(1);
    const r = await run(['contest', 'pin', 'wae-2027', '2026-11-30', '--reason', 'Pin for the 2027 season']);
    expect(r.code).toBe(0);
    expect(await s.getPolicy('wae-2027')).toMatchObject({ countryPolicy: 'pinned', pinnedVersion: '2026-11-30' });
    expect((await s.audit())[0]).toMatchObject({ action: 'contest.pin', target: 'wae-2027', reason: 'Pin for the 2027 season' });
    await registerContest(s, { contest: { ...(wae2027 as unknown as Contest), id: 'open-one' }, status: 'open', now: JAN_15 });
    const refused = await run(['contest', 'pin', 'open-one', '2026-11-30', '--reason', 'x']);
    expect(refused.code).toBe(1);
    expect(refused.text).toContain('only a draft contest can be pinned');
  });

  it('usage errors exit 2; --json output parses', async () => {
    expect((await run(['nonsense'])).code).toBe(2);
    expect((await run(['country'])).code).toBe(2);
    expect((await run(['country', 'why'])).code).toBe(2);
    await seed();
    expect(JSON.parse(JSON.stringify((await run(['status', '--json'])).json))).toHaveProperty('country.version', '2026-11-30');
  });
});
