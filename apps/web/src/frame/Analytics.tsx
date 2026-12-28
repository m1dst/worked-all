/**
 * Cloudflare Web Analytics (041, ADR-0044): counts visits without cookies or browser storage. The
 * script is loaded only when the installation sets a site token; it follows page changes by itself.
 */
import { useEffect } from 'react';
import { useConfig } from '../lib/app-state.js';

export const BEACON = 'https://static.cloudflareinsights.com/beacon.min.js';

export function Analytics() {
  const token = useConfig()?.analyticsToken;
  useEffect(() => {
    // Once per page load: the script can't be unloaded, and a second copy would count twice.
    if (!token || document.querySelector('script[data-cf-beacon]')) return;
    const s = document.createElement('script');
    s.type = 'module';
    s.src = BEACON;
    s.dataset.cfBeacon = JSON.stringify({ token });
    document.head.appendChild(s);
  }, [token]);
  return null;
}
