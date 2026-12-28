/** 041: the privacy page says whether visits are counted, and the script loads only when they are. */
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider } from '@sdarc/radio-kit/web';
import { Analytics, BEACON } from '../frame/Analytics.js';
import { AppStateProvider } from '../lib/app-state.js';
import { CONFIG, fakeApi } from '../test-api.js';
import Privacy from './Privacy.js';

const TOKEN = '0123456789abcdef0123456789abcdef';
const beacons = () => [...document.querySelectorAll<HTMLScriptElement>('script[data-cf-beacon]')];

function show(config: object) {
  fakeApi({ 'GET /config': () => ({ json: { ...CONFIG, ...config } }), 'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }) });
  const tree = (
    <AppStateProvider>
      <RouterProvider>
        <Analytics />
        <Privacy />
      </RouterProvider>
    </AppStateProvider>
  );
  return render(tree);
}

describe('privacy and visit counting', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    beacons().forEach((s) => s.remove());
  });

  it('without a token: loads nothing and says there is no analytics service', async () => {
    show({});
    expect((await screen.findByRole('region', { name: 'Counting visits' })).textContent).toContain("doesn't use an analytics service");
    expect(beacons()).toEqual([]);
  });

  it('with a token: loads the script once and describes it, page addresses with callsigns included', async () => {
    const first = show({ analyticsToken: TOKEN });
    const section = await screen.findByRole('region', { name: 'Counting visits' });
    expect(section.textContent).toContain('Cloudflare Web Analytics');
    expect(section.textContent).toContain('Some page addresses contain a callsign');
    await waitFor(() => expect(beacons()).toHaveLength(1));
    expect(beacons()[0]).toMatchObject({ src: BEACON, type: 'module' });
    expect(JSON.parse(beacons()[0]!.dataset.cfBeacon!)).toEqual({ token: TOKEN });
    first.unmount();
    show({ analyticsToken: TOKEN });
    await screen.findByRole('region', { name: 'Counting visits' });
    expect(beacons()).toHaveLength(1);
  });
});
