/**
 * 034 T018 (SC-001, SC-004): Scrabble 2026's period detail from the members' real logs, imported
 * into a fresh local D1 and finalised as a contest scored before 034 (no detail stored). Then
 * `results detail --apply` fills every month table; each entrant's month matches a recount from the
 * stored credits, and no total, place, award or certificate changes.
 *
 * The data is private and never committed; the test is skipped unless it exists locally, with the
 * real AD1C country file in .cache/cty.dat. It prints only counts.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openD1, wranglerRunner } from '@sdarc/radio-kit/ops';
import { boardDetail, type CandidateCredit, type Contest } from '@worked-all/rules-engine';
import { afterAll, describe, expect, it } from 'vitest';
import { runAllStages } from '../../apps/worker/src/refdata/country-stages.js';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { addOverride } from '../../apps/worker/src/refdata/lists.js';
import { finalise } from '../../apps/worker/src/results/finalise.js';
import { readSource } from '../../apps/worker/src/rerun/source.js';
import { runImport } from '../../apps/worker/src/rerun/run.js';
import { runCommand } from '../refdata/commands.js';
import { runCommand as results } from '../results/commands.js';

const DIR = 'data/private/scrabble-2026';
const CTY = '.cache/cty.dat';
const available = existsSync(join(DIR, 'entrants.json')) && existsSync(CTY);

const CONFIG = 'apps/worker/wrangler.test.jsonc';
const DB = 'worked-all-test';
const at = (iso: string) => Date.parse(iso) / 1000;
const SETUP_AT = at('2025-12-01T12:00:00Z');
const RERUN_NOW = at('2026-12-11T12:00:00Z');
const CONTEST = 'scrabble-2026';

describe.skipIf(!available)('real data: Scrabble 2026 month detail by the backfill', () => {
  const root = mkdtempSync(join(tmpdir(), 'wa-detail-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('fills all 20 entrants × 11 months to match a recount, changing no result', async () => {
    const migrated = await wranglerRunner(['d1', 'migrations', 'apply', DB, '--local', '--persist-to', root, '-c', CONFIG]);
    expect(migrated.code, migrated.stderr).toBe(0);
    const { db, dispose } = await openD1({ configPath: CONFIG, binding: 'DB', remote: false, persistTo: join(root, 'v3') });
    try {
      const store = createD1RefStore(db);
      const offline = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
      const stages = await runAllStages({
        store,
        now: SETUP_AT - 40 * 86_400,
        fetch: offline,
        cursor: null,
        text: readFileSync(CTY, 'utf8'),
        sourceUrl: 'import:cty.dat',
      });
      expect(stages.at(-1)?.outcome).toBe('applied');
      const members = JSON.parse(readFileSync(join(DIR, 'lists/members.json'), 'utf8')) as { entries: { value: string; group?: string }[] };
      for (const m of members.entries)
        await addOverride(store, {
          list: 'members',
          call: m.value,
          ...(m.group ? { group: m.group } : {}),
          from: SETUP_AT - 86_400,
          reason: 'test',
          author: 'test',
          now: SETUP_AT,
        });
      const rules = readFileSync('contests/presets/scrabble-2026.json', 'utf8');
      const reg = await runCommand({ store, now: SETUP_AT, actor: 'test', fetch: offline, readFile: async () => rules }, [
        'contest',
        'register',
        'contest.json',
        '--status',
        'open',
        '--reason',
        'test',
      ]);
      expect(reg.code, reg.text).toBe(0);
      await db.prepare("UPDATE contests SET status = 'judging' WHERE id = ?1").bind(CONTEST).run();
      const logs = Object.fromEntries(
        readdirSync(DIR)
          .filter((f) => /^log-.+\.adi$/i.test(f))
          .map((f) => [f, readFileSync(join(DIR, f), 'utf8')]),
      );
      const imported = await runImport(db, store, {
        contestId: CONTEST,
        source: await readSource({ entrants: readFileSync(join(DIR, 'entrants.json'), 'utf8'), logs }),
        now: RERUN_NOW,
        organiser: 'test',
        reason: 'test',
        budget: 10_000_000,
      });
      expect(imported.done).toBe(true);
      await finalise(db, { contestId: CONTEST, actor: 'test', reason: 'test', now: RERUN_NOW + 3600 });
      // As finalised before 034: no detail anywhere.
      await db.batch([
        db.prepare('UPDATE scores SET detail_json = NULL WHERE contest_id = ?1').bind(CONTEST),
        db.prepare('UPDATE result_rows SET detail_json = NULL WHERE contest_id = ?1').bind(CONTEST),
      ]);

      const results_ = async () =>
        JSON.stringify([
          (await db.prepare('SELECT board, player_id, total FROM scores WHERE contest_id = ?1 ORDER BY 1, 2').bind(CONTEST).all()).results,
          (await db.prepare('SELECT revision, board, player_id, rank, total FROM result_rows WHERE contest_id = ?1 ORDER BY 1, 2, 3').bind(CONTEST).all())
            .results,
          (await db.prepare('SELECT * FROM award_results WHERE contest_id = ?1 ORDER BY revision, award_id, place, seq').bind(CONTEST).all()).results,
          (await db.prepare('SELECT * FROM certificates WHERE contest_id = ?1 ORDER BY ref').bind(CONTEST).all()).results,
          (await db.prepare('SELECT * FROM result_revisions WHERE contest_id = ?1').bind(CONTEST).all()).results,
        ]);
      const before = await results_();
      const r = await results({ db, now: RERUN_NOW + 7200, actor: 'test' }, ['detail', CONTEST, '--apply', '--reason', 'test']);
      expect(r.code, r.text).toBe(0);
      expect(await results_()).toBe(before);

      // Recount from the credits, entrant by entrant.
      const contest = JSON.parse(rules) as Contest;
      const credits = (
        await db
          .prepare('SELECT player_id, board, key, fingerprint, qso_at, call, points, multiplier_label FROM credits WHERE contest_id = ?1')
          .bind(CONTEST)
          .all<{
            player_id: number;
            board: string;
            key: string;
            fingerprint: string;
            qso_at: number;
            call: string;
            points: number;
            multiplier_label: string | null;
          }>()
      ).results;
      const byPlayer = new Map<number, CandidateCredit[]>();
      for (const c of credits) {
        const x: CandidateCredit = { board: c.board, key: c.key, qsoAt: c.qso_at, fingerprint: c.fingerprint, call: c.call, points: c.points, dims: {} };
        if (c.multiplier_label !== null) x.multiplierLabel = c.multiplier_label;
        (byPlayer.get(c.player_id) ?? byPlayer.set(c.player_id, []).get(c.player_id)!).push(x);
      }
      const rows = (
        await db
          .prepare(
            `SELECT s.player_id, s.board, s.detail_json AS live, r.detail_json AS frozen FROM scores s
               JOIN result_rows r ON r.contest_id = s.contest_id AND r.board = s.board AND r.player_id = s.player_id
              WHERE s.contest_id = ?1 AND s.board <> 'year'`,
          )
          .bind(CONTEST)
          .all<{ player_id: number; board: string; live: string | null; frozen: string | null }>()
      ).results;
      const players = new Set(rows.map((x) => x.player_id));
      const months = new Set(rows.map((x) => x.board));
      for (const x of rows) {
        const want = boardDetail(contest, x.board, byPlayer.get(x.player_id) ?? []);
        expect(JSON.parse(x.live!), `${x.player_id}|${x.board}`).toEqual(want);
        expect(x.frozen, `${x.player_id}|${x.board}`).toBe(x.live);
      }
      console.log(`Scrabble 2026 detail: ${rows.length} month rows filled for ${players.size} entrants across ${months.size} months; results unchanged.`);
      expect(players.size).toBe(20);
      expect(months.size).toBe(11);
    } finally {
      await dispose();
    }
  }, 900_000);
});
