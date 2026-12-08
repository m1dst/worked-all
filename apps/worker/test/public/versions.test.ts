/** 006 T005: a contest's score version rises with every write that changes its public pages. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import { registerAs, type Client } from '../client.js';
import { resetDb } from '../helpers.js';
import { finishAll, NOW, playerId, recordsOf, setupWae, upload } from '../scoring-helpers.js';
import { deleteAccount } from '../../src/entrants/deletion.js';
import { enter, setGroup, withdraw } from '../../src/entries/service.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { createJob, getJob, stepJob } from '../../src/scoring/jobs.js';
import { applyRebuild, rebuildContest } from '../../src/scoring/rebuild.js';
import { scoringStep } from '../../src/scoring/scheduled.js';
import { bumpScoresStmt } from '../../src/public/versions.js';

const version = async () =>
  (await env.DB.prepare("SELECT scores_version AS v FROM contest_versions WHERE contest_id = 'wae-2027'").first<{ v: number }>())?.v ?? 0;
let c: Client;
let pid: number;
const entrant = () => ({ playerId: pid, callsign: 'G4OED' });

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
  ({ c } = await registerAs('G4OED', { now: NOW }));
  pid = await playerId('G4OED');
});

describe('contest score versions', () => {
  it('rise with finish, a job, a rebuild, entry changes and deletion', async () => {
    const steps: [string, () => Promise<unknown>][] = [
      ['finish', async () => finishAll(c, (await upload(c, recordsOf(g4oed1200).slice(0, 200))).importId)],
      [
        'job',
        async () => {
          const job = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'organiser', now: NOW });
          for (let j = await getJob(env.DB, job.id); j && j.status !== 'done'; j = await getJob(env.DB, job.id))
            await stepJob(env.DB, createD1RefStore(env.DB), j, NOW);
        },
      ],
      ['rebuild', async () => applyRebuild(env.DB, await rebuildContest(env.DB, createD1RefStore(env.DB), 'wae-2027', NOW), NOW)],
      ['group', () => setGroup(env.DB, { contestId: 'wae-2027', entrant: entrant(), organiser: 't', group: 'SWINDON', reason: 'r', now: NOW })],
      ['withdraw', () => withdraw(env.DB, { contestId: 'wae-2027', entrant: entrant(), actor: { kind: 'entrant', playerId: pid }, now: NOW })],
      ['restore', () => enter(env.DB, { contestId: 'wae-2027', entrant: entrant(), actor: { kind: 'entrant', playerId: pid }, now: NOW })],
      ['delete account', () => deleteAccount(env.DB, { playerId: pid, callsign: 'G4OED', actor: 'organiser:t', reason: 'r', now: NOW })],
      [
        'deletion step',
        async () => {
          for (let i = 0; i < 20; i++) if (!(await scoringStep(env.DB, createD1RefStore(env.DB), NOW)).again) break;
        },
      ],
    ];
    for (const [label, act] of steps) {
      const before = await version();
      await act();
      expect(await version(), label).toBeGreaterThan(before);
    }
  });

  it('a failed batch bumps nothing', async () => {
    const before = await version();
    await expect(env.DB.batch([bumpScoresStmt(env.DB, 'wae-2027', NOW), env.DB.prepare('INSERT INTO nope VALUES (1)')])).rejects.toThrow();
    expect(await version()).toBe(before);
  });
});
