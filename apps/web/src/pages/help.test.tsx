/** 029 T037: the Help page explains Year on the Air: what it covers, who can see it, and how to make it private. */
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider } from '@sdarc/radio-kit/web';
import { Help } from './Help.js';
import { AppStateProvider } from '../lib/app-state.js';
import { CONFIG, fakeApi } from '../test-api.js';

describe('Help: Year on the Air', () => {
  it('is listed on the page and says what it covers, who can see it and how to make it private', () => {
    render(
      <RouterProvider>
        <Help />
      </RouterProvider>,
    );
    expect(screen.getByRole('link', { name: 'Year on the Air' }).getAttribute('href')).toBe('#wrapped');
    const section = screen.getByRole('region', { name: 'Year on the Air' });
    expect(section.textContent).toMatch(/contacts that counted in the club's schemes/);
    expect(section.textContent).toMatch(/anyone with the link can see it/);
    expect(section.textContent).toMatch(/choose Private under Year on the Air/);
    expect(section.querySelector('a[href="/account"]')).toBeTruthy();
  });
});

/** 033 T029 (FR-015): the stories' music is credited when the installation has some. */
describe('Help: the music’s credit', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function helpWith(music: unknown) {
    fakeApi({ 'GET /config': () => ({ json: { ...CONFIG, music } }), 'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }) });
    render(
      <AppStateProvider>
        <RouterProvider>
          <Help />
        </RouterProvider>
      </AppStateProvider>,
    );
    return screen.findByRole('region', { name: 'Year on the Air' });
  }

  it('names the title, artist and licence, and the Music button', async () => {
    const section = await helpWith({ url: '/api/v1/wrapped/music?v=1', title: 'Test Tune', artist: 'Test Band', licence: 'Test Licence' });
    await waitFor(() => expect(section.textContent).toContain('The stories play “Test Tune” by Test Band (Test Licence).'));
    expect(section.textContent).toContain('Music button');
  });

  it('says nothing about music when there is none', async () => {
    const section = await helpWith(null);
    await new Promise((r) => setTimeout(r, 20));
    expect(section.textContent).not.toContain('The stories play');
  });
});

/** 032 T046: a short note on pulling from QRZ.com. */
describe('Help: pulling from QRZ.com', () => {
  it('is listed, says where the key is kept and that the site only reads the logbook', () => {
    render(
      <RouterProvider>
        <Help />
      </RouterProvider>,
    );
    expect(screen.getByRole('link', { name: 'Pulling from QRZ.com' }).getAttribute('href')).toBe('#qrz');
    const section = screen.getByRole('region', { name: 'Pulling from QRZ.com' });
    expect(section.textContent).toMatch(/On this device only/);
    expect(section.textContent).toMatch(/once a day/);
    expect(section.textContent).toMatch(/only reads your logbook/);
    expect(section.textContent).toMatch(/Check for deletions/);
    expect(section.querySelector('a[href="/upload"]')).toBeTruthy();
    expect(section.querySelector('a[href="/account"]')).toBeTruthy();
  });
});
