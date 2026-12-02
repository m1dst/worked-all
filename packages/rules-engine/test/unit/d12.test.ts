/** 004 T019 (FR-024, D12, ADR-0010): short-wave listener entry is withdrawn from the vocabulary. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileContest, ENGINE_VERSION, renderRules, rulesViewToMarkdown, validateContest } from '../../src/index.js';
import type { Contest } from '../../src/index.js';
import { loadFixture, loadRef } from '../helpers/fixtures.js';

const wae = loadFixture('wae-core').contest;
const codes = (doc: unknown) => {
  const r = validateContest(doc);
  return r.ok ? [] : r.errors.map((e) => [e.code, e.path, e.message]);
};

describe('D12: no short-wave listener entry', () => {
  it.each([true, false])('entry.swl (%s) fails with ENTRY_SWL_REMOVED naming D12', (value) => {
    const doc = { ...wae, entry: { ...wae.entry, swl: value } };
    const errs = codes(doc);
    expect(errs).toHaveLength(1);
    expect(errs[0]![0]).toBe('ENTRY_SWL_REMOVED');
    expect(errs[0]![1]).toBe('/entry/swl');
    expect(errs[0]![2]).toMatch(/D12/);
  });

  it('a predicate on the swl entrant field fails with ENTRY_SWL_REMOVED at its path', () => {
    const inEntry = { ...wae, entry: { ...wae.entry, entrants: { any: [{ callsign: { eq: 'G0TST' } }, { swl: { eq: true } }] } } };
    expect(codes(inEntry)).toEqual([['ENTRY_SWL_REMOVED', '/entry/entrants/any/1/swl', expect.stringMatching(/D12/)]]);
    const onBoard = { ...wae, leaderboards: [...wae.leaderboards, { id: 'listeners', title: 'Listeners', entrants: { swl: { eq: true } } }] };
    expect(codes(onBoard).map((e) => e.slice(0, 2))).toEqual([['ENTRY_SWL_REMOVED', `/leaderboards/${wae.leaderboards.length}/entrants/swl`]]);
  });

  it('the engine version records the change', () => {
    // D12 arrived in 0.4.0; later versions keep it.
    const [major, minor] = ENGINE_VERSION.split('.').map(Number);
    expect(major! > 0 || minor! >= 4).toBe(true);
  });

  it('no preset or rules page mentions listeners', () => {
    const ref = loadRef();
    const md = rulesViewToMarkdown(renderRules(compileContest(wae, ref)));
    expect(md).not.toMatch(/listener/i);
    const wae2027 = JSON.parse(readFileSync(new URL('../../../../contests/presets/wae-2027.json', import.meta.url), 'utf8')) as Contest;
    expect(JSON.stringify(wae2027)).not.toMatch(/swl/i);
    expect(validateContest(wae2027).ok).toBe(true);
  });
});
