/** 029 T020 (contracts/ui.md "Home banner"): the Year on the Air banner on the home page. */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';

const HOME = (wrapped: { year: number } | null) => ({ json: { contests: [], activity: [], winners: [], wrapped } });
const me = (signedIn: boolean) => ({
  'GET /config': () => ({ json: CONFIG }),
  'GET /auth/me': () => ({ json: { authenticated: signedIn, principal: signedIn ? PRINCIPAL : null } }),
});

describe('the Year on the Air banner', () => {
  beforeEach(() => window.history.pushState(null, '', '/'));

  it('a signed-in member with a story sees "Your <year> on the air is here", linking to it', async () => {
    fakeApi({ ...me(true), 'GET /home': () => HOME({ year: 2026 }), 'GET /wrapped/2026/G4OED': () => ({ json: { status: 'ok' } }) });
    render(<App />);
    const link = await screen.findByRole('link', { name: 'Your 2026 on the air is here' });
    expect(link.getAttribute('href')).toBe('/wrapped/2026/G4OED');
  });

  it("anyone else sees the club's year, linking to the club card", async () => {
    fakeApi({ ...me(false), 'GET /home': () => HOME({ year: 2026 }) });
    render(<App />);
    const link = await screen.findByRole('link', { name: "Test Club's 2026 on the air" });
    expect(link.getAttribute('href')).toBe('/wrapped/2026');
  });

  it("a signed-in member without a story sees the club's", async () => {
    fakeApi({ ...me(true), 'GET /home': () => HOME({ year: 2026 }), 'GET /wrapped/2026/G4OED': () => ({ json: { status: 'none', year: 2026 } }) });
    render(<App />);
    expect(await screen.findByRole('link', { name: "Test Club's 2026 on the air" })).toBeTruthy();
  });

  it('can be dismissed for the visit', async () => {
    fakeApi({ ...me(false), 'GET /home': () => HOME({ year: 2026 }) });
    const { unmount } = render(<App />);
    await screen.findByRole('link', { name: "Test Club's 2026 on the air" });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('link', { name: "Test Club's 2026 on the air" })).toBeNull();
    unmount();
    render(<App />);
    await screen.findByRole('heading', { name: 'Contests' });
    expect(screen.queryByRole('link', { name: "Test Club's 2026 on the air" })).toBeNull();
  });

  it('is not there when no edition is showing', async () => {
    fakeApi({ ...me(false), 'GET /home': () => HOME(null) });
    render(<App />);
    await screen.findByText('There are no contests to enter at the moment.');
    expect(screen.queryByRole('link', { name: /on the air/ })).toBeNull();
  });
});
