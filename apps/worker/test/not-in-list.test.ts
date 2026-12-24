/**
 * An entry rule using `notInList` refuses an entrant on that list and accepts one who is not. The
 * Worker loaded only lists named by `inList` or `list`, so before this fix the rule always passed.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { enter } from '../src/entries/service.js';
import { loadLists, registerAs, registerContest, setSetting, T0 } from './client.js';
import { resetDb } from './helpers.js';
import { playerId, wae2027 } from './scoring-helpers.js';

const db = () => env.DB;
const outsiders = {
  ...wae2027,
  id: 'wae-outsiders',
  title: 'Non-members (test)',
  entry: { ...wae2027.entry, entrants: { callsign: { notInList: 'members' } } },
};

async function tryEnter(call: string) {
  await registerAs(call);
  const id = await playerId(call);
  return enter(db(), { contestId: 'wae-outsiders', entrant: { playerId: id, callsign: call }, actor: { kind: 'entrant', playerId: id }, now: T0 }).then(
    (r) => (r.ok ? 'entered' : 'refused'),
    (e: { code?: string }) => e.code ?? 'error',
  );
}

beforeEach(async () => {
  await resetDb();
  await setSetting('registration.mode', 'open');
  await loadLists({ members: ['G0MEM'] });
  await registerContest(outsiders, 'open');
});

describe('notInList entry rules', () => {
  it('refuses an entrant on the list', async () => {
    expect(await tryEnter('G0MEM')).not.toBe('entered');
  });

  it('accepts an entrant not on the list', async () => {
    expect(await tryEnter('G0OUT')).toBe('entered');
  });
});
