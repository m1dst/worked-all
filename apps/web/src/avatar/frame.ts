/**
 * 027 T020 (US3; research R4): how the photo sits in the avatar's square, as pure sums. Positions
 * are in square units from the square's centre (the square is 1 wide), so the same frame draws the
 * viewport and both saved sizes alike. The picture always covers the square: no empty corners.
 */
export type Rotation = 0 | 90 | 180 | 270;
export interface Frame {
  /** The picture's size in pixels, as opened (already the right way up). */
  width: number;
  height: number;
  /** Quarter turns clockwise. */
  rotation: Rotation;
  /** 1 (the picture just covers the square) to 4. */
  zoom: number;
  /** Where the picture's centre is, from the square's centre. */
  x: number;
  y: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

export const initialFrame = (width: number, height: number): Frame => ({ width, height, rotation: 0, zoom: 1, x: 0, y: 0 });

const sideways = (r: Rotation) => r === 90 || r === 270;

/** The scale (square units per picture pixel) at which the turned picture just covers the square. */
export function cover(width: number, height: number, rotation: Rotation): number {
  const [w, h] = sideways(rotation) ? [height, width] : [width, height];
  return Math.max(1 / w, 1 / h);
}

const limit = (v: number, max: number) => Math.min(max, Math.max(-max, v)) || 0;

export function clamp(f: Frame): Frame {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number.isFinite(f.zoom) ? f.zoom : MIN_ZOOM));
  const s = cover(f.width, f.height, f.rotation) * zoom;
  const [w, h] = sideways(f.rotation) ? [f.height, f.width] : [f.width, f.height];
  return { ...f, zoom, x: limit(f.x, Math.max(0, (w * s - 1) / 2)), y: limit(f.y, Math.max(0, (h * s - 1) / 2)) };
}

export const move = (f: Frame, dx: number, dy: number): Frame => clamp({ ...f, x: f.x + dx, y: f.y + dy });

/** Zooms to `zoom`, keeping the picture's point under (px, py) where it is. */
export function zoomAt(f: Frame, zoom: number, px = 0, py = 0): Frame {
  const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
  const k = z / f.zoom;
  return clamp({ ...f, zoom: z, x: px - (px - f.x) * k, y: py - (py - f.y) * k });
}

/** A quarter turn clockwise about the square's centre. */
export function rotate(f: Frame): Frame {
  return clamp({ ...f, rotation: ((f.rotation + 90) % 360) as Rotation, x: -f.y, y: f.x });
}

export const reset = (f: Frame): Frame => initialFrame(f.width, f.height);

/** For `translate(cx, cy); rotate(angle); drawImage(picture, -dw / 2, -dh / 2, dw, dh)`. */
export function drawParams(f: Frame, size: number): { cx: number; cy: number; angle: number; dw: number; dh: number } {
  const s = cover(f.width, f.height, f.rotation) * f.zoom * size;
  return { cx: size / 2 + f.x * size, cy: size / 2 + f.y * size, angle: (f.rotation * Math.PI) / 180, dw: f.width * s, dh: f.height * s };
}
