/** 007 T040 (US5): the certificate page, verification and "Your certificates". */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { apiError, CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';

const signedOut = { 'GET /config': () => ({ json: CONFIG }), 'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }) };
const AWARD = {
  ref: 'ABCDEFGHJKMN',
  kind: 'award',
  club: 'Test Radio Club',
  contest: { id: 'wae-2027', title: 'Worked All Europe 2027' },
  callsign: 'G4OED',
  award: 'Overall Winner',
  place: 1,
  score: 214,
  boards: null,
  revision: 1,
  publishedAt: '2027-12-19T19:00:00Z',
  supersededIn: null,
  theme: { name: 'classic' },
};
const TILES = { name: 'tiles', tiles: { values: { A: 1, D: 2, E: 1, G: 2, O: 1, R: 1, S: 1, C: 3, H: 4, I: 1, N: 1, T: 1, L: 1 }, digits: 'face' } };
const FUN = {
  ...AWARD,
  ref: 'CDEFGHJKMNPQ',
  kind: 'fun',
  award: 'THE GRINDER',
  place: 1,
  score: null,
  figure: '18,534 QSOs',
  joint: false,
  unofficial: true,
};

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

describe('certificate page', () => {
  it('shows the certificate, prints it, and says how to keep a PDF copy', async () => {
    window.history.replaceState(null, '', '/certificates/ABCDEFGHJKMN');
    fakeApi({ ...signedOut, 'GET /certificates/ABCDEFGHJKMN': () => ({ json: { ...AWARD, flag: 'gb-eng' } }) });
    const print = vi.fn();
    vi.stubGlobal('print', print);
    window.print = print;
    render(<App />);
    const cert = await screen.findByRole('article', { name: 'Certificate of achievement for G4OED' });
    for (const text of [
      'Test Radio Club',
      'Certificate of achievement',
      'Worked All Europe 2027',
      'G4OED',
      'Overall Winner: 1st with 214 points',
      'Results published 19 December 2027',
    ])
      expect(within(cert).getByText(text)).toBeTruthy();
    expect(within(cert).getByText(/^Verify at .*\/verify\/ABCDEFGHJKMN$/)).toBeTruthy();
    expect(document.querySelector('.flag')).toBeNull(); // 028: never a flag on a certificate, even with a flag in the data
    expect(screen.getByText('To keep a copy, choose Save as PDF in the print dialog.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(print).toHaveBeenCalled();
  });

  it('a participation certificate lists the boards; a superseded one says so', async () => {
    window.history.replaceState(null, '', '/certificates/BCDEFGHJKMNP');
    fakeApi({
      ...signedOut,
      'GET /certificates/BCDEFGHJKMNP': () => ({
        json: {
          ...AWARD,
          ref: 'BCDEFGHJKMNP',
          kind: 'participation',
          award: null,
          place: null,
          boards: [{ title: 'Overall', rank: 2, total: 180 }],
          supersededIn: 2,
        },
      }),
    });
    render(<App />);
    const cert = await screen.findByRole('article', { name: 'Certificate of participation for G4OED' });
    expect(within(cert).getByText('Overall: 2nd, 180 points')).toBeTruthy();
    expect(screen.getByText(/Revision 2 of the results changed this certificate/)).toBeTruthy();
  });

  it('an unknown or private certificate is not found', async () => {
    window.history.replaceState(null, '', '/certificates/ZZZZZZZZZZZZ');
    fakeApi({ ...signedOut, 'GET /certificates/ZZZZZZZZZZZZ': () => apiError(404, 'NOT_FOUND', 'No certificate has this reference.') });
    render(<App />);
    expect(await screen.findByText(/No certificate has this reference/)).toBeTruthy();
  });
});

describe('fun certificates (026 US3)', () => {
  it('shows the fun award, its figure, "Unofficial" and "Joint" when shared', async () => {
    window.history.replaceState(null, '', '/certificates/CDEFGHJKMNPQ');
    fakeApi({ ...signedOut, 'GET /certificates/CDEFGHJKMNPQ': () => ({ json: { ...FUN, joint: true } }) });
    render(<App />);
    const cert = await screen.findByRole('article', { name: 'Unofficial fun award for G4OED' });
    for (const text of [
      'Test Radio Club',
      'THE GRINDER',
      'G4OED',
      '18,534 QSOs',
      'Joint winner',
      'Worked All Europe 2027',
      'Results published 19 December 2027',
    ])
      expect(within(cert).getByText(text)).toBeTruthy();
    expect(within(cert).getByText(/Unofficial/, { selector: '.certificate__ribbon' })).toBeTruthy();
    expect(within(cert).queryByText(/points/)).toBeNull();
  });

  it('the print-all page shows every fun certificate, one to a page, with a Print all button', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/fun-certificates');
    fakeApi({
      ...signedOut,
      'GET /contests/wae-2027/fun-certificates': () => ({
        json: {
          contest: { id: 'wae-2027', title: 'Worked All Europe 2027' },
          revision: 1,
          certificates: [FUN, { ...FUN, ref: 'DEFGHJKMNPQR', callsign: 'M0ABC', award: 'NIGHT OWL', figure: '412 QSOs after dark' }],
        },
      }),
    });
    const print = vi.fn();
    window.print = print;
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Fun certificates: Worked All Europe 2027' })).toBeTruthy();
    const certs = screen.getAllByRole('article');
    expect(certs).toHaveLength(2);
    expect(within(certs[1]!).getByText('NIGHT OWL')).toBeTruthy();
    expect(certs[0]!.closest('.fun-certificates')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Print all' }));
    expect(print).toHaveBeenCalled();
  });

  it('the print-all page says when the results are not final', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/fun-certificates');
    fakeApi({ ...signedOut, 'GET /contests/wae-2027/fun-certificates': () => apiError(404, 'NOT_FOUND', 'The results are not final yet.') });
    render(<App />);
    expect(await screen.findByText(/The results are not final yet/)).toBeTruthy();
  });

  it('prints on A4 landscape, one certificate to a page', () => {
    const css = readFileSync(resolve(process.cwd(), 'apps/web/src/styles.css'), 'utf8');
    expect(css).toMatch(/@page\s*\{\s*size:\s*A4 landscape;/);
    expect(css).toMatch(/\.fun-certificates \.certificate\s*\{[^}]*break-after:\s*page;/);
  });
});

describe('certificate themes (026 US6)', () => {
  const show = async (json: unknown) => {
    window.history.replaceState(null, '', '/certificates/CDEFGHJKMNPQ');
    fakeApi({ ...signedOut, 'GET /certificates/CDEFGHJKMNPQ': () => ({ json }) });
    render(<App />);
    return screen.findByRole('article');
  };

  it.each(['tiles', 'bingo', 'outdoors', 'distance', 'classic'])('the %s theme has its class, and a fun certificate is still unofficial', async (name) => {
    const theme = name === 'tiles' ? TILES : { name };
    const cert = await show({ ...FUN, theme });
    expect(cert.classList.contains(`certificate--${name}`)).toBe(true);
    expect(within(cert).getByText(/Unofficial/, { selector: '.certificate__ribbon' })).toBeTruthy();
    expect(within(cert).getByText('G4OED')).toBeTruthy();
  });

  it('the tiles theme spells the callsign in tiles with their values, and keeps the plain callsign for screen readers', async () => {
    const cert = await show({ ...AWARD, theme: TILES });
    const tiles = cert.querySelector('.certificate__callsign .tiles')!;
    expect(tiles.getAttribute('aria-hidden')).toBe('true');
    expect([...tiles.querySelectorAll('.tile')].map((t) => t.textContent)).toEqual(['G2', '44', 'O1', 'E1', 'D2']);
    expect(within(cert).getByText('G4OED').className).toBe('visually-hidden');
    expect(cert.querySelector('.certificate__art')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('the tiles theme spells a fun award’s name in tiles too', async () => {
    const cert = await show({ ...FUN, theme: TILES });
    const label = cert.querySelector('.certificate__fun-label .word-tiles')!;
    expect(label.textContent).toContain('G2R1I1N1D2E1R1');
    expect(within(cert).getByText('THE GRINDER').className).toBe('visually-hidden');
  });

  it('the classic theme has its frame and a faint world map, its continents picked out (2026-12-12)', async () => {
    const cert = await show({ ...AWARD, theme: { name: 'classic', continents: ['EU'] } });
    expect(cert.classList.contains('certificate--classic')).toBe(true);
    expect(cert.querySelector('.certificate__art')?.getAttribute('aria-hidden')).toBe('true');
    const map = cert.querySelector('.certificate__map');
    expect(map?.getAttribute('aria-hidden')).toBe('true');
    expect(map?.querySelectorAll('.cert-map-own')).toHaveLength(1);
    expect(map?.querySelectorAll('.cert-map-land')).toHaveLength(5);
    expect(cert.querySelector('.tiles')).toBeNull();
  });

  it('only the classic theme has the map', async () => {
    const cert = await show({ ...AWARD, theme: { name: 'bingo' } });
    expect(cert.querySelector('.certificate__map')).toBeNull();
  });

  it('every certificate has a QR code for its verify page and a rosette with the place', async () => {
    const cert = await show({ ...AWARD, place: 2 });
    expect(within(cert).getByRole('img', { name: 'QR code for the verification page' })).toBeTruthy();
    expect(within(cert).getByText('Scan to verify')).toBeTruthy();
    const rosette = cert.querySelector('.certificate__rosette');
    expect(rosette?.closest('[aria-hidden="true"]')).toBeTruthy();
    expect(rosette?.querySelector('.cert-metal-silver')).toBeTruthy();
    expect(rosette?.textContent).toContain('2nd');
  });

  it('shows the club logo when the site has one, with the club name still in text', async () => {
    window.history.replaceState(null, '', '/certificates/CDEFGHJKMNPQ');
    fakeApi({
      ...signedOut,
      'GET /config': () => ({ json: { ...CONFIG, clubLogoUrl: '/api/v1/club/logo?v=7' } }),
      'GET /certificates/CDEFGHJKMNPQ': () => ({ json: AWARD }),
    });
    render(<App />);
    const cert = await screen.findByRole('article');
    expect(cert.querySelector('img.certificate__logo')?.getAttribute('src')).toBe('/api/v1/club/logo?v=7');
    expect(within(cert).getByText('Test Radio Club')).toBeTruthy();
  });
});

describe('verify page', () => {
  it('looks up a typed reference and reports valid, superseded or unknown', async () => {
    window.history.replaceState(null, '', '/verify');
    fakeApi({
      ...signedOut,
      'GET /verify/ABCDEFGHJKMN': () => ({
        json: {
          ref: 'ABCDEFGHJKMN',
          valid: true,
          kind: 'award',
          contest: 'Worked All Europe 2027',
          callsign: 'G4OED',
          award: 'Overall Winner',
          place: 1,
          score: 214,
          boards: null,
          revision: 1,
          current: { revision: 2, same: false, result: 'G4OED no longer holds this award.' },
        },
      }),
      'GET /verify/0000000000ZZ': () => ({ json: { ref: '0000000000ZZ', valid: false } }),
    });
    render(<App />);
    await userEvent.type(await screen.findByLabelText('Certificate reference'), 'ABCDEFGHJKMN');
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));
    const status = screen.getByRole('status');
    expect(await within(status).findByText(/Valid: certificate of achievement for/)).toBeTruthy();
    expect(within(status).getByText('Issued with revision 1 of the results. Revision 2 changed it: G4OED no longer holds this award.')).toBeTruthy();
    await userEvent.clear(screen.getByLabelText('Certificate reference'));
    await userEvent.type(screen.getByLabelText('Certificate reference'), '0000000000ZZ');
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await within(screen.getByRole('status')).findByText('No certificate has this reference.')).toBeTruthy();
  });

  it('says a fun certificate is an unofficial fun award', async () => {
    window.history.replaceState(null, '', '/verify/CDEFGHJKMNPQ');
    fakeApi({
      ...signedOut,
      'GET /verify/CDEFGHJKMNPQ': () => ({
        json: {
          ref: 'CDEFGHJKMNPQ',
          valid: true,
          kind: 'fun',
          contest: 'Worked All Europe 2027',
          callsign: 'G4OED',
          award: 'THE GRINDER',
          place: 1,
          score: null,
          boards: null,
          revision: 1,
          current: { revision: 1, same: true },
          figure: '18,534 QSOs',
          joint: false,
          unofficial: true,
        },
      }),
    });
    render(<App />);
    const status = screen.getByRole('status');
    expect(await within(status).findByText(/Valid: unofficial fun award, THE GRINDER, for/)).toBeTruthy();
    expect(within(status).getByText(/18,534 QSOs/)).toBeTruthy();
    expect(within(status).getByText('Unofficial fun awards are for fun and don’t affect the results.')).toBeTruthy();
  });
});

describe('account page', () => {
  it('lists the entrant’s certificates in a final contest', async () => {
    window.history.replaceState(null, '', '/account');
    fakeApi({
      'GET /config': () => ({ json: CONFIG }),
      'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }),
      'GET /me': () => ({
        json: {
          principal: PRINCIPAL,
          aliases: [],
          aliasRequests: [],
          entries: [
            {
              contestId: 'wae-2027',
              title: 'Worked All Europe 2027',
              status: 'active',
              group: null,
              declarations: {},
              enteredAt: '2027-01-02T00:00:00Z',
              firstUploadAt: '2027-02-01T00:00:00Z',
            },
          ],
          sessions: [],
        },
      }),
      'GET /contests/wae-2027/certificates/mine': () => ({
        json: {
          certificates: [
            { ref: 'ABCDEFGHJKMN', kind: 'award', award: 'Overall Winner', place: 1 },
            { ref: 'BCDEFGHJKMNP', kind: 'participation', award: null, place: null },
            { ref: 'CDEFGHJKMNPQ', kind: 'fun', award: 'THE GRINDER', place: 1 },
          ],
        },
      }),
    });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Your certificates in Worked All Europe 2027' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Overall Winner, 1st' }).getAttribute('href')).toBe('/certificates/ABCDEFGHJKMN');
    expect(screen.getByRole('link', { name: 'Certificate of participation' }).getAttribute('href')).toBe('/certificates/BCDEFGHJKMNP');
    expect(screen.getByRole('link', { name: 'THE GRINDER (unofficial fun award)' }).getAttribute('href')).toBe('/certificates/CDEFGHJKMNPQ');
  });
});
