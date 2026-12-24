/**
 * 040 T047 (FR-009a, research R6): the first scheduled run after the deploy re-scores every contest
 * still being scored, once, and says so in each contest's public changelog.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import wae2025 from '../../../contests/presets/wae-2025.json';
import wac2015 from '../../../contests/presets/wac-2015.json';
import was2023 from '../../../contests/presets/was-2023.json';
import g4oed1200 from './fixtures/logs/g4oed-1200.adi?raw';
import { ALIAS_LISTS_SETTING, ALIAS_LISTS_TEXT, queueAliasListRescore } from '../src/scoring/alias-lists-040.js';
import { scoringStep } from '../src/scoring/scheduled.js';
import { registerAs, registerContest } from './client.js';
import { resetDb } from './helpers.js';
import { finishAll, NOW, playerId, recordsOf, setupWae, upload } from './scoring-helpers.js';

const db = () => env.DB;
const rows = async (sql: string) => (await db().prepare(sql).all<Record<string, unknown>>()).results;

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']); // wae-2027, open
  await registerContest(wae2025, 'closed');
  await registerContest(wac2015, 'draft');
  await registerContest(was2023, 'closed');
  await db().prepare("UPDATE contests SET status = 'final' WHERE id = ?1").bind(wae2025.id).run();
  await db().prepare("UPDATE contests SET status = 'judging' WHERE id = ?1").bind(was2023.id).run();
  await db().prepare('DELETE FROM changelog_entries').run();
  await db().prepare('DELETE FROM rescore_requests').run();
  // resetDb marks the one-off done, as production is after the deploy; these tests run it.
  await db().prepare('DELETE FROM settings WHERE key = ?1').bind(ALIAS_LISTS_SETTING).run();
});

describe('queueAliasListRescore', () => {
  it('queues a list re-score and a changelog entry for each open, closed or judging contest, once', async () => {
    expect(await queueAliasListRescore(db(), NOW)).toBe(2);
    const live = ['wae-2027', was2023.id].sort();
    expect(await rows('SELECT contest_id, at, kind, text, detail_json FROM changelog_entries ORDER BY contest_id')).toEqual(
      live.map((id) => ({ contest_id: id, at: NOW, kind: 'list', text: ALIAS_LISTS_TEXT, detail_json: '{"version":"aliases@040"}' })),
    );
    expect(await rows('SELECT contest_id, kind, detail_json, created_at, done_at FROM rescore_requests ORDER BY contest_id')).toEqual(
      live.map((id) => ({ contest_id: id, kind: 'list', detail_json: '{"list":"aliases","revision":"040"}', created_at: NOW, done_at: null })),
    );
    expect(await db().prepare('SELECT 1 AS n FROM settings WHERE key = ?1').bind(ALIAS_LISTS_SETTING).first()).toEqual({ n: 1 });

    // Run again: nothing more.
    expect(await queueAliasListRescore(db(), NOW + 300)).toBe(0);
    expect(await rows('SELECT id FROM changelog_entries')).toHaveLength(2);
    expect(await rows('SELECT id FROM rescore_requests')).toHaveLength(2);
  });

  it('with the setting present it writes nothing', async () => {
    await db().prepare("INSERT INTO settings (key, value_json, updated_at) VALUES (?1, '{}', 0)").bind(ALIAS_LISTS_SETTING).run();
    expect(await queueAliasListRescore(db(), NOW)).toBe(0);
    expect(await rows('SELECT id FROM changelog_entries')).toEqual([]);
    expect(await rows('SELECT id FROM rescore_requests')).toEqual([]);
  });

  it('draining the request adds the count of changed totals to the changelog entry', async () => {
    const { c } = await registerAs('G4OED', { now: NOW });
    const gid = await playerId('G4OED');
    const { importId } = await upload(c, recordsOf(g4oed1200));
    await finishAll(c, importId);
    for (let i = 0; i < 200; i++) if (!(await scoringStep(db(), NOW)).again) break;
    // Make the stored total wrong so the re-score changes it.
    await db().prepare("UPDATE scores SET total = total + 5 WHERE player_id = ?1 AND board = 'overall'").bind(gid).run();

    // Only WAE 2027 has a country file in this set-up; a real judging contest always has one.
    await db().prepare("UPDATE contests SET status = 'final' WHERE id = ?1").bind(was2023.id).run();
    await queueAliasListRescore(db(), NOW);
    for (let i = 0; i < 200; i++) if (!(await scoringStep(db(), NOW)).again) break;
    expect(await rows("SELECT done_at FROM rescore_requests WHERE contest_id = 'wae-2027'")).toEqual([{ done_at: NOW }]);
    const entry = (await db()
      .prepare("SELECT text, detail_json FROM changelog_entries WHERE contest_id = 'wae-2027'")
      .first<{ text: string; detail_json: string }>())!;
    expect(entry.text).toBe(`${ALIAS_LISTS_TEXT} 1 entrant's total changed.`);
    expect(JSON.parse(entry.detail_json)).toEqual({ version: 'aliases@040', entrantsChanged: 1 });
  });
});
