/**
 * 010 T030 (SC-002): five synthetic logs totalling 20,000 contacts against WAE 2027 (three
 * boards) through the playground's core, timed in Node. Run with `npm run bench`.
 */
import { readFileSync } from 'node:fs';
import { parseCountryFile } from '@sdarc/radio-kit/dxcc';
import type { ListSnapshot } from '@worked-all/rules-engine';
import { describe, expect, it } from 'vitest';
import { scorePlayground, type PlaygroundLog } from '../src/playground/score.js';

const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');
const table = parseCountryFile(read('contests/presets/__fixtures__/_shared/cty-test.dat'), { source: 'cty-test.dat' });
const wae = JSON.parse(read('contests/presets/wae-2027.json')) as unknown;

const PREFIXES = [
  'DL',
  'F',
  'I',
  'EA',
  'ON',
  'PA',
  'OE',
  'HB9',
  'SM',
  'OH',
  'LA',
  'OZ',
  'SP',
  'OK',
  'HA',
  'YO',
  'LZ',
  'SV',
  'CT',
  'EI',
  'GM',
  'GW',
  'UA',
  'UR',
  'YU',
  '9A',
  'S5',
  'ES',
  'YL',
  'LY',
];
const BANDS = ['160m', '80m', '40m', '20m', '15m', '10m', '6m', '2m'];
const MODES = ['CW', 'SSB', 'FT8', 'FM'];

/** A deterministic log of `n` contacts in 2027 (no randomness: constitution IV). */
function log(station: string, n: number, seed: number): string {
  const lines = ['synthetic bench log <ADIF_VER:5>3.1.4 <EOH>'];
  let x = seed;
  const next = () => (x = (x * 1103515245 + 12345) % 2 ** 31);
  for (let i = 0; i < n; i++) {
    const p = PREFIXES[next() % PREFIXES.length]!;
    const call = `${p}${(next() % 9) + 1}${String.fromCharCode(65 + (next() % 26))}${String.fromCharCode(65 + (next() % 26))}${String.fromCharCode(65 + (next() % 26))}`;
    const day = (next() % 300) + 1;
    const date = new Date(Date.UTC(2027, 0, day, next() % 24, next() % 60));
    const d = date.toISOString();
    lines.push(
      `<STATION_CALLSIGN:${station.length}>${station} <CALL:${call.length}>${call} <QSO_DATE:8>${d.slice(0, 10).replaceAll('-', '')} <TIME_ON:4>${d.slice(11, 13)}${d.slice(14, 16)} <BAND:${BANDS[next() % BANDS.length]!.length}>${BANDS[x % BANDS.length]} <MODE:${MODES[next() % MODES.length]!.length}>${MODES[x % MODES.length]} <EOR>`,
    );
  }
  return lines.join('\n');
}

describe('playground scoring (SC-002)', () => {
  it('scores 20,000 contacts in 5 logs against WAE 2027 in under 5 s here', () => {
    const calls = ['G0TST', 'M0KYB', 'G4AND', 'M1DST', 'G4OED'];
    const logs: PlaygroundLog[] = calls.map((c, i) => ({ id: c, name: c, callsign: c, adif: log(c, 4000, i + 1), aliases: [], group: null, declarations: {} }));
    const members: ListSnapshot = { name: 'members', version: 'members@bench', entries: calls.map((value) => ({ value })) };
    const input = { document: wae, countryTable: table, countryVersion: 'bench', lists: [members], logs, now: Date.UTC(2028, 0, 1) / 1000 };
    scorePlayground({ ...input, logs: logs.slice(0, 1) }); // warm up
    const t0 = performance.now();
    const r = scorePlayground(input);
    const ms = performance.now() - t0;
    const contacts = r.entrants.reduce((n, e) => n + e.contacts, 0);
    console.log(
      `playground: ${contacts} contacts, ${r.boards.length} boards, ${ms.toFixed(0)} ms (phone estimate ≈ ${((ms * 5) / 1000).toFixed(1)} s with 005's 5× factor)`,
    );
    expect(contacts).toBe(20_000);
    expect(r.boards.length).toBe(3);
    expect(r.boards.find((b) => b.id === 'overall')!.standings.length).toBe(5);
    expect(ms).toBeLessThan(5000);
  });
});
