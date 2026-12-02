/** 008 T016 (US4 AS2; FR-014): the rules page lists amendments, and its cache follows the new rules. */
import { env } from 'cloudflare:test';
import type { Contest, RulesView } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyAmendment, diffRules, validateAmendment } from '../../src/contests/amend.js';
import { getContest } from '../../src/contests/store.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { client } from '../client.js';
import { NOW, setupWae, wae2027 } from '../scoring-helpers.js';

const base = wae2027 as unknown as Contest;
const amended: Contest = { ...base, contacts: { ...base.contacts, bands: ['20m', '2m'] } };

describe('GET /contests/:id/rules after an amendment', () => {
  beforeEach(() => setupWae(['G4OED']));

  it('shows the amendment in the "Changes" section with its date and summary', async () => {
    const before = (await client({ now: NOW }).get('/contests/wae-2027/rules')).json as RulesView;
    expect(before.sections.some((s) => s.id === 'changes')).toBe(false);

    const row = (await getContest(env.DB, 'wae-2027'))!.row;
    const v = await validateAmendment(row, amended, NOW, null);
    await applyAmendment(env.DB, createD1RefStore(env.DB), {
      row,
      contest: v.contest!,
      fromHash: v.fromHash!,
      toHash: v.toHash!,
      lines: diffRules(base, amended),
      reason: 'AGM',
      actor: 'organiser:t',
      now: NOW,
    });

    const after = (await client({ now: NOW + 1 }).get('/contests/wae-2027/rules')).json as RulesView;
    const changes = after.sections.find((s) => s.id === 'changes');
    expect(changes).toBeTruthy();
    expect(JSON.stringify(changes)).toContain('Bands: all → 20m, 2m');
    expect(JSON.stringify(changes)).toContain('2027');
  });
});
