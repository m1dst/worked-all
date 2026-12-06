/** 003 T028 (SC-002): a bad file never replaces the version in force; every refusal is recorded. */
import { env } from 'cloudflare:test';
import { fakeFetch } from '@sdarc/radio-kit/testing';
import { describe, expect, it } from 'vitest';
import { newerText, olderText, runUntilIdle, store, withVersion } from './country-helpers.js';
import { HOUR, JAN_15 } from './helpers.js';

const ok = (body: string) => ({ status: 200, body });

/** The newer file with its version marker moved into the first entity, so a cut-off tail keeps it. */
const markerFirst = (text: string, marker: string) =>
  text.replace(/,?=VER\d{8}/, '').replace('Y2,Y3,Y4,Y5,Y6,Y7,Y8,Y9;', `Y2,Y3,Y4,Y5,Y6,Y7,Y8,Y9,=${marker};`);
const blocks = (text: string) => text.split(/(?<=;)\n/);

const FAULTS: { name: string; response: Parameters<typeof fakeFetch>[0][number]; reason: string; seen?: string }[] = [
  { name: 'unreachable', response: new TypeError('network'), reason: 'unreachable' },
  { name: 'HTTP 500', response: { status: 500, body: 'oops' }, reason: 'http-error' },
  { name: 'truncated mid-record', response: ok(newerText.slice(0, newerText.lastIndexOf('Kosovo') + 20)), reason: 'parse-error', seen: 'VER20270115' },
  {
    name: 'truncated at a record boundary (tail missing)',
    response: ok(blocks(markerFirst(newerText, 'VER20270115')).slice(0, 8).join('\n') + '\n'),
    reason: 'entity-count-collapsed',
    seen: 'VER20270115',
  },
  { name: 'unparsable', response: ok(withVersion(newerText, 'VER20270115').replace('EU:   51.00', 'XX:   51.00')), reason: 'parse-error', seen: 'VER20270115' },
  { name: 'older version', response: ok(withVersion(olderText, 'VER20260101')), reason: 'not-newer', seen: 'VER20260101' },
  {
    name: 'too few prefixes',
    response: ok(newerText.replace(/DA,DB,DC,DD,DE,DF,DG,DH,DI,DJ,DK,DL,DM,DN,DO,DP,DQ,DR,\n\s*Y2,Y3,Y4,Y5,Y6,Y7,Y8,Y9;/, 'DL;')),
    reason: 'prefix-count-collapsed',
    seen: 'VER20270115',
  },
  { name: 'no version marker', response: ok(newerText.replace(/,=VER\d{8}/, '')), reason: 'parse-error' },
  { name: 'over 2 MB', response: ok(newerText + `# ${'x'.repeat(2_100_000)}\n`), reason: 'too-large' },
];

describe('country-file faults keep the version in force', () => {
  for (const f of FAULTS) {
    it(f.name, async () => {
      await runUntilIdle(JAN_15, fakeFetch([ok(olderText)]));
      await runUntilIdle(JAN_15 + 6 * HOUR, fakeFetch([f.response]));
      const s = store();
      expect((await s.latestVersion())?.id).toBe('2026-11-30');
      expect((await s.listVersions()).map((v) => v.id)).toEqual(['2026-11-30']);
      expect(await s.getStaging()).toBeNull();
      const refusals = await s.listRefusals();
      expect(refusals).toHaveLength(1);
      expect(refusals[0]).toMatchObject({ reason: f.reason, at: expect.any(Number) });
      if (f.seen) expect(refusals[0]!.seenMarker).toBe(f.seen);
      expect(refusals[0]!.detail.length).toBeLessThanOrEqual(300);
      // No file contents in the reason.
      expect(refusals[0]!.detail).not.toMatch(/Germany|DA,DB|Kosovo/);
    });
  }

  it('the same version again is up to date: no refusal, not a failure (season watch)', async () => {
    await runUntilIdle(JAN_15, fakeFetch([ok(olderText)]));
    await runUntilIdle(JAN_15 + 6 * HOUR, fakeFetch([ok(olderText)]));
    const s = store();
    expect((await s.latestVersion())?.id).toBe('2026-11-30');
    expect(await s.listRefusals()).toEqual([]);
    expect(await s.getStaging()).toBeNull();
    const state = await env.DB.prepare("SELECT last_status, failures FROM job_state WHERE job = 'country-check'").first<{
      last_status: string;
      failures: number;
    }>();
    expect(state).toEqual({ last_status: 'unchanged', failures: 0 });
  });

  it('collapsed entity count with an intact file structure', async () => {
    await runUntilIdle(JAN_15, fakeFetch([ok(olderText)]));
    const collapsed = blocks(markerFirst(newerText, 'VER20270201')).slice(0, 12).join('\n') + '\n';
    await runUntilIdle(JAN_15 + 6 * HOUR, fakeFetch([ok(collapsed)]));
    expect((await store().listRefusals())[0]).toMatchObject({ reason: 'entity-count-collapsed', seenMarker: 'VER20270201' });
    expect((await store().latestVersion())?.id).toBe('2026-11-30');
  });
});
