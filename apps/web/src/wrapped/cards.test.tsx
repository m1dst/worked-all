/** 029 T025 (US2): every card renders from its figures, is left out without them, and has words for its chart. */
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider } from '@sdarc/radio-kit/web';
import type { MemberYear } from '@worked-all/rules-engine';
import { cardsFor, type StoryData } from './cards.js';
import { topShares } from './cards/charts.js';

const DATA: StoryData = { year: 2026, period: { from: 1767225600, to: 1798761600 }, club: { name: 'Test Club' }, avatar: null };
const FULL: MemberYear = {
  v: 1,
  callsign: 'G4WRA',
  contacts: 1500,
  big: { lastYear: 1200, percentile: 80 },
  rhythm: { months: [100, 100, 300, 100, 100, 100, 100, 100, 100, 100, 300, 0], top: 3 },
  bands: {
    top: '20m',
    count: 3,
    share: [
      ['40m', 300],
      ['20m', 900],
      ['2m', 300],
    ],
    newBands: ['2m'],
  },
  modes: { top: 'SSB', groups: { cw: 300, phone: 900, digital: 300, other: 0 }, newModes: ['FT8'] },
  world: {
    countries: 42,
    continents: ['AS', 'EU', 'NA'],
    allContinents: false,
    zones: 12,
    top: [
      { prefix: 'F', name: 'France', flag: 'fr', n: 200 },
      { prefix: 'DL', name: 'Germany', flag: 'de', n: 150 },
    ],
    points: [
      ['F', 46, 2],
      ['DL', 51, 10],
      ['JA', 36, 138],
    ],
  },
  newForYou: { countries: ['JA'], zones: [25], grids: 4 },
  furthest: { km: 9567, call: 'JA1AAA', band: '20m', prefix: 'JA', kmPerWatt: 96 },
  rarest: { prefix: 'JA', name: 'Japan', flag: 'jp' },
  buddy: { call: 'M0AAA', n: 12, clubMembersWorked: 7 },
  grids: { count: 3, squares: ['IO91', 'JN18', 'PM95'] },
  outdoors: { pota: 12, sota: 3, wwff: 0, iota: 1, satellite: 2 },
  schemes: [{ contest: 'scrabble-2026', title: 'Scrabble 2026', place: 2, award: 'Runner-up', fun: ['Night Owl'], certificates: 2 }],
  personality: { id: 'band-hopper' },
  lines: { bands: '20m was your favourite band.', world: '42 countries, all from your radio.', buddy: 'You worked M0AAA 12 times. Old friends!' },
};

function show(id: string, m: MemberYear = FULL) {
  const card = cardsFor(m, DATA).find((c) => c.id === id)!;
  render(
    <RouterProvider>
      <h2>{card.title}</h2>
      {card.body}
    </RouterProvider>,
  );
  return document.body;
}

