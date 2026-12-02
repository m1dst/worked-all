/** 003 T029: several versions between checks, and an update nothing uses (edge cases). */
import { fakeFetch } from '@sdarc/radio-kit/testing';
import { describe, expect, it } from 'vitest';
import { newerText, olderText, openContest, runUntilIdle, store, withVersion } from './country-helpers.js';
import { HOUR, JAN_15 } from './helpers.js';

const ok = (body: string) => ({ status: 200, body });

describe('country-file version sequences', () => {
  it('applies the latest when a version was missed, and records every version it saw', async () => {
    await runUntilIdle(JAN_15, fakeFetch([ok(olderText)]));
    await openContest('wae', JAN_15);
    // 2027-01-15 was published and replaced before the next check; the site only ever sees 2027-02-01.
    await runUntilIdle(JAN_15 + 6 * HOUR, fakeFetch([ok(withVersion(newerText, 'VER20270201'))]));
    expect((await store().listVersions()).map((v) => v.id)).toEqual(['2026-11-30', '2027-02-01']);
    expect((await store().applied('wae')).filter((a) => a.kind === 'country').map((a) => a.version)).toEqual(['2026-11-30', '2027-02-01']);

    // A further version seen at the next check is applied on top, compared with the one before it.
    await runUntilIdle(JAN_15 + 12 * HOUR, fakeFetch([ok(withVersion(newerText, 'VER20270301'))]));
    expect((await store().listVersions()).map((v) => v.id)).toEqual(['2026-11-30', '2027-02-01', '2027-03-01']);
    expect(await store().getVersion('2027-03-01')).toMatchObject({ previousId: '2027-02-01' });
    expect((await store().changelog('wae')).map((c) => JSON.parse(c.detailJson!).to)).toEqual(['2027-02-01', '2027-03-01']);
  });

  it('stores and announces an update that changes nothing countries depend on, without a rescore request', async () => {
    await runUntilIdle(JAN_15, fakeFetch([ok(olderText)]));
    await openContest('wae', JAN_15);
    // Only a latitude changes.
    const tweaked = withVersion(olderText, 'VER20270201').replace('51.00:   -10.00', '51.10:   -10.00');
    await runUntilIdle(JAN_15 + 6 * HOUR, fakeFetch([ok(tweaked)]));
    expect(await store().getVersion('2027-02-01')).toBeTruthy();
    expect((await store().changelog('wae'))[0]!.text).toBe(
      'Country file updated to 2027-02-01 (from 2026-11-30): no change affecting countries or continents.',
    );
    expect(await store().rescoreRequests()).toEqual([]);
  });
});
