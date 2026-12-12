/**
 * 027 T018 (research R3, R4): the two renditions the browser sends. Draws the framed photo at 256
 * and 64 pixels, encodes WebP (JPEG on a white background where the browser can't make WebP),
 * steps the quality down until each fits its limit, and removes the parts the server refuses as
 * hidden details (browsers add a colour profile) with radio-kit's `stripMetadata`.
 */
import { stripMetadata } from '@sdarc/radio-kit/image';
import { LARGE, SMALL } from './limits.js';

export type Draw = (ctx: CanvasRenderingContext2D, size: number) => void;
export interface CanvasLike {
  width: number;
  height: number;
  getContext(id: '2d'): CanvasRenderingContext2D | null;
  toBlob: HTMLCanvasElement['toBlob'];
}
export interface Renditions {
  type: 'image/webp' | 'image/jpeg';
  large: string;
  small: string;
}

const QUALITIES = [0.85, 0.75, 0.65, 0.5];
const CANT = "Your browser couldn't prepare this photo. Try another photo or another browser.";
const TOO_DETAILED = 'This photo is too detailed to save small enough. Try zooming in, or choose another photo.';

function domCanvas(size: number): CanvasLike {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

const blobOf = (canvas: CanvasLike, type: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

function dataUri(type: string, bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(s)}`;
}

export async function renditions(
  draw: Draw,
  deps: { makeCanvas?: (size: number) => CanvasLike; strip?: (bytes: Uint8Array) => Uint8Array | null } = {},
): Promise<Renditions> {
  const makeCanvas = deps.makeCanvas ?? domCanvas;
  const strip = deps.strip ?? stripMetadata;
  let type: Renditions['type'] = 'image/webp';

  const paint = (size: number) => {
    const canvas = makeCanvas(size);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error(CANT);
    if (type === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
    }
    draw(ctx, size);
    return canvas;
  };

  const encode = async (limit: { size: number; maxBytes: number }, first: boolean): Promise<string> => {
    let canvas = paint(limit.size);
    for (const q of QUALITIES) {
      let blob = await blobOf(canvas, type, q);
      if (first && q === QUALITIES[0] && blob && blob.type !== type) {
        // No WebP here: everything is JPEG from now on, both sizes alike.
        type = 'image/jpeg';
        canvas = paint(limit.size);
        blob = await blobOf(canvas, type, q);
      }
      if (!blob || blob.type !== type) throw new Error(CANT);
      const clean = strip(new Uint8Array(await blob.arrayBuffer()));
      if (!clean) throw new Error(CANT);
      if (clean.length <= limit.maxBytes) return dataUri(type, clean);
    }
    throw new Error(TOO_DETAILED);
  };

  const large = await encode(LARGE, true);
  const small = await encode(SMALL, false);
  return { type, large, small };
}
