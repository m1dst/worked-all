/** 027 T018: the two renditions the browser sends (research R3, R4). */
import { describe, expect, it } from 'vitest';
import { AVATAR_FIXTURES } from '../../../../tests/fixtures/avatars/fixtures.js';
import { LARGE, SMALL } from './limits.js';
import { renditions, type CanvasLike } from './encode.js';

const bytes = (name: string) => Uint8Array.from(atob(AVATAR_FIXTURES[name]!), (ch) => ch.charCodeAt(0));
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));

interface Call {
  size: number;
  type: string;
  quality: number;
}

/** A canvas whose encoder is `encode(size, type, quality)`; records every call and fill. */
function fakeCanvases(encode: (size: number, type: string, quality: number) => { type: string; bytes: Uint8Array } | null) {
  const calls: Call[] = [];
  const fills: number[] = [];
  const make = (size: number): CanvasLike => ({
    width: size,
    height: size,
    getContext: () =>
      ({
        set fillStyle(_: string) {},
        fillRect: () => fills.push(size),
        drawImage: () => {},
      }) as unknown as CanvasRenderingContext2D,
    toBlob(cb, type = 'image/png', quality = 1) {
      calls.push({ size, type, quality });
      const r = encode(size, type, quality);
      cb(r ? new Blob([new Uint8Array(r.bytes)], { type: r.type }) : null);
    },
  });
  return { make, calls, fills };
}

const fixtureFor = (ext: string) => (size: number) => bytes(`${size === LARGE.size ? 'large' : 'small'}.${ext}`);
const draws: number[] = [];
const draw = (_ctx: CanvasRenderingContext2D, size: number) => void draws.push(size);

describe('renditions', () => {
  it('draws both sizes and gives WebP data URIs at the first quality when they fit', async () => {
    draws.length = 0;
    const { make, calls } = fakeCanvases((size, type) => ({ type, bytes: fixtureFor('webp')(size) }));
    const r = await renditions(draw, { makeCanvas: make });
    expect(r.type).toBe('image/webp');
    expect(r.large).toBe(`data:image/webp;base64,${b64(bytes('large.webp'))}`);
    expect(r.small).toBe(`data:image/webp;base64,${b64(bytes('small.webp'))}`);
    expect(draws).toEqual([LARGE.size, SMALL.size]);
    expect(calls).toEqual([
      { size: LARGE.size, type: 'image/webp', quality: 0.85 },
      { size: SMALL.size, type: 'image/webp', quality: 0.85 },
    ]);
  });

  it('falls back to JPEG on a white background when the browser cannot make WebP', async () => {
    const { make, calls, fills } = fakeCanvases((size, type) =>
      type === 'image/webp' ? { type: 'image/png', bytes: fixtureFor('png')(size) } : { type, bytes: fixtureFor('jpg')(size) },
    );
    const r = await renditions(draw, { makeCanvas: make });
    expect(r.type).toBe('image/jpeg');
    expect(r.large.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(r.small.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(calls.map((c) => c.type)).toEqual(['image/webp', 'image/jpeg', 'image/jpeg']);
    expect(fills).toContain(LARGE.size);
    expect(fills).toContain(SMALL.size);
  });

  it('removes the colour profile and other hidden parts from the encoder output', async () => {
    const { make } = fakeCanvases((size, type) => ({ type, bytes: size === LARGE.size ? bytes('profile.webp') : bytes('small.webp') }));
    const r = await renditions(draw, { makeCanvas: make });
    const sent = Uint8Array.from(atob(r.large.split(',')[1]!), (ch) => ch.charCodeAt(0));
    expect(sent.length).toBeLessThan(bytes('profile.webp').length);
    expect(new TextDecoder().decode(sent)).not.toContain('ICCP');
  });

  it('steps the quality down until each picture fits its limit', async () => {
    const big = new Uint8Array(LARGE.maxBytes + 1);
    const { make, calls } = fakeCanvases((size, type, q) => ({ type, bytes: size === LARGE.size && q > 0.6 ? big : fixtureFor('webp')(size) }));
    const r = await renditions(draw, { makeCanvas: make, strip: (b) => b });
    expect(r.type).toBe('image/webp');
    expect(calls.filter((c) => c.size === LARGE.size).map((c) => c.quality)).toEqual([0.85, 0.75, 0.65, 0.5]);
  });

  it('says so when a picture cannot be made small enough, or the browser cannot encode at all', async () => {
    const big = new Uint8Array(LARGE.maxBytes + 1);
    const tooBig = fakeCanvases((_size, type) => ({ type, bytes: big }));
    await expect(renditions(draw, { makeCanvas: tooBig.make, strip: (b) => b })).rejects.toThrow(/too detailed/);
    const none = fakeCanvases(() => null);
    await expect(renditions(draw, { makeCanvas: none.make })).rejects.toThrow(/couldn't prepare/);
  });
});
