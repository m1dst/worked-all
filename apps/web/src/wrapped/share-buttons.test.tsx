/** 029 T032 (US3): "Share my year" on the last card and "Share this card" on every card. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemberYear } from '@worked-all/rules-engine';
import { App } from '../App.js';
import { CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';

const share = vi.hoisted(() => ({
  drawSummaryPicture: vi.fn(async () => new Blob(['s'], { type: 'image/png' })),
  drawCardPicture: vi.fn(async () => new Blob(['c'], { type: 'image/png' })),
  sharePicture: vi.fn(async () => 'downloaded' as const),
}));
vi.mock('./share.js', () => share);

const MEMBER: MemberYear = {
  v: 1,
  callsign: 'G4WRA',
  contacts: 50,
  big: {},
  rhythm: { months: new Array(12).fill(4), top: 1 },
  personality: { id: 'all-rounder' },
  lines: { big: 'Every one of them counted.' },
};
const OK = { json: { status: 'ok', member: MEMBER, year: 2026, period: { from: 1, to: 2 }, club: { name: 'Test Club' }, avatar: { version: 3 } } };

// The story page loads on demand (App.tsx); load it once here so no test pays for compiling it,
// which under a busy full run could take most of a test's 5 s.
beforeAll(async () => {
  await import('./Story.js');
});

// The player listens for keys on the document from an effect that runs just after it first renders,
// so a key pressed the moment the region appears can be lost: press until the card has changed.
async function pressUntil(region: HTMLElement, key: string, card: RegExp, unless?: RegExp) {
  await waitFor(() => {
    if (!unless || screen.queryByText(unless)) fireEvent.keyDown(region, { key });
    expect(screen.getByText(card)).toBeTruthy();
  });
}

describe('sharing pictures', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
    fakeApi({
      'GET /config': () => ({ json: { ...CONFIG, clubLogoUrl: '/api/v1/club/logo?v=2' } }),
      'GET /auth/me': () => ({ json: { authenticated: true, principal: { ...PRINCIPAL, callsign: 'G4WRA' } } }),
      'GET /wrapped/2026/G4WRA': () => OK,
    });
    window.history.pushState(null, '', '/wrapped/2026/G4WRA');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('the member shares their year as one picture', async () => {
    render(<App />);
    const region = await screen.findByRole('region', { name: "G4WRA's 2026 on the air" });
    await pressUntil(region, 'End', /^Card (\d+) of \1$/);
    const shareYear = await screen.findByRole('button', { name: 'Share my year' });
    await act(async () => void fireEvent.click(shareYear));
    expect(share.drawSummaryPicture).toHaveBeenCalledWith({
      member: MEMBER,
      year: 2026,
      club: 'Test Club',
      logoUrl: '/api/v1/club/logo?v=2',
      avatar: { version: 3 },
    });
    expect(share.sharePicture).toHaveBeenCalledWith(expect.any(Blob), 'g4wra-2026.png', `${location.origin}/wrapped/2026/G4WRA`);
    expect(await screen.findByText('Your picture has downloaded.')).toBeTruthy();
  });

  it('any card can be shared on its own', async () => {
    render(<App />);
    const region = await screen.findByRole('region', { name: "G4WRA's 2026 on the air" });
    // The cover has its own share button: reach the second card before pressing it.
    await pressUntil(region, 'ArrowRight', /^Card 2 of \d+$/, /^Card 1 of \d+$/);
    const card = await screen.findByRole('button', { name: 'Share this card' });
    await act(async () => void fireEvent.click(card));
    expect(share.drawCardPicture).toHaveBeenCalledWith({
      headline: '50 contacts',
      line: 'Every one of them counted.',
      theme: 2,
      callsign: 'G4WRA',
      year: 2026,
      club: 'Test Club',
    });
    expect(share.sharePicture).toHaveBeenLastCalledWith(expect.any(Blob), 'g4wra-2026-big.png', `${location.origin}/wrapped/2026/G4WRA`);
  });
});
