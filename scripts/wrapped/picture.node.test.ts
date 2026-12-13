/** 029 T014 (research R11): the link-preview picture. */
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { makePreviewPicture, pictureHtml } from './picture.js';

const hasChromium = (() => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

describe('the link-preview picture', () => {
  it('inlines the fonts and the logo and escapes the club name: nothing is fetched', async () => {
    const html = await pictureHtml({ year: 2026, clubName: 'A & B <Radio>', clubLogo: 'data:image/png;base64,iVBORw0KGgo=' });
    expect(html).toContain('A &amp; B &lt;Radio&gt;');
    expect(html).toContain("url('data:font/woff2;base64,");
    expect(html).toContain('href="data:image/png;base64,iVBORw0KGgo="');
    expect(html).not.toMatch(/(src|href)="https?:|url\('https?:/);
  });

  it('drops a logo that is not an inline picture', async () => {
    const html = await pictureHtml({ year: 2026, clubName: 'Club', clubLogo: 'https://example.com/logo.png' });
    expect(html).not.toContain('example.com');
  });

  it.skipIf(!hasChromium)('is a 1200 × 630 PNG under 200 KB', async () => {
    const png = (await makePreviewPicture({ year: 2026, clubName: 'Example Radio Club', clubLogo: null }))!;
    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(png.buffer, png.byteOffset);
    expect([view.getUint32(16), view.getUint32(20)]).toEqual([1200, 630]);
    expect(png.byteLength).toBeLessThan(200 * 1024);
  });
});
