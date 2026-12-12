/**
 * 027 (research R6; FR-013, FR-015): a stored avatar picture as a response. It is checked again on
 * the way out (null when it no longer passes, so the caller answers 404 and the page shows the
 * badge), served with the API's strict headers, its checked type and a file name the site chooses.
 */
import { API_SECURITY_HEADERS } from '@sdarc/radio-kit/http';
import { stillValid } from './check.js';

export interface StoredPicture {
  type: string;
  large: Uint8Array;
  small: Uint8Array;
}

/** `versioned`: the address carries the current version; `short`: it doesn't; `private`: a waiting photo. */
export type PictureCache = 'versioned' | 'short' | 'private';

const CACHE: Record<PictureCache, string> = {
  versioned: 'public, max-age=31536000, immutable',
  short: 'public, max-age=300',
  private: 'no-store, private',
};
const EXT: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

export function pictureResponse(p: StoredPicture, size: 'large' | 'small', o: { cache: PictureCache; head: boolean }): Response | null {
  const bytes = p[size];
  if (!stillValid(size, p.type, bytes)) return null;
  return new Response(o.head ? null : bytes, {
    headers: {
      ...API_SECURITY_HEADERS,
      'Content-Type': p.type,
      'Content-Length': String(bytes.length),
      'Content-Disposition': `inline; filename="avatar.${EXT[p.type]}"`,
      'Cache-Control': CACHE[o.cache],
    },
  });
}
