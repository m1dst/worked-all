/** 031 T020 (contracts/email.md; FR-005–FR-005e, FR-006): rendering an issue. */
import { assertEmailSafe } from '@sdarc/radio-kit/email';
import { describe, expect, it } from 'vitest';
import type { IssueFacts } from '../../src/newsletter/facts.js';
import { dateRange, deltaNote, ordinal, renderIssue, renderTest, subjectOf } from '../../src/newsletter/render.js';

const ORIGIN = 'https://wa.club.example';
const club = { name: 'Our club' };

function fullFacts(over: Partial<IssueFacts> = {}): IssueFacts {
  return {
    week: '2027-W09',
    from: '2027-03-01',
    to: '2027-03-07',
    gatheredAt: 1_803_000_000,
    quiet: false,
    numbers: { contacts: { now: 1234, before: 1100 }, uploaders: { now: 17, before: 17 }, uploads: { now: 40, before: 0 } },
    moves: [
      {
        scheme: 'dxcc-2027',
        title: 'DXCC 2027',
        path: '/contests/dxcc-2027',
        leader: 'G4LDR',
        climbers: [{ callsign: 'G4XYZ', from: 7, to: 3 }],
        more: 2,
      },
    ],
    newOnBoard: { items: [{ callsign: 'M0NEW', label: 'Andorra · 6m', scheme: 'dxcc-2027' }], more: 12, path: '/contests/dxcc-2027' },
    catch: { callsign: 'M0ABC', label: 'Bhutan · 20m', scheme: 'dxcc-2027', holders: 1 },
    welcome: { callsigns: ['2E0WEL'], more: 0 },
    complete: { items: [{ callsign: 'G0SET', what: 'all 12 months', scheme: 'dxcc-2027' }], more: 0 },
    nearly: {
      items: [{ callsign: 'G0NRY', target: 'every European country', needed: 2, missing: ['Andorra', 'Monaco'], percent: 96, scheme: 'dxcc-2027' }],
      more: 0,
    },
    comingUp: [{ at: '2027-03-13', text: 'Uploads close for Scrabble 2027', path: '/contests/scrabble-2027' }],
    results: [
      {
        scheme: 'scrabble-2026',
        title: 'Scrabble 2026',
        path: '/contests/scrabble-2026/results',
        winners: [{ title: 'Overall winner', callsign: 'G4WIN' }],
        fun: [{ title: 'Night owl', callsigns: ['M0OWL'] }],
      },
    ],
    leaderboards: [{ title: 'DXCC 2027', path: '/contests/dxcc-2027' }],
    ...over,
  };
}

describe('render helpers', () => {
  it('names the week as the subject does', () => {
    expect(dateRange('2027-03-01', '2027-03-07')).toBe('1–7 March');
    expect(dateRange('2027-03-29', '2027-04-04')).toBe('29 March – 4 April');
    expect(dateRange('2026-12-28', '2027-01-03')).toBe('28 December 2026 – 3 January 2027');
    expect(subjectOf({ from: '2027-03-01', to: '2027-03-07' })).toBe('Worked All this week: 1–7 March');
    expect(subjectOf({ from: '2027-01-04', to: '2027-01-10', wrapped: { year: 2026, path: '/wrapped/2026' } })).toBe(
      'Worked All this week: our 2026 on the air',
    );
  });
  it('words a change and a place', () => {
    expect(deltaNote({ now: 112, before: 100 })).toBe('▲ 12%');
    expect(deltaNote({ now: 97, before: 100 })).toBe('▼ 3%');
    expect(deltaNote({ now: 5, before: 5 })).toBe('same as last week');
    expect(deltaNote({ now: 5, before: 0 })).toBe('none last week');
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st']);
  });
});

