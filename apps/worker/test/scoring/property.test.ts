/**
 * 005 T035 (SC-002, master acceptance 4): incremental scoring equals a full rebuild. Random
 * contacts for 3 entrants go through the real Worker in random batch splits (1 to the batch size) and random
 * interleavings, are finished, and must equal `rebuildContest` byte for byte. WAE 2027, and the
 * Worked All Members preset (members-only entities, 17 boards) moved to 2027 so the same reference
 * data is in force. 011 adds a Bingo contest and the monthly per-period contest (SC-003).
 */
import { env } from 'cloudflare:test';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import wam2022 from '../../../../contests/presets/wam-2022.json';
import { bingo2027, monthly2027 } from '../bingo-helpers.js';
import { client, registerContest, type Client } from '../client.js';
import { NOW, setupWae, token } from '../scoring-helpers.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { compareResults, rebuildContest, storedContest } from '../../src/scoring/rebuild.js';
import { RECORDS_PER_BATCH } from '../../src/scoring/limits.js';

const ENTRANTS = ['G4OED', 'M1DST', 'G4ABC'];
const MEMBERS = ['G4MAA', 'G4MBB', 'M0MCC', 'G3MDD', '2E0MEE', 'G4MFF'];
const OTHERS = ['DL1AA', 'F5BB', 'EA4CC', 'I2DD', 'K1EE', 'G0ZZ'];
const BANDS = ['20m', '40m', '2m', '70cm'];
const MODES = ['SSB', 'CW', 'FM', 'FT8'];
const clients = new Map<string, Client>();

async function setup() {
  await setupWae([...ENTRANTS, ...MEMBERS]);
  const wam = { ...wam2022, id: 'wam-test', period: { start: '2027-01-01T00:00:00Z', end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' } };
  await registerContest(wam, 'open');
  // 011 (T014): a Bingo contest (cards from the stored seed) and a per-period contest.
  await registerContest(bingo2027, 'open');
  await registerContest(monthly2027, 'open');
  for (const call of ENTRANTS) {
    const c = client({ now: NOW });
    const r = await c.post('/auth/register', { callsign: call });
    if (r.status !== 201) throw new Error(`register ${call}`);
    clients.set(call, c);
  }
}

const contact = fc.record({
  call: fc.constantFrom(...MEMBERS, ...OTHERS),
  day: fc.integer({ min: 0, max: 330 }),
  minute: fc.integer({ min: 0, max: 3 }),
  band: fc.constantFrom(...BANDS),
  mode: fc.constantFrom(...MODES),
});
const log = fc.array(contact, { minLength: 0, maxLength: 30 });

function record(x: { call: string; day: number; minute: number; band: string; mode: string }) {
  const d = new Date(Date.UTC(2027, 0, 1 + x.day, 12, x.minute));
  const p2 = (n: number) => String(n).padStart(2, '0');
  return {
    call: x.call,
    date: `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}`,
    time: `${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}00`,
    band: x.band,
    mode: x.mode,
  };
}

async function clear() {
  await env.DB.batch(
    ['import_finishes', 'import_batches', 'imports', 'contact_exclusions', 'contacts', 'credits', 'scores', 'scoring_jobs', 'usage_daily', 'rate_limits'].map(
      (t) => env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
}

describe('incremental equals rebuild (property)', () => {
  it('for any contacts, batch splits and interleavings', async () => {
    await setup(); // the shared set-up runs once; each run clears only the scoring tables
    await fc.assert(
      fc.asyncProperty(
        fc.tuple(log, log, log),
        fc.tuple(fc.integer({ min: 1, max: RECORDS_PER_BATCH }), fc.integer({ min: 1, max: 12 }), fc.integer({ min: 1, max: 5 })),
        fc.array(fc.nat(), { minLength: 60, maxLength: 60 }),
        async (logs, sizes, keys) => {
          await clear();
          // Every entrant's batches, then a random interleaving of all of them.
          const sends: { call: string; token: string; i: number; n: number; records: unknown[] }[] = [];
          ENTRANTS.forEach((call, e) => {
            const recs = logs[e]!.map(record);
            const size = sizes[e]!;
            const n = Math.max(1, Math.ceil(recs.length / size));
            const t = token();
            for (let i = 0; i < n; i++) sends.push({ call, token: t, i, n, records: recs.slice(i * size, (i + 1) * size) });
          });
          const order = sends.map((s, i) => ({ s, k: keys[i % keys.length]! + i / 1000 })).sort((a, b) => a.k - b.k);
          const completed = new Map<string, string>();
          for (const { s } of order) {
            const r = await clients.get(s.call)!.post('/imports', { importToken: s.token, batchIndex: s.i, batchCount: s.n, records: s.records });
            expect(r.status).toBe(200);
            if (r.json.import.status === 'completed') completed.set(s.call, r.json.import.id);
          }
          for (const [call, id] of completed) {
            const c = clients.get(call)!;
            for (let k = 0; k < 5; k++) {
              const f = await c.post(`/imports/${id}/finish`, {});
              expect(f.status).toBe(200);
              if (!f.json.pending?.length) break;
            }
          }
          for (const contest of ['wae-2027', 'wam-test', 'bingo-2027', 'monthly-2027']) {
            const rebuilt = await rebuildContest(env.DB, createD1RefStore(env.DB), contest, NOW);
            expect(compareResults(await storedContest(env.DB, contest), rebuilt)).toEqual([]);
          }
        },
      ),
      { numRuns: 200 },
    );
  }, 600_000);
});
