/**
 * 025 T029 (US4; FR-010, SC-004): an imported record can't be signed in to until the member redeems
 * an organiser's recovery code; then it is theirs, with their entry, their contacts and their import.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { runCommand } from '../../../../scripts/entrants/commands.js';
import { readSource } from '../../src/rerun/source.js';
import { runImport } from '../../src/rerun/run.js';
import { client } from '../client.js';
import { CONTEST, RERUN_NOW, refStore, scrabbleIn, sourceFiles } from './helpers.js';

const LATER = RERUN_NOW + 3600;

async function claim(callsign: string) {
  const issued = await runCommand({ db: env.DB, now: LATER, actor: 'organiser' }, ['recovery', 'issue', callsign, '--reason', 'claiming the imported record']);
  if (issued.code !== 0) throw new Error(issued.text);
  const c = client({ now: LATER });
  const r = await c.post('/auth/recover', { callsign, recoveryCode: (issued.json as { code: string }).code });
  return { c, r };
}

describe('claiming an imported record', () => {
  beforeEach(async () => {
    await scrabbleIn('judging');
    await runImport(env.DB, refStore(), { contestId: CONTEST, source: await readSource(sourceFiles()), now: RERUN_NOW, organiser: 'test', reason: 'r' });
  });

  it('refuses sign-in to an unclaimed record exactly as a wrong key (no key exists)', async () => {
    const imported = await client({ now: LATER }).post('/auth/login', { callsign: 'G0TST', accessKey: 'WA-0000-0000-0000-0000-0000-0000-00' });
    const unknown = await client({ now: LATER }).post('/auth/login', { callsign: 'G9ZZZ', accessKey: 'WA-0000-0000-0000-0000-0000-0000-00' });
    expect(imported.status).toBe(401);
    expect({ ...imported.json, requestId: '' }).toEqual({ ...unknown.json, requestId: '' });
  });

  it('gives the member a new access key through recovery; their entry, contacts and import are theirs', async () => {
    const { c, r } = await claim('G0TST');
    expect(r.status).toBe(200);
    expect(r.json.accessKey).toMatch(/^WA-/);
    expect(await env.DB.prepare("SELECT created_by FROM credentials WHERE kind = 'access_key' AND revoked_at IS NULL").first()).toEqual({
      created_by: 'recovery',
    });
    const me = await c.get('/me');
    expect(me.status).toBe(200);
    expect(me.json.entries).toEqual(expect.arrayContaining([expect.objectContaining({ contestId: CONTEST })]));
    const imports = await c.get('/me/imports');
    expect(imports.json.imports).toEqual([expect.objectContaining({ source: `Organiser re-run: ${CONTEST}`, status: 'completed' })]);
    const exported = await c.get('/me/export');
    expect(exported.status).toBe(200);
  });

  it('lets a claimed member delete the account as usual: entries in contests not yet final are withdrawn', async () => {
    const { c } = await claim('G4AND');
    expect((await c.post('/me/delete', { confirmCallsign: 'G4AND' })).status).toBe(200);
    expect(await env.DB.prepare("SELECT e.status FROM entries e JOIN players p ON p.id = e.player_id WHERE p.callsign = 'G4AND'").first()).toEqual({
      status: 'withdrawn',
    });
  });
});
