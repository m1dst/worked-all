/**
 * Findings of the security review of 2026-12-08 (ADR-0026): a draft contest's id isn't revealed to
 * signed-in entrants, and the data export carries the API's security headers.
 */
import { API_SECURITY_HEADERS } from '@sdarc/radio-kit/http';
import { beforeEach, describe, expect, it } from 'vitest';
import wae2027 from '../../../contests/presets/wae-2027.json';
import { registerAs, registerContest, setSetting } from './client.js';

beforeEach(() => setSetting('registration.mode', 'open'));

describe('security review 2026-12-08', () => {
  it("the replace preview's held contacts answer 404 for a draft, as for an unknown contest", async () => {
    await registerContest({ ...wae2027, id: 'draft-x', title: 'A draft' }, 'draft');
    const { c } = await registerAs('G4OED');
    const draft = await c.get('/scoring/held/draft-x');
    const unknown = await c.get('/scoring/held/no-such-contest');
    expect(draft.status).toBe(404);
    expect({ ...draft.json, requestId: '' }).toEqual({ ...unknown.json, requestId: '' });
  });

  it('the data export carries the security headers', async () => {
    const { c } = await registerAs('G4OED');
    const r = await c.get('/me/export');
    expect(r.status).toBe(200);
    for (const [k, v] of Object.entries(API_SECURITY_HEADERS)) expect(r.headers.get(k), k).toBe(v);
    expect(r.headers.get('Content-Disposition')).toBe('attachment; filename="worked-all-G4OED-data.json"');
  });
});
