/** 027 T021 (US3 AS2; FR-006): photos open the right way up; files that can't be used are refused. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AVATAR_FIXTURES } from '../../../../tests/fixtures/avatars/fixtures.js';
import { loadPhoto, TOO_LARGE, UNREADABLE } from './load.js';

const file = (name: string, type: string) => new File([Uint8Array.from(atob(AVATAR_FIXTURES[name]!), (c) => c.charCodeAt(0))], name, { type });
const native = typeof globalThis.createImageBitmap === 'function';

afterEach(() => vi.unstubAllGlobals());

describe('loadPhoto', () => {
  it("asks the browser to apply the photo's orientation", async () => {
    const decode = vi.fn(async () => ({ width: 1, height: 2 }));
    vi.stubGlobal('createImageBitmap', decode);
    await loadPhoto(file('rotated-exif.jpg', 'image/jpeg'));
    expect(decode).toHaveBeenCalledWith(expect.any(File), { imageOrientation: 'from-image' });
  });

  it('refuses files over 25 MB and SVG drawings without decoding them, and says when a file is not a picture', async () => {
    const decode = vi.fn(async () => Promise.reject(new DOMException('bad', 'InvalidStateError')));
    vi.stubGlobal('createImageBitmap', decode);
    const huge = file('large.jpg', 'image/jpeg');
    Object.defineProperty(huge, 'size', { value: 25 * 1024 * 1024 + 1 });
    await expect(loadPhoto(huge)).rejects.toThrow(TOO_LARGE);
    await expect(loadPhoto(file('drawing.svg', 'image/svg+xml'))).rejects.toThrow(UNREADABLE);
    expect(decode).not.toHaveBeenCalled();
    await expect(loadPhoto(file('document.pdf', 'application/pdf'))).rejects.toThrow(UNREADABLE);
  });

  // Where the environment can decode (a real browser), the orientation-6 photo opens as a portrait;
  // the end-to-end test (T034) covers it in Chromium.
  it.skipIf(!native)('opens the sideways phone photo as a portrait', async () => {
    const b = await loadPhoto(file('rotated-exif.jpg', 'image/jpeg'));
    expect(b.height).toBeGreaterThan(b.width);
  });
});
