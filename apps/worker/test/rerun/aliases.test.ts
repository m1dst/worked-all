/**
 * Re-run aliases: an entrant who logged under another callsign. The entrant list names it as an
 * alias; a log named for the alias joins that entrant; the import approves the alias on the record
 * (audited) before storing the contacts, which then count as that entrant's. Synthetic calls only.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { readSource, RerunError } from '../../src/rerun/source.js';
import { dryRun, runImport } from '../../src/rerun/run.js';
import { CONTEST, digest, playerIdOf, RERUN_NOW, refStore, scrabbleIn, sourceFiles } from './helpers.js';

const ALIAS = 'M7AND';
const ENTRANTS = [
  { callsign: 'G0TST', group: 'SWINDON' },
  { callsign: 'G4AND', group: 'ANDOVER', aliases: [ALIAS.toLowerCase()] },
  { callsign: 'M0KYB', group: 'SWINDON' },
];
/** G4AND's log as logged under the alias, and named for it. */
function aliasFiles(entrants: unknown = ENTRANTS, name = `log-${ALIAS}.adi`) {
  const f = sourceFiles();
  const log = f.logs['log-G4AND.adi']!.replace(/<STATION_CALLSIGN:5>G4AND/gi, `<STATION_CALLSIGN:5>${ALIAS}`);
  const logs = { ...f.logs };
  delete logs['log-G4AND.adi'];
  return { entrants: JSON.stringify(entrants), logs: { ...logs, [name]: log } };
}
const input = async (files = aliasFiles()) => ({
  contestId: CONTEST,
  source: await readSource(files),
  now: RERUN_NOW,
  organiser: 'test',
  reason: 'Re-run 2026 from the logs',
});

describe('re-run aliases: the source', () => {
  it('joins a log named for an alias to its entrant', async () => {
    const s = await readSource(aliasFiles());
    const g4 = s.entrants.find((e) => e.callsign === 'G4AND')!;
    expect(g4).toMatchObject({ aliases: [ALIAS], logs: [`log-${ALIAS}.adi`] });
    expect(g4.records).toHaveLength(3);
    expect(s.unmatched).toEqual({ logs: [], entrants: [] });
  });

  it('refuses an alias that is not a callsign, or that is another entrant', async () => {
    await expect(readSource(aliasFiles([{ callsign: 'G4AND', aliases: ['not a call'] }]))).rejects.toThrow(RerunError);
    await expect(readSource(aliasFiles([{ callsign: 'G4AND', aliases: 'M7AND' }]))).rejects.toThrow(/aliases must be a list/);
    await expect(readSource(aliasFiles([{ callsign: 'G4AND', aliases: ['G0TST'] }, { callsign: 'G0TST' }]))).rejects.toThrow(/G0TST is in entrants.json twice/);
  });
});

describe('re-run aliases: the dry run and the import', () => {
  beforeEach(() => scrabbleIn('judging'));

  it('without the alias, the contacts logged under it are refused', async () => {
    const files = aliasFiles(
      ENTRANTS.map(({ callsign, group }) => ({ callsign, group })),
      'log-G4AND.adi',
    );
    const dry = await dryRun(env.DB, refStore(), await input(files));
    const g4 = dry.plan.entrants.find((e) => e.callsign === 'G4AND')!;
    expect(g4.accepted).toHaveLength(0);
    expect(Object.values(g4.refused).reduce((a, b) => a + b, 0)).toBe(3);
  });

  it('with it, the dry run accepts them, shows the alias and gives the same scores as the entrant’s own log', async () => {
    const own = await dryRun(env.DB, refStore(), await input(sourceFiles()));
    const dry = await dryRun(env.DB, refStore(), await input());
    const g4 = dry.plan.entrants.find((e) => e.callsign === 'G4AND')!;
    expect(g4).toMatchObject({ account: 'new', aliases: [ALIAS], newAliases: [ALIAS], eligible: true });
    expect(g4.accepted).toHaveLength(3);
    expect(dry.plan.problems).toEqual([]);
    expect(dry.scores.find((s) => s.callsign === 'G4AND')).toEqual(own.scores.find((s) => s.callsign === 'G4AND'));
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM player_aliases').first<{ n: number }>()).toEqual({ n: 0 });
  });

  it('the import approves the alias on the new record, audited, and stores the contacts; a second run changes nothing', async () => {
    const r = await runImport(env.DB, refStore(), await input());
    expect(r).toMatchObject({ ok: true, done: true });
    const id = (await playerIdOf('G4AND'))!;
    expect(
      (await env.DB.prepare('SELECT player_id, callsign, status FROM player_aliases').all<{ player_id: number; callsign: string; status: string }>()).results,
    ).toEqual([{ player_id: id, callsign: ALIAS, status: 'approved' }]);
    const audit = await env.DB.prepare("SELECT actor, target, reason, detail_json FROM audit_log WHERE action = 'alias.approve'").all<{
      actor: string;
      target: string;
      reason: string;
      detail_json: string;
    }>();
    expect(audit.results).toEqual([{ actor: 'organiser:test', target: ALIAS, reason: 'Re-run 2026 from the logs', detail_json: expect.any(String) }]);
    expect(JSON.parse(audit.results[0]!.detail_json)).toEqual({ player: id, rerun: CONTEST });
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM contacts WHERE player_id = ?1').bind(id).first<{ n: number }>()).toEqual({ n: 3 });
    expect(await playerIdOf(ALIAS)).toBeNull();

    const again = await runImport(env.DB, refStore(), await input());
    expect(again).toMatchObject({ ok: true, done: true, stored: 0, created: 0, entered: 0 });
    expect(again.ok && again.plan.entrants.find((e) => e.callsign === 'G4AND')!.newAliases).toEqual([]);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM player_aliases').first<{ n: number }>()).toEqual({ n: 1 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'alias.approve'").first<{ n: number }>()).toEqual({ n: 1 });
  });

  it('refuses an alias someone else holds, writing nothing', async () => {
    await env.DB.prepare("INSERT INTO players (callsign, status, created_at, updated_at) VALUES (?1, 'active', 1, 1)").bind(ALIAS).run();
    const before = await digest();
    const r = await runImport(env.DB, refStore(), await input());
    expect(r.ok).toBe(false);
    expect(r.plan.problems).toEqual([{ code: 'ALIAS_UNAVAILABLE', callsign: 'G4AND', message: `${ALIAS} is registered to ${ALIAS}.` }]);
    expect(await digest()).toBe(before);
  });
});
