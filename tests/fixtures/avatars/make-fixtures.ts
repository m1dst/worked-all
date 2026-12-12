/**
 * 027 T004: builds the synthetic avatar test pictures. Run `npx tsx tests/fixtures/avatars/make-fixtures.ts`.
 *
 * Pictures are drawn and encoded by Chromium's own canvas (Playwright's browser, already a dev
 * dependency), so the "good" renditions are what a real browser sends after the editor cleans them
 * with radio-kit `stripMetadata`. The unsafe ones are those good files with something added (EXIF
 * with a GPS position, text chunks, animation, trailing bytes) or plain non-pictures. No photo of a
 * person is used. Output: the binary files here (for browser tests) and `fixtures.ts` (base64, for
 * the Worker and web unit tests, which can't read files).
 */
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { inspectRaster, stripMetadata } from '@sdarc/radio-kit/image';
import { chromium } from 'playwright';

const here = (name: string) => new URL(name, import.meta.url);

const browser = await chromium.launch();
const page = await browser.newPage();

/** Draws a simple scene (sky, a "face", a marker in the top-left) at w × h and encodes it. */
async function draw(w: number, h: number, type: string, quality = 0.85): Promise<Uint8Array> {
  const b64 = await page.evaluate(
    async ({ w, h, type, quality }) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d')!;
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#2b6cb0');
      sky.addColorStop(1, '#bee3f8');
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      const r = Math.min(w, h) * 0.3;
      g.fillStyle = '#f6c99b';
      g.beginPath();
      g.arc(w / 2, h / 2, r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#1a202c';
      g.fillRect(w / 2 - r * 0.45, h / 2 - r * 0.25, r * 0.2, r * 0.2);
      g.fillRect(w / 2 + r * 0.25, h / 2 - r * 0.25, r * 0.2, r * 0.2);
      g.fillStyle = '#e53e3e'; // the top-left marker: shows which way up a picture is
      g.fillRect(0, 0, Math.max(4, w / 8), Math.max(4, h / 8));
      const blob = await new Promise<Blob>((res) => c.toBlob((x) => res(x!), type, quality));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (const x of bytes) s += String.fromCharCode(x);
      return btoa(s);
    },
    { w, h, type, quality },
  );
  return Uint8Array.from(Buffer.from(b64, 'base64'));
}

const clean = (b: Uint8Array) => {
  const s = stripMetadata(b);
  if (!s) throw new Error('stripMetadata refused a Chromium picture');
  return s;
};

// ── EXIF with a camera, a date, orientation 6 and a GPS position (big-endian TIFF) ───────────────

function exifSegment(orientation: number): Uint8Array {
  const out: number[] = [];
  const u16 = (n: number) => out.push((n >>> 8) & 255, n & 255);
  const u32 = (n: number) => out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
  const text = (s: string) => [...s, '\0'].map((c) => c.charCodeAt(0));
  const make = text('ExampleCam');
  const model = text('Model 1');
  const date = text('2026:06:01 12:34:56');
  // Layout: header(8) IFD0(2 + 5*12 + 4) then data, GPS IFD(2 + 4*12 + 4) then rationals.
  const ifd0 = 8;
  const ifd0Size = 2 + 5 * 12 + 4;
  let data = ifd0 + ifd0Size;
  const makeAt = data;
  data += make.length;
  const modelAt = data;
  data += model.length;
  const dateAt = data;
  data += date.length;
  const gps = data;
  const gpsSize = 2 + 4 * 12 + 4;
  const latAt = gps + gpsSize;
  const lonAt = latAt + 24;
  out.push(0x4d, 0x4d, 0x00, 0x2a);
  u32(ifd0);
  u16(5);
  const entry = (tag: number, type: number, count: number, value: () => void) => {
    u16(tag);
    u16(type);
    u32(count);
    value();
  };
  entry(0x010f, 2, make.length, () => u32(makeAt));
  entry(0x0110, 2, model.length, () => u32(modelAt));
  entry(0x0112, 3, 1, () => {
    u16(orientation);
    u16(0);
  });
  entry(0x0132, 2, date.length, () => u32(dateAt));
  entry(0x8825, 4, 1, () => u32(gps));
  u32(0);
  out.push(...make, ...model, ...date);
  u16(4);
  entry(1, 2, 2, () => out.push(0x4e, 0, 0, 0)); // N
  entry(2, 5, 3, () => u32(latAt));
  entry(3, 2, 2, () => out.push(0x57, 0, 0, 0)); // W
  entry(4, 5, 3, () => u32(lonAt));
  u32(0);
  for (const [n, d] of [
    [51, 1],
    [30, 1],
    [0, 1],
    [1, 1],
    [47, 1],
    [0, 1],
  ] as const) {
    u32(n);
    u32(d);
  }
  const body = Uint8Array.from([...'Exif\0\0'].map((c) => c.charCodeAt(0)).concat(out));
  return Uint8Array.from([0xff, 0xe1, ((body.length + 2) >>> 8) & 255, (body.length + 2) & 255, ...body]);
}

