/**
 * 025 (quickstart §3, research R3): the live order. The contest is registered open after its uploads
 * closed, the scheduled freeze runs, `results advance` moves it to judging, and the import scores it
 * with the versions recorded at registration (not none: the freeze mustn't date before the opening).
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { runCommand as resultsCommand } from '../../../../scripts/results/commands.js';
import { versionsInForce } from '../../src/refdata/contest-policy.js';
import { readSource } from '../../src/rerun/source.js';
import { runImport } from '../../src/rerun/run.js';
import { registerContest } from '../client.js';
import { CONTEST, refStore, scrabble2026, sourceFiles } from './helpers.js';
import { runAllStages } from '../../src/refdata/country-stages.js';
import { addOverride } from '../../src/refdata/lists.js';
import ctyNewer from '../../../../packages/refdata/test/fixtures/cty-newer.dat?raw';

const at = (iso: string) => Date.parse(iso) / 1000;
const REGISTERED = at('2026-12-12T09:00:00Z');
const LATER = REGISTERED + 3600;

describe('re-running a contest registered after its uploads closed', () => {
  beforeEach(async () => {
    const store = refStore();
    const offline = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
    await runAllStages({ store, now: REGISTERED - 400 * 86_400, fetch: offline, cursor: null, text: ctyNewer, sourceUrl: 'import:cty-newer.dat' });
    for (const [list, call, group] of [
      ['members', 'G0TST', 'SWINDON'],
      ['members', 'M0KYB', 'SWINDON'],
      ['invited', 'G4AND', 'ANDOVER'],
    ] as const)
      await addOverride(store, { list, call, group, from: REGISTERED - 86_400, reason: 'test', author: 'test', now: REGISTERED - 86_400 });
    await registerContest(scrabble2026, 'open', REGISTERED);
  });

  it('keeps the versions recorded at registration through the freeze, and the import scores', async () => {
    await refStore().freezeStmt(LATER).run();
    const v = await versionsInForce(refStore(), CONTEST, LATER);
    expect(v.country).not.toBeNull();
    expect(Object.keys(v.lists).sort()).toEqual(['invited', 'members']);

    const adv = await resultsCommand({ db: env.DB, now: LATER, actor: 'test' }, ['advance', CONTEST, '--reason', 'Re-run 2026']);
    expect(adv.code, adv.text).toBe(0);
    expect((await env.DB.prepare('SELECT status FROM contests WHERE id = ?1').bind(CONTEST).first<{ status: string }>())?.status).toBe('judging');

    const r = await runImport(env.DB, refStore(), { contestId: CONTEST, source: await readSource(sourceFiles()), now: LATER, organiser: 'test', reason: 'r' });
    expect(r).toMatchObject({ ok: true, done: true });
    const year = await env.DB.prepare(
      "SELECT s.total FROM scores s JOIN players p ON p.id = s.player_id WHERE p.callsign = 'G0TST' AND s.board = 'year'",
    ).first<{ total: number }>();
    expect(year?.total).toBe(295);
  });

  it('leaves a contest opened before its close frozen at the close', async () => {
    const before = await env.DB.prepare('SELECT uploads_close_at FROM contest_refdata WHERE contest_id = ?1')
      .bind(CONTEST)
      .first<{ uploads_close_at: number }>();
    await env.DB.prepare('UPDATE contest_refdata_applied SET applied_at = ?2 WHERE contest_id = ?1')
      .bind(CONTEST, before!.uploads_close_at - 86_400)
      .run();
    await refStore().freezeStmt(LATER).run();
    expect((await env.DB.prepare('SELECT frozen_at FROM contest_refdata WHERE contest_id = ?1').bind(CONTEST).first<{ frozen_at: number }>())?.frozen_at).toBe(
      before!.uploads_close_at,
    );
  });
});
