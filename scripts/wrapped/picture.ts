/**
 * 029 (research R11): the edition's link-preview picture, 1200 × 630, made once at publish in local
 * Node by Playwright's Chromium (already a dev dependency for e2e) with the site's own fonts. Not
 * shipped in the Worker. Returns null when Chromium isn't installed, so publishing still succeeds.
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import type { PictureMaker } from './commands.js';

const require = createRequire(import.meta.url);

/** The picture's colours: the story cards' first gradient, as two flat panels (a PNG gradient is ~350 KB). */
const COLOURS = { from: '#1d3fbb', to: '#7b2cbf', text: '#ffffff', soft: '#dfe6ff' };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

async function fontData(pkg: string, file: string): Promise<string> {
  const path = require.resolve(`${pkg}/files/${file}`);
  return `data:font/woff2;base64,${(await readFile(path)).toString('base64')}`;
}

/** The picture's HTML: one SVG, fonts and logo inlined, nothing fetched. */
export async function pictureHtml(input: { year: number; clubName: string; clubLogo: string | null }): Promise<string> {
  const inter = await fontData('@fontsource-variable/inter', 'inter-latin-wght-normal.woff2');
  const logo = input.clubLogo && /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(input.clubLogo) ? input.clubLogo : null;
  const waves = [0, 1, 2, 3, 4]
    .map(
      (i) =>
        `<circle cx="1040" cy="520" r="${120 + i * 90}" fill="none" stroke="${COLOURS.soft}" stroke-opacity="${0.35 - i * 0.06}" stroke-width="6" shape-rendering="crispEdges"/>`,
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: 'Inter Variable'; font-weight: 100 900; src: url('${inter}') format('woff2-variations'); }
html, body { margin: 0; padding: 0; } svg { display: block; font-family: 'Inter Variable', sans-serif; }
</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${COLOURS.from}"/>
  <path d="M760 0 H1200 V630 H560 Z" fill="${COLOURS.to}"/>
  ${waves}
  ${logo ? `<image href="${logo}" x="80" y="70" width="110" height="110" preserveAspectRatio="xMidYMid meet"/>` : ''}
  <text x="80" y="${logo ? 250 : 170}" fill="${COLOURS.soft}" font-size="44" font-weight="600">${esc(input.clubName)}</text>
  <text x="76" y="${logo ? 420 : 360}" fill="${COLOURS.text}" font-size="190" font-weight="800" letter-spacing="-6">${input.year}</text>
  <text x="80" y="${logo ? 510 : 450}" fill="${COLOURS.text}" font-size="64" font-weight="700">Year on the Air</text>
</svg></body></html>`;
}

/** Renders the picture with Chromium; null when no Chromium is installed. */
export const makePreviewPicture: PictureMaker = async (input) => {
  const { chromium } = await import('playwright-core');
  let browser;
  try {
    browser = await chromium.launch();
  } catch {
    return null;
  }
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.setContent(await pictureHtml(input), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    return new Uint8Array(await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 1200, height: 630 } }));
  } finally {
    await browser.close();
  }
};
