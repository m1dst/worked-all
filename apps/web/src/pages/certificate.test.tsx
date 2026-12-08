/** 007 T040 (US5): the certificate page, verification and "Your certificates". */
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
    fakeApi({ ...signedOut, 'GET /certificates/ABCDEFGHJKMN': () => ({ json: AWARD }) });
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
          ],
        },
      }),
    });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Your certificates in Worked All Europe 2027' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Overall Winner, 1st' }).getAttribute('href')).toBe('/certificates/ABCDEFGHJKMN');
    expect(screen.getByRole('link', { name: 'Certificate of participation' }).getAttribute('href')).toBe('/certificates/BCDEFGHJKMNP');
  });
});