describe('the cards', () => {
  beforeEach(() => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })));
  afterEach(() => vi.unstubAllGlobals());

  it('come in the spec order', () => {
    expect(cardsFor(FULL, DATA).map((c) => c.id)).toEqual([
      'hello',
      'big',
      'rhythm',
      'bands',
      'modes',
      'world',
      'newForYou',
      'furthest',
      'rarest',
      'buddy',
      'grids',
      'outdoors',
      'schemes',
      'personality',
      'summary',
    ]);
  });

  it('each missing block leaves its card out', () => {
    const bare: MemberYear = { v: 1, callsign: 'G4WRA', contacts: 50, big: {}, rhythm: FULL.rhythm, personality: { id: 'all-rounder' }, lines: {} };
    expect(cardsFor(bare, DATA).map((c) => c.id)).toEqual(['hello', 'big', 'rhythm', 'personality', 'summary']);
  });

  it('each card has a gradient of its own, in card order', () => {
    expect(cardsFor(FULL, DATA).map((c) => c.theme)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  });

  it('Bands: the top band, how many, the share as a table, and the new band', () => {
    const b = show('bands');
    expect(b.textContent).toContain('20m');
    expect(b.textContent).toContain('3 bands');
    const t = screen.getByRole('table', { name: 'Contacts per band' });
    expect(within(t).getByRole('row', { name: /40m 300 20%/ })).toBeTruthy();
    expect(b.textContent).toContain('New this year: 2m');
    expect(b.textContent).toContain('20m was your favourite band.');
  });

  it('Modes: the top mode and the CW, phone and digital split in words', () => {
    const b = show('modes');
    expect(b.textContent).toContain('SSB');
    expect(b.textContent).toContain('CW 20%');
    expect(b.textContent).toContain('Phone 60%');
    expect(b.textContent).toContain('Digital 20%');
    expect(b.textContent).toContain('New this year: FT8');
  });

  it('Around the world: countries, continents, zones, top countries with flags, and the map in words', () => {
    const b = show('world');
    expect(b.textContent).toContain('42 countries');
    expect(b.textContent).toContain('3 continents');
    expect(b.textContent).toContain('12 CQ zones');
    const top = screen.getByRole('list', { name: 'Your top countries' });
    expect(
      within(top)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['France 200', 'Germany 150']);
    expect(b.querySelector('img[src="/flags/fr.png"]')).toBeTruthy();
    expect(b.querySelector('svg[aria-hidden="true"] .wrap-map-worked')).toBeTruthy();
  });

  it('the all-continents badge', () => {
    const b = show('world', { ...FULL, world: { ...FULL.world!, allContinents: true, continents: ['AF', 'AS', 'EU', 'NA', 'OC', 'SA'] } });
    expect(b.textContent).toContain('Worked all continents');
  });

  it('New for you', () => {
    const b = show('newForYou');
    expect(b.textContent).toContain('1 new country');
    expect(b.textContent).toContain('1 new CQ zone');
    expect(b.textContent).toContain('4 new squares');
  });

  it('Furthest contact in kilometres and miles, with whom, the band, and km per watt', () => {
    const b = show('furthest');
    expect(b.textContent).toContain('9,567 km');
    expect(b.textContent).toContain('5,945 miles');
    expect(b.textContent).toContain('JA1AAA on 20m');
    expect(b.textContent).toContain('96 km per watt');
  });

  it('Rarest catch, with its flag', () => {
    const b = show('rarest');
    expect(b.textContent).toContain('Japan');
    expect(b.querySelector('img[src="/flags/jp.png"]')).toBeTruthy();
  });

  it('QSO buddy and club members worked', () => {
    const b = show('buddy');
    expect(b.textContent).toContain('M0AAA');
    expect(b.textContent).toContain('12 contacts');
    expect(b.textContent).toContain('7 club members worked');
  });

  it('Grid squares, with the squares in words', () => {
    const b = show('grids');
    expect(b.textContent).toContain('3 squares');
    expect(within(screen.getByRole('list', { name: 'Your squares' })).getAllByRole('listitem')).toHaveLength(3);
  });

  it('Out and about leaves out the kinds with none', () => {
    const b = show('outdoors');
    expect(b.textContent).toContain('12 POTA parks');
    expect(b.textContent).toContain('3 SOTA summits');
    expect(b.textContent).toContain('1 IOTA island');
    expect(b.textContent).toContain('2 satellite contacts');
    expect(b.textContent).not.toContain('WWFF');
  });

  it('Your schemes: place, award, fun awards and certificates, linking to the results', () => {
    const b = show('schemes');
    expect(b.textContent).toContain('Scrabble 2026');
    expect(b.textContent).toContain('2nd');
    expect(b.textContent).toContain('Runner-up');
    expect(b.textContent).toContain('Night Owl');
    expect(screen.getByRole('link', { name: /Scrabble 2026/ }).getAttribute('href')).toBe('/contests/scrabble-2026/results');
  });

  it('Your on-air personality: the name and its kind description', () => {
    const b = show('personality');
    expect(b.textContent).toContain('The Band Hopper');
    expect(b.textContent).toContain('Why stay on one band');
  });

  it('no confetti with reduced motion', () => {
    const b = show('schemes');
    expect(b.querySelector('.wrap-confetti')).toBeNull();
  });
});

