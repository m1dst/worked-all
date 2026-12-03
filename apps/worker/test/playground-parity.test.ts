/**
 * 010 T008: the playground's scoring core gives the same results inside workerd as in the
 * browser and Node (constitution IV: platform-independent), checked against the golden files.
 */
import { parseCountryFile } from '@sdarc/radio-kit/dxcc';
import type { ListSnapshot } from '@worked-all/rules-engine';
import { describe, expect, it } from 'vitest';
import cty from '../../../contests/presets/__fixtures__/_shared/cty-test.dat?raw';
import waeEntrants from '../../../contests/presets/__fixtures__/wae-2027/entrants.json';
import waeExpected from '../../../contests/presets/__fixtures__/wae-2027/expected.json';
import waeG0tst from '../../../contests/presets/__fixtures__/wae-2027/log-G0TST.adi?raw';
import waeG4and from '../../../contests/presets/__fixtures__/wae-2027/log-G4AND.adi?raw';
import waeDl9xx from '../../../contests/presets/__fixtures__/wae-2027/log-DL9XX.adi?raw';
import wamEntrants from '../../../contests/presets/__fixtures__/wam-2022/entrants.json';
import wamExpected from '../../../contests/presets/__fixtures__/wam-2022/expected.json';
import wamG0tst from '../../../contests/presets/__fixtures__/wam-2022/log-G0TST.adi?raw';
import wamM0kyb from '../../../contests/presets/__fixtures__/wam-2022/log-M0KYB.adi?raw';
import waeMembers from '../../../contests/presets/__fixtures__/wae-2027/lists/members.json';
import waeInvited from '../../../contests/presets/__fixtures__/wae-2027/lists/invited.json';
import wamMembers from '../../../contests/presets/__fixtures__/wam-2022/lists/members.json';
import wamInvited from '../../../contests/presets/__fixtures__/wam-2022/lists/invited.json';
import wae2027 from '../../../contests/presets/wae-2027.json';
import wam2022 from '../../../contests/presets/wam-2022.json';
import { scorePlayground, type PlaygroundLog } from '../../web/src/playground/score.js';

const table = parseCountryFile(cty, { source: 'cty-test.dat' });

function run(doc: unknown, entrants: { callsign: string; group?: string }[], logs: Record<string, string>, lists: unknown[]) {
  const pl: PlaygroundLog[] = entrants
    .filter((e) => logs[e.callsign])
    .map((e) => ({ id: e.callsign, name: e.callsign, callsign: e.callsign, adif: logs[e.callsign]!, aliases: [], group: e.group ?? null, declarations: {} }));
  const r = scorePlayground({
    document: doc,
    countryTable: table,
    countryVersion: table.version?.date ?? 'unknown',
    lists: lists as ListSnapshot[],
    logs: pl,
    now: Date.UTC(2030, 0, 1) / 1000,
  });
  return Object.fromEntries(r.boards.map((b) => [b.id, Object.fromEntries(b.scores.map((s) => [s.callsign, s.total]))]));
}

const totals = (expected: { boards: Record<string, Record<string, { total: number }>> }) =>
  Object.fromEntries(Object.entries(expected.boards).map(([b, rows]) => [b, Object.fromEntries(Object.entries(rows).map(([c, s]) => [c, s.total]))]));

describe('the playground core in workerd', () => {
  it('WAE 2027 equals the golden totals', () => {
    expect(run(wae2027, waeEntrants, { G0TST: waeG0tst, G4AND: waeG4and, DL9XX: waeDl9xx }, [waeMembers, waeInvited])).toEqual(totals(waeExpected));
  });
  it('WAM 2022 equals the golden totals', () => {
    expect(run(wam2022, wamEntrants, { G0TST: wamG0tst, M0KYB: wamM0kyb }, [wamMembers, wamInvited])).toEqual(totals(wamExpected));
  });
});
