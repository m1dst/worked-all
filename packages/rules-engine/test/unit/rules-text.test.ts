/** 002 T034: the rules page is generated from the rules document (spec US3, FR-061). */
import { describe, expect, it } from 'vitest';
import { compileContest, describePredicate, renderRules } from '../../src/index.js';
import type { Block, Contest, RulesView } from '../../src/index.js';
import { loadFixture, loadRef } from '../helpers/fixtures.js';

const wae = loadFixture('wae-core').contest;
const ref = loadRef();
const render = (c: Contest, opts?: Parameters<typeof renderRules>[1]) => renderRules(compileContest(c, ref), opts);
const section = (v: RulesView, id: string) => v.sections.find((s) => s.id === id);
const text = (blocks: Block[] | undefined) => JSON.stringify(blocks ?? []);

describe('renderRules: structure', () => {
  it('has the fixed sections in order, omitting empty ones', () => {
    const withText: Contest = { ...wae, text: { aim: 'Work Europe.', notes: ["Judges' decisions are final."] } };
    expect(render(withText).sections.map((s) => s.id)).toEqual([
      'at-a-glance',
      'who-can-enter',
      'when',
      'what-counts',
      'how-you-score',
      'leaderboards-and-awards',
      'aim-and-notes',
    ]);
    expect(render(wae).sections.map((s) => s.id)).not.toContain('aim-and-notes');
  });
  it('carries the title and tagline', () => {
    const v = render(wae);
    expect(v.title).toBe('Worked All Europe (core fixture)');
    expect(v.tagline).toBe('One point for every European country, on every band, in every mode group.');
  });
});

describe('renderRules: content (spec US3 AS1)', () => {
  const v = render(wae);
  it('states the dates and the upload deadline', () => {
    const when = text(section(v, 'when')?.blocks);
    expect(when).toContain('1 January 2027');
    expect(when).toContain('30 November 2027');
    expect(when).toContain('4 December 2027');
  });
  it('says who may enter, and never mentions listeners (D12)', () => {
    const who = text(section(v, 'who-can-enter')?.blocks);
    expect(who).toContain('Anyone may enter');
    expect(who).not.toMatch(/listener/i);
  });
  it('says any band and any mode count, and names the collected thing and valid set', () => {
    const what = text(section(v, 'what-counts')?.blocks);
    expect(what).toContain('Any band counts');
    expect(what).toContain('Any mode counts');
    expect(what).toMatch(/countries in Europe/);
    expect(what).toMatch(/Sicily/); // a CQ/WAE-only entity named from the country file
    expect(what).toContain('G8SRC');
  });
  it('lists the mode groups, with DMR under Voice (D10)', () => {
    const table = section(v, 'what-counts')!.blocks.find((b) => b.kind === 'table' && b.caption === 'Mode groups');
    expect(table).toBeDefined();
    const voice = (table as Extract<Block, { kind: 'table' }>).rows.find((r) => r[0] === 'Voice')!;
    expect(voice[1]).toContain('DMR');
    expect((table as Extract<Block, { kind: 'table' }>).rows.find((r) => r[0] === 'Data')![1]).toBe('every other mode');
  });
  it('explains how a credit repeats and shows a worked example with two credits and one duplicate', () => {
    const how = section(v, 'how-you-score')!;
    expect(text(how.blocks)).toContain('once per band and mode group');
    const example = how.blocks.find((b) => b.kind === 'example') as Extract<Block, { kind: 'example' }>;
    expect(example.rows).toHaveLength(3);
    expect(example.rows.map((r) => r[2])).toEqual(['+1', '+1', '0']);
    expect(example.rows[2]![1]).toMatch(/^Already counted/);
  });
  it('lists leaderboards and awards', () => {
    const withAwards: Contest = { ...wae, awards: [{ id: 'winner', title: 'Overall Winner', leaderboard: 'overall', places: 1 }] };
    const lb = text(section(render(withAwards), 'leaderboards-and-awards')?.blocks);
    expect(lb).toContain('Overall');
    expect(lb).toContain('Overall Winner');
  });
});

describe('describePredicate', () => {
  it('renders time conditions naturally', () => {
    expect(describePredicate({ weekday: { eq: 'FRI' }, hour: { eq: 17 } })).toBe('on a Friday between 17:00 and 17:59 UTC');
    expect(describePredicate({ month: { eq: 3 }, day: { eq: 14 } })).toBe('in March on the 14th');
  });
  it('renders combinators and field conditions in English', () => {
    expect(describePredicate({ any: [{ band: { in: ['20m', '40m'] } }, { modeGroup: { eq: 'CW' } }] })).toBe('the band is 20m or 40m, or the mode group is CW');
    expect(describePredicate({ not: { continent: { eq: 'EU' } } })).toBe("it is not the case that the worked station's continent is EU");
    expect(describePredicate({ call: { matches: 'specialEventCall' } })).toBe('the worked callsign is a UK special-event callsign (GB followed by a digit)');
  });
});

describe('periods and changes', () => {
  it('renders a three-period table with dates, bands and deadlines (spec US3 AS3)', () => {
    const c: Contest = {
      ...wae,
      period: {
        start: '2018-02-01T00:00:00Z',
        end: '2018-12-01T00:00:00Z',
        uploadsCloseAt: '2018-12-05T00:00:00Z',
        segments: [
          {
            id: 'p1',
            title: 'Period 1',
            start: '2018-02-01T00:00:00Z',
            end: '2018-05-01T00:00:00Z',
            uploadsCloseAt: '2018-05-07T00:00:00Z',
            contacts: { bands: ['160m', '80m', '40m', '30m'] },
          },
          {
            id: 'p2',
            title: 'Period 2',
            start: '2018-05-01T00:00:00Z',
            end: '2018-09-01T00:00:00Z',
            uploadsCloseAt: '2018-09-07T00:00:00Z',
            contacts: { bands: ['6m', '4m', '2m', '70cm'] },
          },
          {
            id: 'p3',
            title: 'Period 3',
            start: '2018-09-01T00:00:00Z',
            end: '2018-12-01T00:00:00Z',
            uploadsCloseAt: '2018-12-05T00:00:00Z',
            contacts: { bands: ['20m', '17m', '15m', '12m', '10m'] },
          },
        ],
      },
    };
    const table = section(render(c), 'when')!.blocks.find((b) => b.kind === 'table') as Extract<Block, { kind: 'table' }>;
    expect(table.head).toEqual(['Period', 'Dates', 'Bands', 'Uploads by']);
    expect(table.rows).toHaveLength(3);
    expect(table.rows[0]).toEqual(['Period 1', '1 February 2018 to 30 April 2018', '160m, 80m, 40m and 30m', 'end of 6 May 2018']);
  });
  it('shows a changelog in date order, and no Changes section without one', () => {
    const v = render(wae, {
      changelog: [
        { at: Date.UTC(2027, 3, 2) / 1000, kind: 'reference-data', summary: 'Country file updated to 2027-04-01.' },
        { at: Date.UTC(2027, 1, 10) / 1000, kind: 'amendment', summary: 'Excluded station G8SRC added.' },
      ],
    });
    const changes = section(v, 'changes')!.blocks[0] as Extract<Block, { kind: 'table' }>;
    expect(changes.rows.map((r) => r[0])).toEqual(['10 February 2027', '2 April 2027']);
    expect(section(render(wae), 'changes')).toBeUndefined();
  });
});
