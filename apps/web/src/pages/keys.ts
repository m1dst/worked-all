/** Shared helpers for the pages that issue or take an access key. */
import { ApiClientError } from '@sdarc/radio-kit/web';

/** "Try again after 14:05 UTC" for a rate-limited request, from Retry-After or the error details. */
export function retryText(e: unknown, nowMs = Date.now()): string | null {
  if (!(e instanceof ApiClientError) || e.code !== 'RATE_LIMITED') return null;
  const seconds = e.retryAfter ?? (typeof e.details?.retryAfterSeconds === 'number' ? e.details.retryAfterSeconds : null);
  if (!seconds) return 'Too many attempts. Please wait a while and try again.';
  const at = new Date(nowMs + seconds * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `Too many attempts. Try again after ${p(at.getUTCHours())}:${p(at.getUTCMinutes())} UTC.`;
}

/** The field the server blamed, when it names one. */
export function fieldOf(e: unknown): string | null {
  return e instanceof ApiClientError && typeof e.details?.field === 'string' ? e.details.field : null;
}

export const keyDownload = (callsign: string) => ({ fileName: `worked-all-${callsign}-key.txt`, heading: 'Worked All access key' });

/** Where to go after signing in: `?next=` when it is a path on this site, else the account page. */
export function nextPath(search: URLSearchParams, fallback = '/account'): string {
  const next = search.get('next');
  return next && next.startsWith('/') && !next.startsWith('//') ? next : fallback;
}
