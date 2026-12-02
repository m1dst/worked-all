/** 003 T071 (SC-008): why a callsign has its country, and why it is or isn't a member on a date. */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import olderText from '../../packages/refdata/test/fixtures/cty-older.dat?raw';
import newerText from '../../packages/refdata/test/fixtures/cty-newer.dat?raw';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { runCommand, type CommandContext } from './commands.js';

const JAN_15 = Date.UTC(2027, 0, 15, 12) / 1000;
const JUN_20 = Date.UTC(2027, 5, 20, 3) / 1000;
const FILES: Record<string, string> = {
  'older.dat': olderText,
  'newer.dat': newerText,
  'jan.csv': 'Callsign\nG0AAA\nG0BBB\nG0CCC\nG0DDD\nG0EEE\n',
  'jun.csv': 'Callsign\nG0AAA\nG0BBB\nG0CCC\nG0DDD\nG0EEE\nG0ABC\n',
};
const ctx = (now: number): CommandContext => ({
  store: createD1RefStore(env.DB),
  now,
  actor: 'organiser@club',
  fetch: (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch,
  readFile: async (p) => FILES[p]!,
});

describe('country why', () => {
  it('names the entity, continent, zones and what decided it, in each version, and whether it changed', async () => {
    await runCommand(ctx(JAN_15), ['country', 'import', 'older.dat']);
    await runCommand(ctx(JAN_15), ['country', 'import', 'newer.dat']);
    const r = await runCommand(ctx(JAN_15), ['country', 'why', 'R9XAC', '--version', '2026-11-30', '--version', '2027-01-15']);
    expect(r.code).toBe(0);
    expect(r.text).toBe(
      [
        '2026-11-30: R9XAC is Asiatic Russia (UA9), Asia, CQ zone 17, ITU zone 30; decided by the prefix R9',
        '2027-01-15: R9XAC is European Russia (UA), Europe, CQ zone 16, ITU zone 29; decided by the prefix R9X',
        'Changed between these versions.',
      ].join('\n'),
    );
    expect((await runCommand(ctx(JAN_15), ['country', 'why', 'GM3ZET'])).text).toBe(
      '2027-01-15: GM3ZET is Shetland Islands (GM/s), Europe, CQ zone 14, ITU zone 27; decided by the exact-call entry =GM3ZET',
    );
    expect((await runCommand(ctx(JAN_15), ['country', 'why', 'DL1ABC', '--version', '2026-11-30', '--version', '2027-01-15'])).text).toContain(
      'Unchanged between these versions.',
    );
  });
});

describe('members why', () => {
  it('lists the periods, the syncs and overrides that opened and closed them, and membership on the date', async () => {
    await runCommand(ctx(JAN_15), ['members', 'sync', '--file', 'jan.csv']);
    await runCommand(ctx(JUN_20), ['members', 'sync', '--file', 'jun.csv']);
    const jun1 = await runCommand(ctx(JUN_20), ['members', 'why', 'g0abc', '--at', '2027-06-01']);
    expect(jun1.text).toBe(
      ['G0ABC is not a member of members on 2027-06-01.', '  from 2027-06-20, still a member: opened by sheet sync run 2 on 2027-06-20'].join('\n'),
    );
    await runCommand(ctx(JUN_20 + 86_400), ['list', 'add', 'members', 'G0ABC', '--from', '2027-06-01', '--reason', 'joined 1 June, sheet updated late']);
    const again = await runCommand(ctx(JUN_20 + 86_400), ['members', 'why', 'G0ABC', '--at', '2027-06-01']);
    expect(again.text).toBe(
      [
        'G0ABC is a member of members on 2027-06-01.',
        '  from 2027-06-01, still a member: opened by organiser addition 1 by organiser@club on 2027-06-21: "joined 1 June, sheet updated late"',
      ].join('\n'),
    );
    const never = await runCommand(ctx(JUN_20), ['members', 'why', 'G9ZZZ']);
    expect(never.text).toContain('G9ZZZ has never been on the members list.');
    expect((await runCommand(ctx(JUN_20), ['members', 'why', 'MOIEP'])).code).toBe(1);
  });
});
