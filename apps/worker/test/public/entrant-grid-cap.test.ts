/**
 * The progress grid's column cap: a main board counted once per contact (Scrabble: date, hour,
 * minute, band and mode) gives a column per contact, thousands of them, so the grid falls back to
 * one "worked" column rather than sending a table no browser can draw.
 */
import { beforeEach, expect, it } from 'vitest';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import scrabble from '../../../../contests/presets/scrabble-2026.json';
import { client, registerAs, registerContest, type Client } from '../client.js';
import { resetDb } from '../helpers.js';
import { finishAll, NOW, recordsOf, setupWae, upload } from '../scoring-helpers.js';
import { GRID_MAX_COLUMNS } from '../../src/public/entrant.js';

const to2027 = <T>(c: T, id: string): T => {
  const moved = JSON.parse(JSON.stringify(c).replaceAll('"2026-', '"2027-')) as T & { id: string; period: { uploadsCloseAt: string } };
  moved.id = id;
  moved.period.uploadsCloseAt = '2027-12-05T00:00:00Z';
  return moved;
};

let g: Client;

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
  await registerContest(to2027(scrabble, 'scrabble-test'), 'open');
  ({ c: g } = await registerAs('G4OED', { now: NOW }));
  const { importId } = await upload(g, recordsOf(g4oed1200));
  await finishAll(g, importId);
});

it('a board counted once per contact gets one worked column, not a column per contact', async () => {
  const r = await client({ now: NOW }).get('/contests/scrabble-test/entrants/G4OED');
  expect(r.status).toBe(200);
  const grid = r.json.grid;
  expect(grid.workedCount).toBeGreaterThan(GRID_MAX_COLUMNS);
  expect(grid.columns).toEqual([]);
  expect(grid.entities.length).toBe(grid.workedCount);
  expect(grid.entities.every((e: { done: boolean; worked: string[] }) => e.done && e.worked.length === 0)).toBe(true);
});

it('keeps the columns of a board with few combinations', async () => {
  const r = await g.get('/contests/wae-2027/entrants/G4OED');
  const cols = r.json.grid.columns as string[];
  expect(cols.length).toBeGreaterThan(1);
  expect(cols.length).toBeLessThanOrEqual(GRID_MAX_COLUMNS);
});
