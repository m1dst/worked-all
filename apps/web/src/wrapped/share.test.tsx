/** 029 T031 (US3, FR-014, research R12): the share picture, made in the browser and shared or downloaded. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MemberYear } from '@worked-all/rules-engine';
import { drawCardPicture, drawSummaryPicture, PICTURE, sharePicture, type CanvasLike } from './share.js';

const MEMBER: MemberYear = {
  v: 1,
  callsign: 'G4WRA',
  contacts: 1500,
  big: {},
  rhythm: { months: new Array(12).fill(125), top: 3 },
  world: { countries: 42, continents: ['EU'], allContinents: false, zones: 3, top: [{ prefix: 'F', name: 'France', flag: 'fr', n: 9 }], points: [] },
  bands: { top: '20m', count: 4, share: [] },
  personality: { id: 'collector' },
  lines: {},
};

/** A canvas that records what was drawn. */
function fakeCanvas() {
  const texts: string[] = [];
  const images: unknown[] = [];
  const ctx = new Proxy(
    {
      fillText: (t: string) => void texts.push(t),
      drawImage: (img: unknown) => void images.push(img),
      measureText: (t: string) => ({ width: t.length * 20 }),
      createLinearGradient: () => ({ addColorStop() {} }),
    } as Record<string, unknown>,
    { get: (o, k: string) => (k in o ? o[k] : () => undefined), set: () => true },
  );
  const canvas: CanvasLike & { texts: string[]; images: unknown[] } = {
    width: 0,
    height: 0,
    texts,
    images,
    getContext: () => ctx as unknown as CanvasRenderingContext2D,
    toBlob: (cb) => cb(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })),
  };
  return canvas;
}

describe('the share picture', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('draws the summary at 1080 × 1920 as a PNG: callsign, year, the best figures, personality and the site address', async () => {
    const canvas = fakeCanvas();
    const image = vi.fn(async (url: string) => (url ? ({ width: 10, height: 10 } as unknown as ImageBitmap) : null));
    const blob = await drawSummaryPicture(
      { member: MEMBER, year: 2026, club: 'Test Club', logoUrl: '/api/v1/club/logo?v=2', avatar: { version: 3 } },
      { canvas: () => canvas, image },
    );
    expect([canvas.width, canvas.height]).toEqual([PICTURE.width, PICTURE.height]);
    expect(PICTURE).toEqual({ width: 1080, height: 1920 });
    expect(blob.type).toBe('image/png');
    const words = canvas.texts.join(' | ');
    for (const w of [
      'G4WRA',
      'My 2026 on the air',
      '1,500',
      'Contacts',
      '42',
      'Countries',
      '20m',
      'The Collector',
      `${location.host}/wrapped/2026/G4WRA`,
      'Test Club',
    ])
      expect(words).toContain(w);
    // Only the site's own pictures: the avatar and the club logo.
    expect(image.mock.calls.map(([u]) => u)).toEqual(['/api/v1/avatars/G4WRA?v=3&size=large', '/api/v1/club/logo?v=2']);
  });

  it('draws the callsign badge when there is no photo, and carries on when a picture fails to load', async () => {
    const canvas = fakeCanvas();
    const blob = await drawSummaryPicture(
      { member: MEMBER, year: 2026, club: 'Test Club', logoUrl: '/api/v1/club/logo', avatar: null },
      { canvas: () => canvas, image: async () => null },
    );
    expect(blob.type).toBe('image/png');
    expect(canvas.images).toHaveLength(0);
  });

  it('draws one card: its headline on its own gradient', async () => {
    const canvas = fakeCanvas();
    await drawCardPicture(
      { headline: '42 countries', line: 'No passport needed.', theme: 6, callsign: 'G4WRA', year: 2026, club: 'Test Club' },
      { canvas: () => canvas, image: async () => null },
    );
    expect(canvas.texts).toEqual(expect.arrayContaining(['42 countries', 'No passport needed.', 'G4WRA']));
  });

  it('shares the file through the share sheet when the device can', async () => {
    const share = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, canShare: () => true, share });
    const blob = new Blob(['x'], { type: 'image/png' });
    expect(await sharePicture(blob, 'g4wra-2026.png', 'https://wa.test/wrapped/2026/G4WRA')).toBe('shared');
    const arg = (share.mock.calls[0] as unknown as [ShareData])[0];
    expect(arg.files![0]!.name).toBe('g4wra-2026.png');
    expect(arg.files![0]!.type).toBe('image/png');
    expect(arg.url).toBe('https://wa.test/wrapped/2026/G4WRA');
  });

  it('downloads it otherwise', async () => {
    vi.stubGlobal('navigator', { ...navigator, canShare: undefined, share: undefined });
    const createObjectURL = vi.fn(() => 'blob:wa.test/1');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const clicked: HTMLAnchorElement[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
    expect(await sharePicture(new Blob(['x'], { type: 'image/png' }), 'g4wra-2026.png', 'https://wa.test/x')).toBe('downloaded');
    expect(clicked[0]!.download).toBe('g4wra-2026.png');
    expect(clicked[0]!.href).toBe('blob:wa.test/1');
    click.mockRestore();
  });

  it('a cancelled share sheet is not an error', async () => {
    vi.stubGlobal('navigator', { ...navigator, canShare: () => true, share: async () => Promise.reject(new DOMException('no', 'AbortError')) });
    expect(await sharePicture(new Blob(['x'], { type: 'image/png' }), 'a.png', 'u')).toBe('cancelled');
  });
});