describe('renderIssue', () => {
  it('puts the sections in order, each figure in both versions', () => {
    const r = renderIssue(fullFacts(), 'Field Day on Saturday!\nBring a flask.', club, ORIGIN);
    const order = [
      'From the organiser',
      'contacts',
      'On the move',
      'New on the board',
      'Catch of the week',
      'Welcome',
      'Set complete!',
      'Nearly there',
      'Coming up',
      'Results',
      'Leaderboards',
    ];
    const column = r.html.slice(r.html.indexOf('class="wa-col"'));
    const at = order.map((h) => column.indexOf(h));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(r.html).toContain('Field Day on Saturday!<br>Bring a flask.');
    for (const figure of [
      '1,234',
      '17',
      '40',
      '▲ 12%',
      'same as last week',
      'G4LDR',
      'G4XYZ up 4 to 3rd',
      'M0NEW: Andorra · 6m',
      'and 12 more',
      'Only 1 member has it.',
      '2E0WEL',
      'G0SET completed all 12 months',
      'needs 2: Andorra, Monaco',
      'Sat 13 March',
      'G4WIN',
      'M0OWL',
    ]) {
      expect(r.html, figure).toContain(figure);
      expect(r.text, figure).toContain(figure);
    }
    expect(r.text).toContain('THE WEEK IN NUMBERS');
    expect(r.text).toContain(`<${ORIGIN}/contests/dxcc-2027>`);
  });

  it('leaves out empty sections', () => {
    const rest = fullFacts({ moves: [], comingUp: [], results: [] });
    for (const k of ['newOnBoard', 'catch', 'welcome', 'complete', 'nearly'] as const) delete rest[k];
    const r = renderIssue(rest, null, club, ORIGIN);
    for (const h of [
      'From the organiser',
      'On the move',
      'New on the board',
      'Catch of the week',
      'Welcome',
      'Set complete!',
      'Nearly there',
      'Coming up',
      'Results',
    ])
      expect(r.html, h).not.toContain(h);
    expect(r.html).toContain('Leaderboards');
  });

  it('leads with Year on the Air in its week', () => {
    const r = renderIssue(fullFacts({ wrapped: { year: 2026, path: '/wrapped/2026' } }), 'A note', club, ORIGIN);
    expect(r.subject).toBe('Worked All this week: our 2026 on the air');
    expect(r.html.indexOf('Our 2026 on the air')).toBeLessThan(r.html.indexOf('From the organiser'));
    expect(r.html).toContain(`href="${ORIGIN}/wrapped/2026"`);
  });

  it('a short issue for a quiet week: note, Coming up, Results and leaderboards only', () => {
    const r = renderIssue(fullFacts({ quiet: true }), 'Quiet one', club, ORIGIN, { short: true });
    for (const h of ['From the organiser', 'Coming up', 'Results', 'Leaderboards']) expect(r.html, h).toContain(h);
    for (const h of ['On the move', 'Catch of the week', 'Welcome', 'Nearly there', '1,234']) expect(r.html, h).not.toContain(h);
  });

  it('escapes every database value and keeps every link and picture on the site', () => {
    const evil = '<b>G4"X</b>';
    const r = renderIssue(
      fullFacts({ welcome: { callsigns: [evil], more: 0 }, leaderboards: [{ title: evil, path: '/contests/x' }] }),
      '<script>alert(1)</script>',
      { name: 'A & B <club>', logo: { path: '/api/v1/club/logo?v=1', width: 144, height: 48 } },
      ORIGIN,
    );
    expect(r.html).not.toContain('<b>G4');
    expect(r.html).not.toContain('<script>');
    expect(r.html).toContain('&lt;b&gt;G4&quot;X&lt;/b&gt;');
    for (const href of r.html.match(/href="[^"]*"/g) ?? []) expect(href.startsWith(`href="${ORIGIN}/`), href).toBe(true);
    expect(r.html).toContain(`<img src="${ORIGIN}/api/v1/club/logo?v=1" width="144" height="48" alt="A &amp; B &lt;club&gt;"`);
    assertEmailSafe(r.html);
  });

  it('shows the club name as text without a logo', () => {
    const r = renderIssue(fullFacts(), null, club, ORIGIN);
    expect(r.html).not.toContain('<img');
    expect(r.html).toContain('Our club');
  });

  it('stays under 100 KB for 300 members’ worth of facts', () => {
    const calls = Array.from({ length: 300 }, (_, i) => `M${i}ABC`);
    const r = renderIssue(
      fullFacts({
        welcome: { callsigns: calls.slice(0, 5), more: 295 },
        moves: Array.from({ length: 6 }, (_, k) => ({
          scheme: `s${k}`,
          title: `Scheme ${k}`,
          path: `/contests/s${k}`,
          leader: calls[k]!,
          climbers: calls.slice(0, 5).map((c, i) => ({ callsign: c, from: 50 + i, to: i + 1 })),
          more: 100,
        })),
        comingUp: Array.from({ length: 20 }, (_, i) => ({ at: '2027-03-13', text: `Thing ${i}`, path: '/contests/x' })),
      }),
      'x'.repeat(1000),
      club,
      ORIGIN,
    );
    expect(new TextEncoder().encode(r.html).length).toBeLessThan(100 * 1024);
  });
});

describe('renderTest', () => {
  it('is the header, the test line and the footer', () => {
    const r = renderTest(club, ORIGIN, 1_803_000_000);
    expect(r.html).toContain('This is a test from Our club&#39;s Worked All site. The newsletter goes out on Mondays at 07:00 UTC.');
    expect(r.text).toContain('Mondays at 07:00 UTC');
    expect(r.html).toContain(`Sent by Our club&#39;s Worked All site, ${ORIGIN}.`);
  });
});
