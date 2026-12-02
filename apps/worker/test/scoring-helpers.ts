/** Shared set-up for the 005 Worker tests: synthetic country file, WAE 2027, uploads and a from-scratch rebuild. */
import { env } from 'cloudflare:test';
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import type { QsoInput } from '@sdarc/radio-kit/ham';
import { expect } from 'vitest';
import wae2027 from '../../../contests/presets/wae-2027.json';
import ctyNewer from '../../../packages/refdata/test/fixtures/cty-newer.dat?raw';
import { entrantContextFor } from '../src/entries/service.js';
import { runAllStages } from '../src/refdata/country-stages.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { compiledFor } from '../src/scoring/contest-cache.js';
import { CONTACT_COLUMNS, engineQsoOf, type ContactRow } from '../src/scoring/contacts.js';
import { reduceAll } from '../src/scoring/finish.js';
import { RECORDS_PER_BATCH } from '../src/scoring/limits.js';
import { mapForContest } from '../src/scoring/map-batch.js';
import { mergeWinners, type Winners } from '../src/scoring/winners.js';
import { DAY, loadLists, registerContest, T0, type Client } from './client.js';

export { wae2027 };
/** After WAE 2027 ends (1 Dec) and before its uploads close (5 Dec): every 2027 contact is in the past. */
export const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
export const BATCH = RECORDS_PER_BATCH;

const noFetch = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;

/** Applies the synthetic country file, puts `members` on the members list and opens WAE 2027. */
export async function setupWae(members: string[], opts: { invited?: { value: string; group: string }[] } = {}): Promise<void> {
  const r = await runAllStages({
    store: createD1RefStore(env.DB),
    now: T0 - 40 * DAY,
    fetch: noFetch,
    cursor: null,
    text: ctyNewer,
    sourceUrl: 'import:cty-newer.dat',
  });
  if (r.at(-1)?.outcome !== 'applied') throw new Error(`country import: ${JSON.stringify(r.at(-1))}`);
  await loadLists({ members, ...(opts.invited ? { invited: opts.invited } : {}) });
  await registerContest(wae2027, 'open');
}

export function recordsOf(adif: string): QsoInput[] {
  return parseAdif(adif).records.map((r) => recordToQsoInput(r));
}

export const playerId = async (callsign: string) =>
  (await env.DB.prepare('SELECT id FROM players WHERE callsign = ?1').bind(callsign).first<{ id: number }>())!.id;

let tokens = 0;
export const token = () => `test-${String(++tokens).padStart(6, '0')}`;

/** Sends `records` as one import in batches; returns every response (throws on a non-200). */
export async function upload(
  c: Client,
  records: unknown[],
  opts: { mode?: 'merge' | 'replace'; replaceContests?: string[]; importToken?: string; batchSize?: number; order?: number[] } = {},
) {
  const size = opts.batchSize ?? BATCH;
  const importToken = opts.importToken ?? token();
  const batchCount = Math.max(1, Math.ceil(records.length / size));
  const order = opts.order ?? [...Array(batchCount).keys()];
  const responses = [];
  for (const i of order) {
    const r = await c.post('/imports', {
      importToken,
      batchIndex: i,
      batchCount,
      mode: opts.mode ?? 'merge',
      ...(opts.replaceContests ? { replaceContests: opts.replaceContests } : {}),
      records: records.slice(i * size, (i + 1) * size),
    });
    if (r.status !== 200) throw new Error(`batch ${i}: ${r.status} ${JSON.stringify(r.json)}`);
    responses.push(r.json);
  }
  return { importId: responses.at(-1).import.id as string, responses, importToken };
}

/** Finishes every pending contest of an import; returns the finish responses. */
export async function finishAll(c: Client, importId: string) {
  const out = [];
  for (let i = 0; i < 25; i++) {
    const r = await c.post(`/imports/${importId}/finish`, {});
    if (r.status !== 200) throw new Error(`finish: ${r.status} ${JSON.stringify(r.json)}`);
    if (!r.json.contest) break;
    out.push(r.json);
    if (!r.json.pending.length) break;
  }
  return out;
}

/** The winners and scores a full rebuild gives for an entrant's contest, from the stored contacts. */
export async function rebuild(contestId: string, pid: number, now = NOW) {
  const sc = (await compiledFor(createD1RefStore(env.DB), env.DB, contestId, now))!;
  const entrant = (await entrantContextFor(env.DB, contestId, pid, now))!;
  const rows = (await env.DB.prepare(`SELECT ${CONTACT_COLUMNS} FROM contacts WHERE player_id = ?1`).bind(pid).all<ContactRow>()).results;
  const excluded = new Set(
    (
      await env.DB.prepare('SELECT fingerprint FROM contact_exclusions WHERE player_id = ?1 AND contest_id = ?2')
        .bind(pid, contestId)
        .all<{ fingerprint: string }>()
    ).results.map((r) => r.fingerprint),
  );
  const winners: Winners = mergeWinners(
    new Map(),
    mapForContest(
      sc.cc,
      rows.map((r) => engineQsoOf(r, contestId)),
      entrant,
      excluded,
    ),
  );
  return { winners, ...reduceAll(sc, winners, entrant) };
}

/** Asserts the stored credits and scores equal a full rebuild. */
export async function expectRebuildEqual(contestId: string, pid: number, now = NOW) {
  const want = await rebuild(contestId, pid, now);
  const credits = (
    await env.DB.prepare('SELECT board, key, fingerprint FROM credits WHERE contest_id = ?1 AND player_id = ?2 ORDER BY board, key').bind(contestId, pid).all()
  ).results;
  expect(credits).toEqual(
    [...want.winners.values()]
      .map((w) => ({ board: w.board, key: w.key, fingerprint: w.fingerprint }))
      .sort((a, b) => (a.board + '|' + a.key < b.board + '|' + b.key ? -1 : 1)),
  );
  const scores = Object.fromEntries(
    (
      await env.DB.prepare('SELECT board, total FROM scores WHERE contest_id = ?1 AND player_id = ?2')
        .bind(contestId, pid)
        .all<{ board: string; total: number }>()
    ).results.map((r) => [r.board, r.total]),
  );
  expect(scores).toEqual(want.score);
  return want;
}
