/** 027 T011: how a stored picture is served (research R6; FR-013, FR-015). */
import { describe, expect, it } from 'vitest';
import { pictureResponse } from '../../src/avatars/serve.js';
import { AVATAR_FIXTURES } from '../../../../tests/fixtures/avatars/fixtures.js';

const bytes = (name: string) => Uint8Array.from(atob(AVATAR_FIXTURES[name]!), (c) => c.charCodeAt(0));
const row = { type: 'image/webp', large: bytes('large.webp'), small: bytes('small.webp') };

describe('pictureResponse', () => {
  it('serves the picture with its checked type, a site-chosen name and strict headers', async () => {
    const r = pictureResponse(row, 'small', { cache: 'versioned', head: false })!;
    expect(r.headers.get('Content-Type')).toBe('image/webp');
    expect(r.headers.get('Content-Length')).toBe(String(row.small.length));
    expect(r.headers.get('Content-Disposition')).toBe('inline; filename="avatar.webp"');
    expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(r.headers.get('Content-Security-Policy')).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(r.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(r.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(row.small);
  });

  it('caches briefly without the current version, never for a private picture, and has no body for HEAD', async () => {
    expect(pictureResponse(row, 'large', { cache: 'short', head: false })!.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(pictureResponse(row, 'large', { cache: 'private', head: false })!.headers.get('Cache-Control')).toBe('no-store, private');
    const head = pictureResponse(row, 'large', { cache: 'short', head: true })!;
    expect(head.headers.get('Content-Length')).toBe(String(row.large.length));
    expect((await head.arrayBuffer()).byteLength).toBe(0);
    const jpg = { type: 'image/jpeg', large: bytes('large.jpg'), small: bytes('small.jpg') };
    expect(pictureResponse(jpg, 'large', { cache: 'short', head: false })!.headers.get('Content-Disposition')).toBe('inline; filename="avatar.jpg"');
  });

  it('serves nothing when the stored picture no longer passes the checks', () => {
    expect(pictureResponse({ ...row, small: bytes('profile.webp') }, 'small', { cache: 'short', head: false })).toBeNull();
    expect(pictureResponse({ ...row, large: bytes('small.webp') }, 'large', { cache: 'short', head: false })).toBeNull();
    expect(pictureResponse({ ...row, type: 'image/png' }, 'large', { cache: 'short', head: false })).toBeNull();
  });
});