/** Puts a segment straight after a JPEG's APP0 (or SOI). */
function withSegment(jpeg: Uint8Array, seg: Uint8Array): Uint8Array {
  const at = jpeg[3] === 0xe0 ? 4 + ((jpeg[4]! << 8) | jpeg[5]!) : 2;
  return Uint8Array.from([...jpeg.subarray(0, at), ...seg, ...jpeg.subarray(at)]);
}

// ── PNG chunk helpers ───────────────────────────────────────────────────────────────────────────

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Uint8Array) => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const chunk = (type: string, data: number[] | Uint8Array) => {
  const body = Uint8Array.from([...type].map((c) => c.charCodeAt(0)).concat([...data]));
  return Uint8Array.from([...be32(data.length), ...body, ...be32(crc32(body))]);
};
/** Inserts a chunk straight after IHDR. */
const withChunk = (png: Uint8Array, c: Uint8Array) => Uint8Array.from([...png.subarray(0, 33), ...c, ...png.subarray(33)]);
/** A grey PNG of random pixels: too big to be a rendition. */
function noisePng(w: number, h: number): Uint8Array {
  const raw = new Uint8Array((w + 1) * h);
  let s = 7;
  for (let i = 0; i < raw.length; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    raw[i] = i % (w + 1) === 0 ? 0 : s & 255; // xorshift32: noise that doesn't compress
  }
  return Uint8Array.from([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...chunk('IHDR', [...be32(w), ...be32(h), 8, 0, 0, 0, 0]),
    ...chunk('IDAT', deflateSync(raw)),
    ...chunk('IEND', []),
  ]);
}
const ascii = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));

// ── build ───────────────────────────────────────────────────────────────────────────────────────

const largeJpg = clean(await draw(256, 256, 'image/jpeg'));
const largePng = clean(await draw(256, 256, 'image/png'));
const files: Record<string, Uint8Array> = {
  // good renditions, as the editor sends them
  'large.webp': clean(await draw(256, 256, 'image/webp')),
  'small.webp': clean(await draw(64, 64, 'image/webp')),
  'large.jpg': largeJpg,
  'small.jpg': clean(await draw(64, 64, 'image/jpeg')),
  'large.png': largePng,
  'small.png': clean(await draw(64, 64, 'image/png')),
  // pictures to open in the editor
  'wide.jpg': await draw(1600, 900, 'image/jpeg'),
  'rotated-exif.jpg': withSegment(await draw(1600, 900, 'image/jpeg'), exifSegment(6)),
  // unsafe
  'exif-gps.jpg': withSegment(largeJpg, exifSegment(1)),
  'text.png': withChunk(largePng, chunk('tEXt', ascii('Author\0Someone'))),
  'animated.png': withChunk(largePng, chunk('acTL', [...be32(2), ...be32(0)])),
  'trailing.jpg': Uint8Array.from([...largeJpg, ...ascii('PK\x03\x04hidden payload')]),
  'profile.webp': await draw(256, 256, 'image/webp'),
  'size-255.png': clean(await draw(255, 256, 'image/png')),
  'too-big.png': noisePng(256, 256),
  'drawing.svg': ascii('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><script>alert(1)</script></svg>'),
  'page.html': ascii('<!doctype html><html><body><script>alert(1)</script></body></html>'),
  'document.pdf': ascii('%PDF-1.7\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n'),
  'picture.gif': ascii('GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;'),
};
await browser.close();

for (const [name, bytes] of Object.entries(files)) writeFileSync(here(name), bytes);
const lines = Object.entries(files).map(([name, bytes]) => `  '${name}': '${Buffer.from(bytes).toString('base64')}',`);
writeFileSync(
  here('fixtures.ts'),
  `/** Generated by make-fixtures.ts (027 T004): the avatar test pictures as base64. Don't edit by hand. */\nexport const AVATAR_FIXTURES: Record<string, string> = {\n${lines.join('\n')}\n};\n`,
);
for (const [name, bytes] of Object.entries(files)) {
  const r = inspectRaster(bytes);
  console.log(name.padEnd(18), String(bytes.length).padStart(7), r.ok ? `ok ${r.type} ${r.width}x${r.height}` : r.reason);
}
