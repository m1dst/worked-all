/**
 * 023 T032 (SC-004, FR-008; constitution VII): before a scope is revealed, no public response holds
 * its salt, a rule's label or description, or anything else from the secrets file. After the
 * reveal, the rules route does.
 */
import { describe, expect, it } from 'vitest';
import { client, registerAs, T0 } from './client.js';
import { resetDb } from './helpers.js';
import { finishAll, recordsOf, upload } from './scoring-helpers.js';
import { SECRET_CLOSE, SECRET_ID, SECRET_LOG, secretsFile, setupSecretContest } from './secrets-helpers.js';

/** Every distinctive string in the secrets file: salts, labels and descriptions. */
const SECRET_STRINGS = secretsFile().scopes.flatMap((s) => [s.salt, ...s.rules.flatMap((r) => [r.label, r.description])]);

const PUBLIC = [
  '/home',
  '/hall-of-fame',
  `/contests/${SECRET_ID}`,
  `/contests/${SECRET_ID}/rules`,
  `/contests/${SECRET_ID}/secrets`,
  `/contests/${SECRET_ID}/changelog`,
  `/contests/${SECRET_ID}/activity`,
  `/contests/${SECRET_ID}/boards/year`,
  `/contests/${SECRET_ID}/boards/jan`,
  `/contests/${SECRET_ID}/boards/feb`,
  `/contests/${SECRET_ID}/entrants/G4OED`,
];

describe('secret bonuses never reach a public response before their reveal (023)', () => {
  it('crawls every public route, and the entrant’s own pages, before and after', async () => {
    await resetDb();
    await setupSecretContest(['G4OED']);
    const { c: me } = await registerAs('G4OED', { now: T0 });
    const { importId } = await upload(me, recordsOf(SECRET_LOG));
    await finishAll(me, importId);

    const crawl = async (now: number) => {
      const c = client({ now });
      const bodies: string[] = [];
      for (const p of PUBLIC) {
        const r = await c.get(p);
        expect(r.status, p).toBe(200);
        bodies.push(JSON.stringify(r.json));
      }
      return bodies.join('\n');
    };

    const before = await crawl(T0);
    expect(before).toContain('G4OED'); // the crawl saw the entrant's public data
    expect(before).toContain('39'); // and the bonused score (Q1: scores show bonuses straight away)
    for (const s of SECRET_STRINGS) expect(before, s).not.toContain(s);

    // The entrant's own (signed-in) views name no rule either until the reveal.
    const mine = [JSON.stringify((await me.get('/scoring/bootstrap')).json), JSON.stringify((await me.get(`/contests/${SECRET_ID}/me/contacts`)).json)].join(
      '\n',
    );
    expect(mine).toContain('secret bonus');
    for (const s of SECRET_STRINGS) expect(mine, s).not.toContain(s);

    const after = await crawl(SECRET_CLOSE);
    for (const s of SECRET_STRINGS) expect(after, s).toContain(s);
  }, 120_000);
});
