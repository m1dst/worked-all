/**
 * 010 T024 (FR-015): what the playground downloads is exactly what 008's `contest check`
 * accepts, unchanged: WAE 2027 with one change, as the organiser would hand it over.
 */
import { describe, expect, it } from 'vitest';
import wae2027 from '../../contests/presets/wae-2027.json';
import { downloadFile } from '../../apps/web/src/playground/draft.js';
import { setupWae } from '../../apps/worker/test/scoring-helpers.js';
import { contestCheck } from './contest.js';
import { adminContext, memFiles } from './test-helpers.js';
import { T0 } from '../../apps/worker/test/client.js';

describe('the playground hands over to contest check', () => {
  it('a downloaded draft is valid for 008, unchanged', async () => {
    await setupWae(['G4OED']);
    const edited = JSON.stringify({ ...wae2027, id: 'wae-2028', title: 'Worked All Europe 2028', countOncePer: ['entity', 'band'] });
    const file = downloadFile(edited);
    expect(file.name).toBe('wae-2028.json');
    const path = `data/private/contests/${file.name}`;
    const r = await contestCheck(adminContext(T0, { files: memFiles({ [path]: file.text }) }), [path]);
    expect(r.text).toMatch(/valid/i);
    expect(r.code).toBe(0);
  });
});
