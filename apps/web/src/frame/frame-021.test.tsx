/** 021 T018, T023, T028: the club look's components: logo, menu, banner, winner, QRZ link and footer. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi } from '../test-api.js';
import { BrandLogo } from './Layout.js';
import { PageBanner } from './PageBanner.js';
import { QrzLink, qrzUrl } from './QrzLink.js';
import { Winner } from './Winner.js';

const BRANDED = {
  ...CONFIG,
  clubName: 'Anytown ARC',
  clubUrl: 'https://club.example.org',
  clubLogoUrl: '/api/v1/club/logo?v=7',
  clubInvite: { kind: 'email', value: 'organiser@example.org' },
  sourceUrl: 'https://git.example.org/worked-all',
};

function site(config: Record<string, unknown>, version: unknown = { version: '0.1.113', build: 'abc1234-202612051000', builtAt: '2026-12-05T10:00:00Z' }) {
  return fakeApi({
    'GET /config': () => ({ json: config }),
    'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }),
    'GET /home': () => ({ json: { contests: [], activity: [] } }),
    'GET /contests': () => ({ json: [] }),
    'GET /version': () => (version ? { json: version } : { status: 503, json: { error: { code: 'UNAVAILABLE', message: 'x' }, requestId: 't' } }),
  });
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
  window.history.replaceState(null, '', '/');
});
afterEach(() => vi.unstubAllGlobals());

describe('the club logo (US2)', () => {
  it('shows the logo on a plate, linked to the club’s website, with the club’s name as its text', () => {
    render(<BrandLogo config={BRANDED as never} />);
    const img = screen.getByRole('img', { name: 'Anytown ARC' });
    expect(img.getAttribute('src')).toBe('/api/v1/club/logo?v=7');
    expect(img.closest('a')?.getAttribute('href')).toBe('https://club.example.org');
  });

  it('falls back to the club’s name with no logo, or when the image fails', () => {
    const { rerender } = render(<BrandLogo config={{ ...CONFIG, clubName: 'Anytown ARC' } as never} />);
    expect(screen.getByText('Anytown ARC').className).toBe('brand__club');
    rerender(<BrandLogo config={{ ...BRANDED, clubUrl: null } as never} />);
    const img = screen.getByRole('img', { name: 'Anytown ARC' });
    expect(img.closest('a')).toBeNull();
    fireEvent.error(img);
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('Anytown ARC')).toBeTruthy();
  });
});

describe('the menu button (US1)', () => {
  it('says whether it is open, closes on Escape returning focus, and closes when a section is chosen', async () => {
    const user = userEvent.setup();
    site(BRANDED);
    render(<App />);
    const button = await screen.findByRole('button', { name: 'Menu' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-controls')).toBe('site-menu');
    await user.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById('site-menu')!.className).toContain('site-nav--open');
    await user.keyboard('{Escape}');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);
    await user.click(button);
    await user.click(within(document.getElementById('site-menu')!).getByRole('link', { name: 'Hall of Fame' }));
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('offers Register as the red call to action when signed out', async () => {
    site(BRANDED);
    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Register' }).className).toContain('btn--cta');
  });
});

describe('the page banner and winners (US1)', () => {
  it('holds the page’s single focusable h1 and a subtitle, with no label above it (owner, 2026-12-13)', () => {
    const { container } = render(<PageBanner title="Worked All Europe 2025" subtitle="2025 · shown as published at the time" />);
    expect(container.querySelector('.hero__inner')!.firstElementChild!.tagName).toBe('H1');
    const h1 = screen.getByRole('heading', { level: 1, name: 'Worked All Europe 2025' });
    expect(h1.getAttribute('tabindex')).toBe('-1');
    expect(screen.getByText('2025 · shown as published at the time')).toBeTruthy();
  });

  it('marks a winner in words; the cup is hidden from screen readers', () => {
    const { container } = render(<Winner />);
    expect(screen.getByText('Overall winner')).toBeTruthy();
    expect(container.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('QRZ.com links (US3)', () => {
  it('link the home callsign, in a new tab, telling QRZ.com nothing, named for screen readers', () => {
    render(<QrzLink callsign="EA8/G0ZKK/P" />);
    const a = screen.getByRole('link', { name: 'EA8/G0ZKK/P on QRZ.com (opens in a new tab)' });
    expect(a.getAttribute('href')).toBe('https://www.qrz.com/db/G0ZKK');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    expect(a.textContent).toBe('EA8/G0ZKK/P');
    expect(qrzUrl('g0zkk/p')).toBe('https://www.qrz.com/db/G0ZKK');
  });

  it('compact: a small "QRZ" beside a callsign; nothing for a value that isn’t a callsign', () => {
    const { rerender, container } = render(<QrzLink callsign="M0ZAA" compact />);
    expect(screen.getByRole('link', { name: 'QRZ.com page for M0ZAA (opens in a new tab)' }).textContent).toBe('QRZ');
    rerender(<QrzLink callsign="Andover club" compact />);
    expect(container.querySelector('a')).toBeNull();
    rerender(<QrzLink callsign="Andover club" />);
    expect(container.textContent).toBe('Andover club');
    // WCAG 2.5.3: the spoken name starts with the visible text.
    rerender(<QrzLink callsign="G0ZKK">View G0ZKK on QRZ.com</QrzLink>);
    expect(screen.getByRole('link', { name: 'View G0ZKK on QRZ.com (opens in a new tab)' })).toBeTruthy();
  });
});

describe('the footer (US4)', () => {
  it('shows the fixed items, the club’s link, the invitation and the version linked to its source', async () => {
    site(BRANDED);
    render(<App />);
    const footer = await screen.findByRole('contentinfo');
    const f = within(footer);
    expect(f.getByText('Times in UTC.')).toBeTruthy();
    expect(f.getByRole('link', { name: 'Help and rules' })).toBeTruthy();
    expect(f.getByRole('link', { name: 'Privacy' }).getAttribute('href')).toBe('/privacy');
    expect(f.getByRole('link', { name: 'Rules playground' })).toBeTruthy();
    expect(f.getByRole('link', { name: 'Anytown ARC' }).getAttribute('href')).toBe('https://club.example.org');
    expect(f.getByRole('link', { name: 'organiser@example.org' }).getAttribute('href')).toBe(
      'mailto:organiser@example.org?subject=Worked%20All%20for%20our%20club',
    );
    expect(f.getByRole('link', { name: 'Worked All' }).getAttribute('href')).toBe('https://git.example.org/worked-all');
    expect((await f.findByRole('link', { name: 'abc1234' })).getAttribute('href')).toBe('https://git.example.org/worked-all/commit/abc1234');
    expect(f.getByText(/Version 0\.1\.113/).textContent).toMatch(/built 5 Dec 2026, 10:00 UTC/);
  });

  it('without the settings: no links to the club, source or build, no invitation; a failed version leaves the rest', async () => {
    site({ ...CONFIG, clubName: 'Anytown ARC' }, null);
    render(<App />);
    const footer = await screen.findByRole('contentinfo');
    const f = within(footer);
    expect(f.queryByRole('link', { name: 'Anytown ARC' })).toBeNull();
    expect(f.queryByText(/Would your club like/)).toBeNull();
    expect(f.queryByRole('link', { name: 'Worked All' })).toBeNull();
    expect(f.getByText('Times in UTC.')).toBeTruthy();
    await waitFor(() => expect(f.queryByText(/Version/)).toBeNull());
  });

  it('an invitation web page shows as a link', async () => {
    site({ ...CONFIG, clubInvite: { kind: 'url', value: 'https://club.example.org/contact' } });
    render(<App />);
    const f = within(await screen.findByRole('contentinfo'));
    expect(f.getByRole('link', { name: 'Get in touch' }).getAttribute('href')).toBe('https://club.example.org/contact');
  });
});
