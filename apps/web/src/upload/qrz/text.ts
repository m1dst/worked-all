/**
 * 032: the words the QRZ panel and the Account section share. Kept apart from the pull code, so the
 * Account page (in the main bundle) doesn't bring the ADIF reader with it.
 */
import { ApiClientError } from '@sdarc/radio-kit/web';

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

/** What a member reads when a pull goes wrong (contracts/ui.md). */
export function pullErrorText(e: unknown): string {
  if (e instanceof DOMException && e.name === 'AbortError') return 'Stopped. Nothing was sent.';
  if (e instanceof ApiClientError)
    switch (e.code) {
      case 'QRZ_REFUSED':
        return 'QRZ didn’t accept the key. Check it on QRZ’s logbook settings page, and that your subscription allows API access.';
      case 'QRZ_UNAVAILABLE':
        return 'QRZ isn’t answering at the moment. Try again later.';
      case 'QRZ_UNREADABLE':
        return 'QRZ’s reply couldn’t be read. Try again later.';
      case 'RATE_LIMITED':
        return 'That’s a lot of pulls for one hour. Try again later.';
      case 'NOT_FOUND':
        return 'This logbook isn’t linked any more.';
      default:
        return e.message;
    }
  if (e instanceof Error && e.name === 'QrzUnreadable') return 'QRZ’s reply couldn’t be read. Try again later.';
  return e instanceof Error ? e.message : 'Something went wrong.';
}
