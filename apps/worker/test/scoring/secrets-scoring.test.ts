/**
 * 023 T030 (ADR-0024): uploads are scored with a contest's stored secret bonuses. Scores include the
 * bonus straight away (Q1); what is stored and sent names it only neutrally, and a rebuild agrees.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import ctyNewer from '../../../../packages/refdata/test/fixtures/cty-newer.dat?raw';
import { runAllStages } from '../../src/refdata/country-stages.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { client, DAY, loadLists, registerAs, registerContest, T0 } from '../client.js';
import { resetDb } from '../helpers.js';
import { expectRebuildEqual, finishAll, playerId, recordsOf, upload } from '../scoring-helpers.js';
import { committedContest, SECRET_ID, secretsFile } from '../secrets-helpers.js';

const noFetch = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
const adif = (rows: [call: string, date: string, time: string][]) =>
  `<ADIF_VER:5>3.1.4 <EOH>\n${rows
    .map(([call, date, time]) => `<STATION_CALLSIGN:5>G4OED <CALL:${call.length}>${call} <QSO_DATE:8>${date} <TIME_ON:4>${time} <BAND:3>20m <MODE:2>CW <EOR>`)
    .join('\n')}\n`;

beforeEach(async () => {
  await resetDb();
  const r = await runAllStages({
    store: createD1RefStore(env.DB),
    now: T0 - 40 * DAY,
    fetch: noFetch,
    cursor: null,
    text: ctyNewer,
    sourceUrl: 'import:cty-newer.dat',
  });
  if (r.at(-1)?.outcome !== 'applied') throw new Error('country import failed');
  await loadLists({ members: ['G4OED'] });
  await registerContest(await committedContest(), 'draft', undefined, secretsFile());
  await registerContest(await committedContest(), 'open');
});

describe('scoring with secret bonuses', () => {
  it('applies them as contacts are uploaded, names them neutrally, and a rebuild agrees', async () => {
    const { c } = await registerAs('G4OED', { now: T0 });
    // 1 January 2027 is a Friday: 17:30 is in the secret ×3; 4 January at 09:00 in the ×2; 5 January at noon in neither.
    const { importId } = await upload(
      c,
      recordsOf(
        adif([
          ['K1ABC', '20270101', '1730'],
          ['W1AW', '20270104', '0900'],
          ['QZ1X', '20270105', '1200'],
        ]),
      ),
    );
    await finishAll(c, importId);

    const boot = (await c.get('/scoring/bootstrap')).json.contests.find((x: { id: string }) => x.id === SECRET_ID);
    // January's best: K1ABC 13 × 3 = 39 (QZ1X, unbonused, is 29; W1AW 10 × 2 = 20).
    expect(boot.scores.jan).toBe(39);
    const k1 = boot.winners.find((w: { board: string; fingerprint: string }) => w.board === 'jan' && w.fingerprint.includes('K1ABC'));
    // Stored credits keep the neutral label; the secretRef is recomputed with explanations, not stored.
    expect(k1).toMatchObject({ points: 39, multiplierLabel: 'Secret bonus ×3' });
    expect(JSON.stringify(boot)).not.toMatch(/Friday at five|Fridays from|Nine o|SALT|0123456789abcdef0123456789abcdef/);
    for (const c of boot.rules.secretBonuses.commitments) expect(Object.keys(c).sort()).toEqual(['fingerprint', 'scope']);

    const board = await client({ now: T0 }).get(`/contests/${SECRET_ID}/boards/jan`);
    expect(board.status).toBe(200);
    expect(JSON.stringify(board.json)).toContain('39');

    for (const table of ['scores', 'credits']) {
      const stored = (await env.DB.prepare(`SELECT * FROM ${table} WHERE contest_id = ?1`).bind(SECRET_ID).all()).results;
      expect(stored.length, table).toBeGreaterThan(0);
      expect(JSON.stringify(stored), table).not.toMatch(/Friday at five|Fridays from|Nine o/);
    }
    await expectRebuildEqual(SECRET_ID, await playerId('G4OED'), T0);
  });
});
