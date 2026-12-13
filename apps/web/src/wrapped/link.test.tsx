/** 029 T030 (US4, contracts/ui.md): the last card's links and "Copy my link". */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemberYear } from '@worked-all/rules-engine';
import { App } from '../App.js';
import { CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';

const MEMBER: MemberYear = {
  v: 1,
  callsign: 'G4WRA',
  contacts: 50,
  big: {},
  rhythm: { months: new Array(12).fill(4), top: 1 },
  personality: { id: 'all-rounder' },
  lines: {},
};
const OK = { json: { status: 'ok', member: MEMBER, year: 2026, period: { from: 1, to: 2 }, club: { name: 'Test Club' }, avatar: null } };
const me = (who: typeof PRINCIPAL | null) => ({
  'GET /config': () => ({ json: CONFIG }),
  'GET /auth/me': () => ({ json: { authenticated: !!who, principal: who } }),
});

async function lastCard(routes: Parameters<typeof fakeApi>[0]) {
  fakeApi(routes);
  window.history.pushState(null, '', '/wrapped/2026/G4WRA');
  render(<App />);
  const region = await screen.findByRole('region', { name: "G4WRA's 2026 on the air" });
  fireEvent.keyDown(region, { key: 'End' });
  return region;
}

describe("the story's last card", () => {
  beforeEach(() => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })));
  afterEach(() => vi.unstubAllGlobals());

  it('the member copies their link', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await lastCard({ ...me({ ...PRINCIPAL, callsign: 'G4WRA' }), 'GET /wrapped/2026/G4WRA': () => OK });
    expect(screen.queryByRole('link', { name: 'See your own' })).toBeNull();
    const copy = await screen.findByRole('button', { name: 'Copy my link' });
    await act(async () => void fireEvent.click(copy));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/wrapped/2026/G4WRA`);
    expect(screen.getByText('Link copied.')).toBeTruthy();
  });

  it("shows the link to copy by hand when the clipboard isn't there", async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined });
    await lastCard({ ...me({ ...PRINCIPAL, callsign: 'G4WRA' }), 'GET /wrapped/2026/G4WRA': () => OK });
    const copy = await screen.findByRole('button', { name: 'Copy my link' });
    await act(async () => void fireEvent.click(copy));
    expect((screen.getByRole('textbox', { name: 'Your link' }) as HTMLInputElement).value).toBe(`${window.location.origin}/wrapped/2026/G4WRA`);
  });

  it("a visitor sees the club's year", async () => {
    await lastCard({ ...me(null), 'GET /wrapped/2026/G4WRA': () => OK });
    expect(screen.getByRole('link', { name: "See the club's year" }).getAttribute('href')).toBe('/wrapped/2026');
    expect(screen.queryByRole('link', { name: 'See your own' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy my link' })).toBeNull();
  });

  it('another signed-in member also sees their own', async () => {
    await lastCard({ ...me(PRINCIPAL), 'GET /wrapped/2026/G4WRA': () => OK });
    expect(screen.getByRole('link', { name: 'See your own' }).getAttribute('href')).toBe(`/wrapped/2026/${PRINCIPAL.callsign}`);
    expect(screen.getByRole('link', { name: "See the club's year" })).toBeTruthy();
  });

  it('the owner still watches their own private story', async () => {
    fakeApi({
      ...me({ ...PRINCIPAL, callsign: 'G4WRA' }),
      'GET /wrapped/2026/G4WRA': () => ({ json: { status: 'private', year: 2026, callsign: 'G4WRA' } }),
      'GET /me/wrapped/2026': () => OK,
    });
    window.history.pushState(null, '', '/wrapped/2026/G4WRA');
    render(<App />);
    expect(await screen.findByRole('region', { name: "G4WRA's 2026 on the air" })).toBeTruthy();
    expect(screen.getByText('Only you can see this: your Year on the Air is private.')).toBeTruthy();
  });
});
