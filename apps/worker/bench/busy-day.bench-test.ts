/**
 * 005 T050 (SC-007): D1 rows written by uploads, through the real handlers. Entrants upload
 * 1,200-contact logs (synthetic) to three open contests and finish them; the bench reports rows
 * written per contact and projects how many contacts a day the 70,000-row upload guard admits.
 *
 * SC-007 as written (100 entrants × 2,000 contacts in one day under 100,000 rows) can't hold: that
 * is 200,000 contacts, each stored as at least one row. The projection is what the spec should say.
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import was2023 from '../../../contests/presets/was-2023.json';
import wam2022 from '../../../contests/presets/wam-2022.json';
import g4oed1200 from '../test/fixtures/logs/g4oed-1200.adi?raw';
import { client, registerContest } from '../test/client.js';
import { dayOf } from '../src/scoring/usage.js';
import { UPLOAD_ROWS_PER_DAY } from '../src/scoring/limits.js';
import { finishAll, NOW, recordsOf, setupWae, upload } from '../test/scoring-helpers.js';

const ENTRANTS = 8;
const to2027 = <T extends { period: { start: string } }>(c: T, id: string) => ({
  ...c,
  id,
  period: { ...c.period, start: c.period.start.replace(/^\d{4}/, '2027'), end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' },
});
const callOf = (i: number) => `G4${String.fromCharCode(65 + i)}${String.fromCharCode(65 + ((i * 7) % 26))}X`;

describe('rows written by uploads (SC-007)', () => {
  it('reports rows per contact and the contacts a day the guard admits', { timeout: 600_000 }, async ({ annotate }) => {
    const calls = Array.from({ length: ENTRANTS }, (_, i) => callOf(i));
    await setupWae(calls);
    await registerContest(to2027(was2023, 'was-test'), 'open');
    await registerContest(to2027(wam2022, 'wam-test'), 'open');
    let contacts = 0;
    const before = (await env.DB.prepare('SELECT COALESCE(SUM(rows_written), 0) AS n FROM usage_daily').first<{ n: number }>())!.n;
    for (const call of calls) {
      const c = client({ now: NOW });
      expect((await c.post('/auth/register', { callsign: call })).status).toBe(201);
      for (const id of ['wae-2027', 'was-test', 'wam-test']) await c.post(`/contests/${id}/entry`, {});
      const records = recordsOf(g4oed1200.replaceAll('G4OED', call));
      const { importId, responses } = await upload(c, records);
      contacts += responses.reduce((n, r) => n + r.batch.accepted, 0);
      await finishAll(c, importId);
    }
    const rows = (await env.DB.prepare('SELECT rows_written AS n FROM usage_daily WHERE day = ?1').bind(dayOf(NOW)).first<{ n: number }>())!.n - before;
    const perContact = rows / contacts;
    const perDay = Math.floor(UPLOAD_ROWS_PER_DAY / perContact);
    await annotate(`[bench] ${ENTRANTS} entrants, ${contacts} contacts stored, 3 contests: ${rows} rows written (${perContact.toFixed(2)} per contact)`);
    await annotate(
      `[bench] the 70,000-row upload guard admits ≈ ${perDay.toLocaleString('en-GB')} contacts a day (≈ ${Math.floor(perDay / 2000)} logs of 2,000)`,
    );
    expect(perContact).toBeLessThan(10);
  });
});
