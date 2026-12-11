/**
 * 026 T009 (US1; FR-002, FR-003; research R2): the fun award preview reads the contacts that count,
 * leaves out disallowed contacts and wholly disqualified entrants, and writes nothing.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeAdjustment } from '../../src/results/adjust.js';
import { funPreview } from '../../src/results/fun.js';
import { readSource } from '../../src/rerun/source.js';
import { runImport } from '../../src/rerun/run.js';
import { CONTEST, digest, playerIdOf, RERUN_NOW, refStore, scrabbleIn, sourceFiles } from '../rerun/helpers.js';

const NOW = RERUN_NOW + 3600;
const preview = () => funPreview(env.DB, refStore(), CONTEST, NOW);

const imported = async () =>
  runImport(env.DB, refStore(), { contestId: CONTEST, source: await readSource(sourceFiles()), now: RERUN_NOW, organiser: 'test', reason: 'r' });

const stored = async (call: string) =>
  (await env.DB.prepare('SELECT COUNT(*) AS n FROM contacts WHERE player_id = ?1')
    .bind(await playerIdOf(call))
    .first<{ n: number }>())!.n;

const kind = (p: Awaited<ReturnType<typeof preview>>, id: string) => p!.kinds.find((k) => k.kind === id)!;

describe('funPreview', () => {
  beforeEach(async () => {
    await scrabbleIn('judging');
    await imported();
  });

  it('lists every kind in order, with settings off when none are stored, and writes nothing', async () => {
    const before = await digest();
    const p = await preview();
    expect(await digest()).toBe(before);
    expect(p!.enabled).toBe(false);
    expect(p!.leftOut).toEqual([]);
    expect(p!.entrants).toBe(3);
    expect(p!.kinds).toHaveLength(17);
    expect(p!.kinds[0]!.kind).toBe('grinder');
    expect(p!.kinds.at(-1)!.kind).toBe('wordsmith');
  });

  it('the Grinder counts the stored contacts that count', async () => {
    const g = kind(await preview(), 'grinder');
    expect(g.given).toBe(true);
    if (!g.given) return;
    expect(g.winners.map((w) => w.callsign)).toEqual(['G0TST']);
    expect(g.winners[0]!.measure).toBe(await stored('G0TST'));
  });

  it('leaves out a disallowed contact', async () => {
    const before = kind(await preview(), 'grinder');
    const fp = (await env.DB.prepare('SELECT fingerprint FROM contacts WHERE player_id = ?1 ORDER BY qso_at LIMIT 1')
      .bind(await playerIdOf('G0TST'))
      .first<{ fingerprint: string }>())!.fingerprint;
    await makeAdjustment(env.DB, {
      contestId: CONTEST,
      actor: 'judge',
      reason: 'r',
      now: NOW,
      publicReason: 'Not in the log',
      callsign: 'G0TST',
      kind: 'disallow',
      fingerprint: fp,
    });
    const after = kind(await preview(), 'grinder');
    expect(before.given && after.given && after.winners.find((w) => w.callsign === 'G0TST')?.measure).toBe(before.given ? before.winners[0]!.measure - 1 : 0);
  });

  it('leaves out an entrant disqualified from the whole contest, but not from one board', async () => {
    await makeAdjustment(env.DB, {
      contestId: CONTEST,
      actor: 'judge',
      reason: 'r',
      now: NOW,
      publicReason: 'One board',
      callsign: 'G0TST',
      kind: 'disqualify',
      board: 'jan',
    });
    let g = kind(await preview(), 'grinder');
    expect(g.given && g.winners.map((w) => w.callsign)).toEqual(['G0TST']);
    await makeAdjustment(env.DB, {
      contestId: CONTEST,
      actor: 'judge',
      reason: 'r',
      now: NOW + 1,
      publicReason: 'Whole contest',
      callsign: 'G0TST',
      kind: 'disqualify',
    });
    const p = await preview();
    expect(p!.entrants).toBe(2);
    g = kind(p, 'grinder');
    expect(g.given && g.winners.map((w) => w.callsign)).not.toContain('G0TST');
  });

  it('returns null for an unknown contest', async () => {
    expect(await funPreview(env.DB, refStore(), 'nope', NOW)).toBeNull();
  });
});

describe('funPreview with no scoring entrants', () => {
  it('says so', async () => {
    await scrabbleIn('judging');
    const p = await preview();
    expect(p!.entrants).toBe(0);
    expect(p!.kinds.every((k) => !k.given)).toBe(true);
  });
});
