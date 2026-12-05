/**
 * 023 T017 (SC-001, SC-002, research R10): the scrabble-2026 preset against an independent port of
 * the 2026 scoring service (test/helpers/scrabble-2026-oracle.ts), minute by minute and callsign by
 * callsign.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso, letterValue, type Contest, type EngineQso, type ListSnapshot, type LetterValues } from '../../src/index.js';
import { loadRef, q, REPO } from '../helpers/fixtures.js';
import { bonusMultiplier, scrabbleScore } from '../helpers/scrabble-2026-oracle.js';

const contest = JSON.parse(readFileSync(new URL('contests/presets/scrabble-2026.json', REPO), 'utf8')) as Contest;
const lists: ListSnapshot[] = ['members', 'invited', 'list-group'].map((name) => ({
  name,
  version: `${name}@1`,
  entries: [{ value: 'G0TST', group: 'SDARC' }],
}));
const cc = compileContest(contest, loadRef(lists));

describe('scrabble-2026 against the 2026 scoring service', () => {
  it('gives the same bonus multiplier for every minute of the contest (SC-001)', () => {
    const template = q('K1ABC', '2026-01-01 00:00', '20m', 'CW');
    const base = 13;
    const start = Date.parse(contest.period.start) / 1000;
    const end = Date.parse(contest.period.end) / 1000;
    let minutes = 0;
    const differences: string[] = [];
    for (let t = start; t < end; t += 60) {
      const eq: EngineQso = { ...template, qso: { ...template.qso, qsoAt: t } };
      const seg = cc.segmentAt(t)!;
      const got = (cc.segmentRules[seg] ?? cc.rules).pointsOf(enrichQso(cc, eq)).points / base;
      const want = bonusMultiplier(new Date(t * 1000));
      if (got !== want && differences.length < 10) differences.push(`${new Date(t * 1000).toISOString()}: engine ×${got}, 2026 ×${want}`);
      minutes++;
    }
    expect(minutes).toBe(480_960);
    expect(differences).toEqual([]);
  });

  it('scores every callsign in the corpus the same (SC-002)', () => {
    const lv = contest.points.value as LetterValues;
    const corpus = callsignCorpus();
    expect(corpus.length).toBeGreaterThanOrEqual(1000);
    const differences = corpus.filter((c) => letterValue(c, lv).total !== scrabbleScore(c));
    expect(differences).toEqual([]);
  });
});

/**
 * At least 1,000 synthetic callsigns, generated deterministically: every prefix style, portable and
 * mobile suffixes, location prefixes, digit-led and special-event calls, and lower case.
 */
function callsignCorpus(): string[] {
  const prefixes = [
    'G',
    'M',
    '2E',
    'GW',
    'MM',
    'EI',
    'F',
    'DL',
    'K',
    'W',
    'N',
    'VE',
    'JA',
    'VK',
    'ZL',
    'PY',
    'UA',
    'OH',
    'SM',
    'LA',
    'HB9',
    '4X',
    '9A',
    'S5',
    'YB',
    'ZS',
    'XE',
    'QZ',
    'JY',
    'VP8',
  ];
  const suffixes = ['A', 'ZZ', 'ABC', 'XYZ', 'QRP', 'JKV', 'WFH', 'MBC', 'DGO'];
  const out: string[] = [];
  let n = 0;
  for (const p of prefixes)
    for (const s of suffixes) {
      const digit = /\d$/.test(p) ? '' : String(n++ % 10);
      const call = `${p}${digit}${s}`;
      out.push(call, `${call}/P`, `${call}/M`, `${call}/MM`, call.toLowerCase());
    }
  for (let i = 0; i < 60; i++) out.push(`EA8/G${i % 10}ABC`, `F/M${i % 10}XYZ`, `GB${100 + i}XYZ`, `4U${i % 10}NR`);
  return out;
}
