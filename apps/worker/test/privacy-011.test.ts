/**
 * 011 T024 (SC-004): before uploads close, no route returns a Bingo contest's seed, public or signed
 * in; and the public card holds no worked callsign or contact time (006 FR-014).
 */
import { env } from 'cloudflare:test';
import { bingoCard, bingoDefinition, CARD_FREE } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { BINGO_ID, bingo2027, seedRow } from './bingo-helpers.js';
import { client, registerAs, registerContest, type Client } from './client.js';
import { resetDb } from './helpers.js';
import { finishAll, NOW, recordsOf, setupWae, upload } from './scoring-helpers.js';

let m: Client;
let seed: string;

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED', 'M1DST']);
  await registerContest(bingo2027, 'open');
  ({ c: m } = await registerAs('M1DST', { now: NOW }));
  // Six targets from M1DST's own card, so the entrant has a score (and a public page).
  const s = (await seedRow())!;
  const card = bingoCard(JSON.parse(s.members) as string[], { contest: bingo2027, bingo: bingoDefinition(bingo2027) }, s.seed, 'M1DST');
  const adif =
    '<EOH>\n' +
    card
      .filter((t) => t !== CARD_FREE)
      .slice(0, 6)
      .map((t) => `${t}A1ABC`)
      .map((call, i) => `<STATION_CALLSIGN:5>M1DST <CALL:${call.length}>${call} <QSO_DATE:8>2027060${i + 1} <TIME_ON:4>1000 <BAND:3>20m <MODE:2>CW <EOR>`)
      .join('\n');
  const { importId } = await upload(m, recordsOf(adif));
  await finishAll(m, importId);
  seed = (await seedRow())!.seed;
});

const PUBLIC = [
  '/home',
  `/contests/${BINGO_ID}`,
  `/contests/${BINGO_ID}/rules`,
  `/contests/${BINGO_ID}/cards`,
  `/contests/${BINGO_ID}/boards/overall`,
  `/contests/${BINGO_ID}/entrants/M1DST`,
  `/contests/${BINGO_ID}/activity`,
  `/contests/${BINGO_ID}/changelog`,
  `/contests/${BINGO_ID}/document`,
  '/contests',
  '/playground',
  '/hall-of-fame',
];
const SIGNED_IN = [
  '/me',
  `/me/contests/${BINGO_ID}/card`,
  '/scoring/bootstrap',
  `/contests/${BINGO_ID}/me/contacts`,
  `/contests/${BINGO_ID}/entry`,
  '/me/export',
  '/me/imports',
];

describe('the seed stays secret until uploads close (SC-004)', () => {
  it('no public route returns it', async () => {
    for (const path of PUBLIC) {
      const r = await client({ now: NOW }).get(path);
      expect(r.status, path).toBeLessThan(500);
      expect(JSON.stringify(r.json), path).not.toContain(seed);
    }
  });

  it('no signed-in route returns it', async () => {
    for (const path of SIGNED_IN) {
      const r = await m.get(path);
      expect(r.status, path).toBeLessThan(500);
      expect(JSON.stringify(r.json), path).not.toContain(seed);
    }
  });

  it('the public card shows no worked callsign or contact time', async () => {
    const r = await client({ now: NOW }).get(`/contests/${BINGO_ID}/entrants/M1DST`);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.card.squares.length).toBe(25);
    const contacts = (await env.DB.prepare('SELECT worked_call, qso_at FROM contacts').all<{ worked_call: string; qso_at: number }>()).results;
    expect(contacts.length).toBe(6);
    for (const k of contacts) {
      expect(JSON.stringify(r.json)).not.toContain(k.worked_call);
      expect(JSON.stringify(r.json)).not.toContain(new Date(k.qso_at * 1000).toISOString().slice(0, 16));
      expect(JSON.stringify(r.json)).not.toContain(String(k.qso_at));
    }
  });
});
