/** 003 T048: invited clubs, by import or by their own published sheet (US3; FR-017). */
import { env } from 'cloudflare:test';
import { fakeFetch } from '@sdarc/radio-kit/testing';
import { describe, expect, it } from 'vitest';
import { runRefdataJobs } from '../src/refdata/jobs.js';
import { importList, listOverlap } from '../src/refdata/invited.js';
import { JOBS } from '../src/refdata/registry.js';
import { DAY, HOUR, JAN_15 } from './helpers.js';
import { csv, runSync, sheet, store } from './members-helpers.js';

const ORG = 'organiser@club';

describe('invited clubs', () => {
  it('imports a club’s list as plain lines, tagging each callsign with the club and reporting invalid ones (scenario 1)', async () => {
    const r = await importList(store(), {
      list: 'invited',
      group: 'andover',
      text: 'M0AND\n2E0XYZ/P\n\nMOIEP\nG4ABC\n',
      reason: 'List from Andover ARC',
      author: ORG,
      now: JAN_15,
    });
    expect(r.outcome).toBe('applied');
    const s = store();
    expect((await s.openPeriods('invited')).map((p) => [p.value, p.grp])).toEqual([
      ['2E0XYZ', 'ANDOVER'],
      ['G4ABC', 'ANDOVER'],
      ['M0AND', 'ANDOVER'],
    ]);
    const run = (await s.syncRuns('invited'))[0]!;
    expect(run).toMatchObject({ source: 'import', rejected: 1, normalised: 1 });
    expect(JSON.parse(run.reportJson!).rejected).toEqual([{ row: 4, value: 'MOIEP', reason: 'invalid-callsign' }]);
    expect((await s.audit())[0]).toMatchObject({ action: 'list.import', actor: ORG, target: 'invited/ANDOVER', reason: 'List from Andover ARC' });
  });

  it('imports a CSV with a callsign column, and a re-import replaces only that club', async () => {
    await importList(store(), {
      list: 'invited',
      group: 'SWINDON',
      text: 'Name,Callsign\nA,G4SWA\nB,G4SWB\n',
      reason: 'Swindon list',
      author: ORG,
      now: JAN_15,
    });
    await importList(store(), { list: 'invited', group: 'ANDOVER', text: 'M0ANA\nM0ANB\n', reason: 'Andover list', author: ORG, now: JAN_15 });
    await importList(store(), {
      list: 'invited',
      group: 'SWINDON',
      text: 'Name,Callsign\nA,G4SWA\nB,G4SWB\nC,G4SWC\n',
      reason: 'Swindon update',
      author: ORG,
      now: JAN_15 + DAY,
    });
    expect((await store().openPeriods('invited')).map((p) => `${p.grp}:${p.value}`).sort()).toEqual([
      'ANDOVER:M0ANA',
      'ANDOVER:M0ANB',
      'SWINDON:G4SWA',
      'SWINDON:G4SWB',
      'SWINDON:G4SWC',
    ]);
  });

  it('refuses a bad group name and a missing reason', async () => {
    await expect(
      importList(store(), { list: 'invited', group: 'Swindon <ARC>', text: 'G4SWA\n', reason: 'x', author: ORG, now: JAN_15 }),
    ).rejects.toMatchObject({ code: 'REFDATA_INVALID' });
    await expect(importList(store(), { list: 'invited', group: 'SWINDON', text: 'G4SWA\n', reason: '', author: ORG, now: JAN_15 })).rejects.toMatchObject({
      code: 'REFDATA_INVALID',
    });
  });

  it('syncs clubs that publish a sheet, one club per scheduled run', async () => {
    const s = store();
    await s.batch([
      s.jobStateStmt({ job: 'country-check', nextRunAt: JAN_15 + 1e6, lastRunAt: 0, lastStatus: 'ok' }),
      s.jobStateStmt({ job: 'prune', nextRunAt: JAN_15 + 1e6, lastRunAt: 0, lastStatus: 'ok' }),
    ]);
    const cfg = {
      ...env,
      INVITED_CSV_URLS: JSON.stringify({ SWINDON: 'https://swindon.example.test/list.csv', ANDOVER: 'https://andover.example.test/list.csv' }),
    };
    const f = fakeFetch([csv(sheet(['M0ANA', 'M0ANB'])), csv(sheet(['G4SWA', 'G4SWB']))]);
    const r1 = await runRefdataJobs(cfg, JAN_15, { fetch: f, jobs: JOBS });
    const r2 = await runRefdataJobs(cfg, JAN_15 + HOUR, { fetch: f, jobs: JOBS });
    const r3 = await runRefdataJobs(cfg, JAN_15 + 2 * HOUR, { fetch: f, jobs: JOBS });
    expect([r1.job, r2.job, r3.job]).toEqual(['invited-sync', 'invited-sync', 'none']);
    expect(f.calls.map((c) => new URL(c.url).hostname)).toEqual(['andover.example.test', 'swindon.example.test']);
    expect((await s.openPeriods('invited')).map((p) => `${p.grp}:${p.value}`).sort()).toEqual([
      'ANDOVER:M0ANA',
      'ANDOVER:M0ANB',
      'SWINDON:G4SWA',
      'SWINDON:G4SWB',
    ]);
    expect((await s.syncRuns('invited')).map((r) => r.source).sort()).toEqual(['invited-csv:ANDOVER', 'invited-csv:SWINDON']);
  });

  it('reports callsigns on both members and invited lists (scenario 2)', async () => {
    await runSync(JAN_15, csv(sheet(['G0AAA', 'G4SWA'])));
    await importList(store(), { list: 'invited', group: 'SWINDON', text: 'G4SWA\nG4SWB\n', reason: 'Swindon list', author: ORG, now: JAN_15 });
    expect(await listOverlap(store())).toEqual([{ value: 'G4SWA', groups: ['SWINDON'] }]);
  });
});