/** 033 T005 (contracts/ui.md "Entrances"): the hooks the entrance keyframes use, and the words there from the start. */
describe('the cards’ entrance hooks', () => {
  beforeEach(() => vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })));
  afterEach(() => vi.unstubAllGlobals());

  const indexes = (els: NodeListOf<Element>) => [...els].map((e) => e.getAttribute('data-i'));

  it('rhythm: the month bars are numbered 0–11', () => {
    const b = show('rhythm');
    expect(indexes(b.querySelectorAll('.wrap-bar'))).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11']);
  });

  it('bands: the slices and legend items are numbered', () => {
    const b = show('bands');
    expect([...b.querySelectorAll('.wrap-slice')].map((e) => e.getAttribute('data-slice'))).toEqual(['0', '1', '2']);
    expect(indexes(b.querySelectorAll('.wrap-legend li'))).toEqual(['0', '1', '2']);
  });

  it('bands: past six, the smallest share one slice, so no two slices share a colour', () => {
    const ten: [string, number][] = [
      ['160m', 40],
      ['80m', 20],
      ['40m', 150],
      ['20m', 300],
      ['17m', 10],
      ['15m', 5],
      ['10m', 8],
      ['6m', 4],
      ['2m', 3],
      ['13cm', 2],
    ];
    expect(topShares(ten)).toEqual([
      ['20m', 300],
      ['40m', 150],
      ['160m', 40],
      ['80m', 20],
      ['17m', 10],
      ['5 more bands', 22],
    ]);
    expect(topShares(ten.slice(0, 3))).toEqual([
      ['40m', 150],
      ['160m', 40],
      ['80m', 20],
    ]);
  });

  it('modes: the split bars are numbered', () => {
    const b = show('modes');
    expect(indexes(b.querySelectorAll('.wrap-split li'))).toEqual(['0', '1', '2']);
  });

  it('world: each worked place carries its west-to-east band', () => {
    const b = show('world');
    // F at 2°E → band 12, DL at 10°E → 12, JA at 138°E → 21
    expect([...b.querySelectorAll('.wrap-map-worked')].map((e) => e.getAttribute('data-lon'))).toEqual(['12', '12', '21']);
    expect(indexes(b.querySelectorAll('.wrap-top li'))).toEqual(['0', '1']);
  });

  it('new for you and outdoors: the facts are numbered', () => {
    expect(indexes(show('newForYou').querySelectorAll('.wrap-facts li'))).toEqual(['0', '1', '2']);
  });

  it('schemes: the entries are numbered', () => {
    expect(indexes(show('schemes').querySelectorAll('.wrap-schemes li'))).toEqual(['0']);
  });

  it('summary: the figures are numbered, with a burst behind them', () => {
    const b = show('summary');
    expect(indexes(b.querySelectorAll('.wrap-summary > div'))).toEqual(['0', '1', '2', '3', '4', '5']);
    expect(b.querySelector('.wrap-burst')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('buddy: the two callsigns come from either side', () => {
    const b = show('buddy');
    expect(b.querySelector('.wrap-buddy-me')?.textContent).toBe('G4WRA');
    expect(b.querySelector('.wrap-buddy-them')?.textContent).toBe('M0AAA');
    expect(b.querySelector('.wrap-buddy-link')).not.toBeNull();
  });

  it('the words are on every card from the start, before any timer runs', () => {
    for (const id of ['big', 'world', 'furthest', 'grids']) {
      const b = show(id);
      // The count-up hides its moving digits; the final figure is there for screen readers at once.
      expect(b.querySelector('.wrap-figure .visually-hidden')?.textContent).toMatch(/\d/);
      b.innerHTML = '';
    }
    const s = show('summary');
    expect(s.textContent).toContain('1,500');
    expect(s.textContent).toContain('42');
  });
});
