/**
 * 003 T064 (SC-004, FR-032): a contest scored, updated (country file and list) while open, closed,
 * and rebuilt from its recorded versions gives byte-identical results, however much the reference
 * data changes afterwards.
 */
import { env } from 'cloudflare:test';
import type { Contest, RefData } from '@worked-all/rules-engine';
import { describe, expect, it } from 'vitest';
import wae2027 from '../../../contests/presets/wae-2027.json';
import ctyTest from '../../../contests/presets/__fixtures__/_shared/cty-test.dat?raw';
import entrantsJson from '../../../contests/presets/__fixtures__/wae-2027/entrants.json?raw';
import logDL9XX from '../../../contests/presets/__fixtures__/wae-2027/log-DL9XX.adi?raw';
import logG0TST from '../../../contests/presets/__fixtures__/wae-2027/log-G0TST.adi?raw';
import logG4AND from '../../../contests/presets/__fixtures__/wae-2027/log-G4AND.adi?raw';
import expectedJson from '../../../contests/presets/__fixtures__/wae-2027/expected.json?raw';
import { entrant, fullResults, logFromAdif } from '../../../packages/rules-engine/test/helpers/pipeline.js';
import { refDataFor, registerContest, versionsInForce } from '../src/refdata/contest-policy.js';
import { runAllStages } from '../src/refdata/country-stages.js';
import { importList } from '../src/refdata/invited.js';
import { runRefdataJobs, type JobHandlers } from '../src/refdata/jobs.js';
import { addOverride } from '../src/refdata/lists.js';
import { syncFromText } from '../src/refdata/sync-job.js';
import { store } from './country-helpers.js';

const contest = wae2027 as unknown as Contest;
const T0 = Date.UTC(2027, 0, 10) / 1000;
const MID = Date.UTC(2027, 5, 1) / 1000;
const CLOSE = Date.UTC(2027, 11, 5) / 1000;
const LATER = Date.UTC(2028, 1, 1) / 1000;
const idle = Object.fromEntries(
  ['country-stage', 'country-check', 'members-sync', 'invited-sync', 'prune', 'scoring', 'snapshot'].map((j) => [
    j,
    async () => ({ outcome: 'ok', counts: {} }),
  ]),
) as unknown as JobHandlers;
const noFetch = (() => Promise.reject(new Error('no network in this test'))) as unknown as typeof fetch;
const version = (text: string, marker: string) => text.replace(/=VER\d{8}/, `=${marker}`);

/** Scores the WAE 2027 fixture with the given reference data; returns the canonical JSON of every result. */
function score(ref: RefData): string {
  const entrants = (JSON.parse(entrantsJson) as Array<{ callsign: string; group?: string }>).map((e) => entrant(e.callsign, e));
  const texts: Record<string, string> = { DL9XX: logDL9XX, G0TST: logG0TST, G4AND: logG4AND };
  const logs = new Map(entrants.map((e) => [e.entrantId, texts[e.callsign] ? logFromAdif(texts[e.callsign]!, e) : []]));
  return JSON.stringify(fullResults({ contest, entrants, logs, ref }));
}

async function importCountry(text: string, now: number, name: string) {
  const r = await runAllStages({ store: store(), now, fetch: noFetch, cursor: null, text, sourceUrl: `import:${name}` });
  expect(r.at(-1)?.outcome).toBe('applied');
}

describe('reproducible results (SC-004)', () => {
  it('rebuilds a closed contest byte for byte from its recorded versions', async () => {
    // Open: the first country file, members and an invited club.
    await importCountry(ctyTest, T0, 'cty-test.dat');
    await syncFromText(store(), { list: 'members', source: 'members-csv' }, { text: 'Callsign\nG0TST\nM0KYB\n', column: 'Callsign', now: T0 });
    await importList(store(), { list: 'invited', group: 'ANDOVER', text: 'G4AND\n', reason: 'Andover list', author: 'o', now: T0 });
    await registerContest(store(), { contest, status: 'open', now: T0 });
    const atOpen = score(await refDataFor(store(), contest.id, T0));

    // While open: a newer country file and a members change, both applied to the contest.
    await importCountry(version(ctyTest, 'VER20270601').replace('51.00:', '51.05:'), MID, 'cty-2027-06-01.dat');
    await addOverride(store(), { list: 'members', call: 'M7NEW', from: MID, reason: 'joined in June', author: 'o', now: MID });
    const s = store();
    expect(await versionsInForce(s, contest.id, MID)).toMatchObject({ country: '2027-06-01', lists: { members: 'members@2', invited: 'invited@1' } });

    // Uploads close; the scheduled job freezes the contest's reference data.
    await runRefdataJobs({ ...env }, CLOSE + 3_600, { jobs: idle });
    expect((await s.getPolicy(contest.id))?.frozenAt).toBe(CLOSE);
    const atClose = score(await refDataFor(s, contest.id, CLOSE));

    // After close: a country file that moves France to Asia, and members leaving.
    await importCountry(version(ctyTest, 'VER20280115').replace(/^(\s+)F;/m, '$1F{AS};'), LATER - 86_400, 'cty-2028-01-15.dat');
    await syncFromText(s, { list: 'members', source: 'members-csv' }, { text: 'Callsign\nG0TST\nM0KYB\nM7NEW\nG0ZZZ\n', column: 'Callsign', now: LATER });

    // The closed contest rebuilds exactly as it stood at close, now and on every later rebuild.
    expect(await versionsInForce(s, contest.id, LATER)).toMatchObject({ country: '2027-06-01', lists: { members: 'members@2', invited: 'invited@1' } });
    const rebuilt = score(await refDataFor(s, contest.id, LATER));
    expect(rebuilt).toBe(atClose);
    expect(score(await refDataFor(s, contest.id, LATER + 365 * 86_400))).toBe(atClose);

    // The later file really would change results (so the test proves something), and the results
    // at close match the hand-computed fixture expectations (the updates during the contest
    // changed nothing that counts).
    const withLatest = score({
      ...(await refDataFor(s, contest.id, LATER)),
      countryTable: (await refDataFor(await reopened(), 'wae-latest', LATER)).countryTable,
      countryVersion: '2028-01-15',
    });
    expect(withLatest).not.toBe(atClose);
    expect(atClose).toBe(atOpen);
    expect(JSON.parse(atClose)).toEqual(JSON.parse(expectedJson));
  });
});

/** A contest opened after the last update, to obtain the latest country table through the same path. */
async function reopened() {
  const s = store();
  await registerContest(s, {
    contest: { ...contest, id: 'wae-latest', period: { ...contest.period, uploadsCloseAt: '2029-01-01T00:00:00Z' } },
    status: 'open',
    now: LATER,
  });
  return s;
}
