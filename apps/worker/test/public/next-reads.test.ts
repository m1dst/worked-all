/**
 * 2026-12-14: "What you need next" in a contest whose entity is the worked callsign with no list
 * (Scrabble) offers nothing, and reads no credits. Counting every credit by callsign read 161,000
 * rows a view on the live site and used up the day's database reads.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { nextFor } from '../../src/public/entrant.js';
import { readSource } from '../../src/rerun/source.js';
import { runImport } from '../../src/rerun/run.js';
import { countingDb } from '../helpers.js';
import { CONTEST, RERUN_NOW, refStore, scrabbleIn, sourceFiles } from '../rerun/helpers.js';

beforeEach(async () => {
  await scrabbleIn('judging');
  await runImport(env.DB, refStore(), { contestId: CONTEST, source: await readSource(sourceFiles()), now: RERUN_NOW, organiser: 'test', reason: 'r' });
});

describe('"What you need next" in a callsign contest', () => {
  it('offers nothing and reads no credits', async () => {
    const pid = (await env.DB.prepare("SELECT player_id AS id FROM entries WHERE contest_id = ?1 AND status = 'active' LIMIT 1")
      .bind(CONTEST)
      .first<{ id: number }>())!.id;
    const c = countingDb(env.DB);
    expect(await nextFor(c.db, refStore(), CONTEST, pid, RERUN_NOW + 3600)).toEqual({ items: [] });
    expect(c.heaviest(20).some((q) => /FROM credits/.test(q.sql))).toBe(false);
  });
});
