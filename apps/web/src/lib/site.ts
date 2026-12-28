/** The site's plumbing from radio-kit's `web` module, configured for Worked All (004 research R12). */
import { createApiClient, ERROR_HINTS, rememberedKey } from '@sdarc/radio-kit/web';

/** Worked All's key prefix and browser-storage prefix (001 contracts/product-identity.md). */
export const SITE_IDENTITY = { keyPrefix: 'WA', webStoragePrefix: 'wa:' } as const;

export const api = createApiClient({
  prefix: '/api/v1',
  hints: {
    ...ERROR_HINTS,
    NOT_ON_LIST: 'Registration is open to club members and invited clubs. Ask the organiser if you should be on the list.',
    ENTRY_CLOSED: 'Entry to this contest has closed.',
  },
});

export const keyStore = rememberedKey(SITE_IDENTITY);

export interface PublicPrincipal {
  callsign: string;
  aliases: string[];
  status: 'active' | 'suspended';
  sessionExpiresAt: string;
}

/** 037 (contracts/api.md): the home notice as `/config` sends it. */
export interface SiteNotice {
  title: string;
  text: string;
  url: string;
  linkText: string;
}

export interface SiteConfig {
  clubName: string;
  registrationMode: 'open' | 'lists' | 'allowlist' | 'closed';
  turnstileSiteKey?: string;
  /** 041: the Cloudflare Web Analytics site token; left out when visits aren't counted. */
  analyticsToken?: string;
  /** 021: the club's branding, each optional (older Workers may leave them out). */
  clubUrl?: string | null;
  clubLogoUrl?: string | null;
  clubInvite?: { kind: 'email' | 'url'; value: string } | null;
  sourceUrl?: string | null;
  /** 037: the home notice (a contest run on another site), or null when none shows. */
  notice?: SiteNotice | null;
  /** 033: the Year on the Air soundtrack and its credit, or null when none is set. */
  music?: SiteMusic | null;
}

export interface SiteMusic {
  url: string;
  title: string;
  artist: string;
  licence: string;
}

/** Times as the site shows them: "2 Jan 2027, 14:05 UTC". */
export function formatUtc(iso: string | number | null | undefined): string {
  if (iso === null || iso === undefined) return '';
  const d = typeof iso === 'number' ? new Date(iso * 1000) : new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}
