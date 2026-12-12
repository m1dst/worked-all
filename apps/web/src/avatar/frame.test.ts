/** 027 T020 (US3; research R4): framing the photo in the avatar's square. */
import { describe, expect, it } from 'vitest';
import { clamp, cover, drawParams, initialFrame, MAX_ZOOM, move, reset, rotate, zoomAt, type Frame } from './frame.js';

/** Where a point of the square (centre-relative, square units) falls in the picture's pixels. */
function toPicture(f: Frame, px: number, py: number): [number, number] {
  const s = cover(f.width, f.height, f.rotation) * f.zoom;
  const a = (-f.rotation * Math.PI) / 180;
  const dx = px - f.x;
  const dy = py - f.y;
  const rx = dx * Math.cos(a) - dy * Math.sin(a);
  const ry = dx * Math.sin(a) + dy * Math.cos(a);
  return [rx / s + f.width / 2, ry / s + f.height / 2];
}
function covers(f: Frame): boolean {
  const e = 1e-6;
  return [
    [-0.5, -0.5],
    [0.5, -0.5],
    [-0.5, 0.5],
    [0.5, 0.5],
  ].every(([px, py]) => {
    const [u, v] = toPicture(f, px!, py!);
    return u >= -e && u <= f.width + e && v >= -e && v <= f.height + e;
  });
}

describe('cover', () => {
  it("scales the picture's shorter side to the square, whichever way it is turned", () => {
    expect(cover(1600, 900, 0)).toBeCloseTo(1 / 900);
    expect(cover(1600, 900, 90)).toBeCloseTo(1 / 900);
    expect(cover(600, 800, 180)).toBeCloseTo(1 / 600);
    expect(cover(500, 500, 270)).toBeCloseTo(1 / 500);
  });
});

describe('clamp', () => {
  it('keeps the zoom between 1 and 4 and the picture covering the square', () => {
    const f = initialFrame(1600, 900);
    expect(clamp({ ...f, zoom: 0.2 }).zoom).toBe(1);
    expect(clamp({ ...f, zoom: 9 }).zoom).toBe(MAX_ZOOM);
    expect(clamp({ ...f, x: 5, y: 5 })).toMatchObject({ y: 0 });
    expect(clamp({ ...f, x: 5 }).x).toBeCloseTo((1600 / 900 - 1) / 2);
  });

  it('covers the square at every zoom, turn and position', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed / 2 ** 31);
    for (let i = 0; i < 500; i++) {
      const f = clamp({
        width: 50 + Math.floor(rnd() * 4000),
        height: 50 + Math.floor(rnd() * 4000),
        rotation: ([0, 90, 180, 270] as const)[i % 4]!,
        zoom: rnd() * 6,
        x: (rnd() - 0.5) * 6,
        y: (rnd() - 0.5) * 6,
      });
      expect(covers(f), JSON.stringify(f)).toBe(true);
    }
  });
});

describe('moving, zooming, turning and reset', () => {
  it('moves by square units, stopping at the edges', () => {
    const f = move(initialFrame(1600, 900), 0.1, 0.1);
    expect(f.x).toBeCloseTo(0.1);
    expect(f.y).toBe(0);
    expect(move(f, 10, 0).x).toBeCloseTo((1600 / 900 - 1) / 2);
  });

  it('zooms about a point, keeping that point of the picture where it was', () => {
    const f = zoomAt(initialFrame(1000, 1000), 2, 0.25, -0.25);
    expect(f.zoom).toBe(2);
    expect(toPicture(f, 0.25, -0.25)).toEqual(toPicture(initialFrame(1000, 1000), 0.25, -0.25).map((n) => expect.closeTo(n, 6)));
    expect(zoomAt(f, 1).x).toBe(0);
  });

  it('turns a quarter clockwise, carrying the position, and four turns come back', () => {
    const f = move(zoomAt(initialFrame(1000, 1000), 2), 0.2, 0.1);
    const t = rotate(f);
    expect(t.rotation).toBe(90);
    expect(t.x).toBeCloseTo(-0.1);
    expect(t.y).toBeCloseTo(0.2);
    const back = rotate(rotate(rotate(t)));
    expect(back.rotation).toBe(0);
    expect(back.x).toBeCloseTo(f.x);
    expect(back.y).toBeCloseTo(f.y);
  });

  it('reset goes back to the centred, unturned picture', () => {
    expect(reset(rotate(move(zoomAt(initialFrame(800, 600), 3), 0.2, 0.2)))).toEqual(initialFrame(800, 600));
  });
});

describe('drawParams', () => {
  it('gives the centre, angle and drawn size for drawImage at any output size', () => {
    const f = move(zoomAt(initialFrame(1600, 900), 2), 0.1, 0);
    for (const size of [256, 64]) {
      const d = drawParams(f, size);
      expect(d.cx).toBeCloseTo(size / 2 + 0.1 * size);
      expect(d.cy).toBeCloseTo(size / 2);
      expect(d.angle).toBe(0);
      expect(d.dh).toBeCloseTo(2 * size);
      expect(d.dw).toBeCloseTo((2 * size * 1600) / 900);
    }
    expect(drawParams(rotate(f), 64).angle).toBeCloseTo(Math.PI / 2);
  });
});
