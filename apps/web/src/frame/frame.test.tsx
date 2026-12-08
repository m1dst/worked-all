/** 004 T054 (US3 AS4–AS5, FR-036–FR-038; constitution II): the site frame. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi } from '../test-api.js';
import { applyThemeChoice } from './theme-choice.js';

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
  window.history.replaceState(null, '', '/');
  delete document.documentElement.dataset.theme;
  fakeApi({
    'GET /config': () => ({ json: { ...CONFIG, clubName: 'Anytown ARC' } }),
    'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }),
    'GET /contests': () => ({ json: [] }),
    'GET /home': () => ({ json: { contests: [], activity: [] } }),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('the frame', () => {
  it('shows the installation’s club name in the header and the page title', async () => {
    render(<App />);
    expect(await screen.findByText('Anytown ARC', { selector: '.brand__club' })).toBeTruthy();
    await waitFor(() => expect(document.title).toBe('Contests · Anytown ARC Worked All'));
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Contests' }).getAttribute('aria-current')).toBe('page');
  });

  it('starts with a skip link to the main content', async () => {
    render(<App />);
    const skip = screen.getAllByRole('link')[0]!;
    expect(skip.textContent).toBe('Skip to content');
    expect(skip.getAttribute('href')).toBe('#main');
    expect(document.getElementById('main')?.tagName).toBe('MAIN');
  });

  it('has no colour switch: the site follows the device, and a choice the old switch saved is cleared (021)', async () => {
    window.localStorage.setItem('wa:theme', 'dark');
    document.documentElement.dataset.theme = 'dark';
    applyThemeChoice('system'); // what main.tsx does on start
    render(<App />);
    expect(await screen.findByRole('contentinfo')).toBeTruthy();
    expect(screen.queryByLabelText('Colours')).toBeNull();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(window.localStorage.getItem('wa:theme')).toBeNull();
  });

  it('nothing in the site or the Worker names a particular club (constitution II)', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx|css|html)$/.test(p)) files.push(p);
      }
    };
    for (const d of ['apps/web/src', 'apps/web/index.html', 'apps/worker/src']) {
      const p = resolve(process.cwd(), d);
      if (statSync(p).isDirectory()) walk(p);
      else files.push(p);
    }
    expect(files.length).toBeGreaterThan(20);
    const offenders = files.filter(
      (f) => !f.endsWith('frame.test.tsx') && /\bSDARC\b|sdarc\.net/.test(readFileSync(f, 'utf8')) /* the @sdarc/radio-kit package scope is fine */,
    );
    expect(offenders).toEqual([]);
  });
});
