/** 023: a contest with secret bonuses for Worker tests (the engine's test contest: January and February 2027, so T0 falls inside it). */
import { env } from 'cloudflare:test';
import { secretFingerprint, type Contest, type SecretsFile } from '@worked-all/rules-engine';
import { secretContest, secretsFile } from '../../../packages/rules-engine/test/helpers/secrets.js';

export { secretContest, secretsFile };
export const SECRET_ID = 'secret-test';
/** Uploads close (and every scope is revealed) on 2027-03-05T00:00:00Z. */
export const SECRET_CLOSE = Date.UTC(2027, 2, 5) / 1000;

/** The contest committing to `file`'s scopes. */
export async function committedContest(file: SecretsFile = secretsFile()): Promise<Contest> {
  return secretContest(await Promise.all(file.scopes.map(async (s) => ({ scope: s.scope, fingerprint: await secretFingerprint(file.contest, s) }))));
}

export async function secretRows(): Promise<{ scope: string; salt: string; fingerprint: string }[]> {
  return (
    await env.DB.prepare('SELECT scope, salt, fingerprint FROM contest_secrets ORDER BY scope').all<{ scope: string; salt: string; fingerprint: string }>()
  ).results;
}

/** Applies the synthetic country file, puts `members` on the members list, and opens the secret contest with its secrets stored. */
export async function setupSecretContest(members: string[] = ['G4OED'], contest?: Contest): Promise<Contest> {
  const { runAllStages } = await import('../src/refdata/country-stages.js');
  const { createD1RefStore } = await import('../src/refdata/d1-store.js');
  const { DAY, loadLists, registerContest, T0 } = await import('./client.js');
  const cty = (await import('../../../packages/refdata/test/fixtures/cty-newer.dat?raw')).default;
  const r = await runAllStages({
    store: createD1RefStore(env.DB),
    now: T0 - 40 * DAY,
    fetch: (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch,
    cursor: null,
    text: cty,
    sourceUrl: 'import:cty-newer.dat',
  });
  if (r.at(-1)?.outcome !== 'applied') throw new Error('country import failed');
  await loadLists({ members });
  const c = contest ?? (await committedContest());
  await registerContest(c, 'draft', undefined, secretsFile());
  await registerContest(c, 'open');
  return c;
}

/** A log for G4OED: K1ABC on Friday 1 January 2027 at 17:30 (the secret ×3), W1AW on 4 January at 09:00 (×2), QZ1X on 5 January at noon (neither). */
export const SECRET_LOG = `<ADIF_VER:5>3.1.4 <EOH>
<STATION_CALLSIGN:5>G4OED <CALL:5>K1ABC <QSO_DATE:8>20270101 <TIME_ON:4>1730 <BAND:3>20m <MODE:2>CW <EOR>
<STATION_CALLSIGN:5>G4OED <CALL:4>W1AW <QSO_DATE:8>20270104 <TIME_ON:4>0900 <BAND:3>20m <MODE:2>CW <EOR>
<STATION_CALLSIGN:5>G4OED <CALL:4>QZ1X <QSO_DATE:8>20270105 <TIME_ON:4>1200 <BAND:3>20m <MODE:2>CW <EOR>
`;
