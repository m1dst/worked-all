/** 027 T010: what `PUT /me/avatar` accepts (research R3, R5; contracts/http.md). */
import { describe, expect, it } from 'vitest';
import { checkAvatarBody } from '../../src/avatars/check.js';
import { HttpError } from '@sdarc/radio-kit/http';
import { AVATAR_FIXTURES } from '../../../../tests/fixtures/avatars/fixtures.js';

const TYPE: Record<string, string> = {
  webp: 'image/webp',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  html: 'text/html',
  pdf: 'application/pdf',
  gif: 'image/gif',
};
const uri = (name: string, type = TYPE[name.split('.').pop()!]!) => `data:${type};base64,${AVATAR_FIXTURES[name]!}`;
const body = (large: string, small = uri('small.webp')) => ({ large, small });

async function refusal(b: unknown): Promise<{ message: string; field: unknown }> {
  try {
    await checkAvatarBody(b);
  } catch (e) {
    expect(e).toBeInstanceOf(HttpError);
    const h = e as HttpError;
    expect(h.code).toBe('VALIDATION_FAILED');
    return { message: h.message, field: h.details?.field };
  }
  throw new Error('accepted');
}

describe('checkAvatarBody', () => {
  it('accepts both renditions in each format and gives the bytes, type and hash', async () => {
    for (const ext of ['webp', 'jpg', 'png']) {
      const r = await checkAvatarBody(body(uri(`large.${ext}`), uri(`small.${ext}`)));
      expect(r.type).toBe(TYPE[ext]);
      expect(r.large.length).toBe(atob(AVATAR_FIXTURES[`large.${ext}`]!).length);
      expect(r.small.length).toBe(atob(AVATAR_FIXTURES[`small.${ext}`]!).length);
      expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('refuses every unsafe picture with its reason, naming the field', async () => {
    const cases: [string, RegExp][] = [
      ['exif-gps.jpg', /hidden details/],
      ['text.png', /hidden details/],
      ['profile.webp', /hidden details/],
      ['animated.png', /animated/],
      ['trailing.jpg', /extra data/],
      ['size-255.png', /256 × 256/],
      ['too-big.png', /48,000 bytes/],
      ['small.webp', /256 × 256/],
    ];
    for (const [name, why] of cases) {
      const small = name.endsWith('.webp') ? uri('small.webp') : name.endsWith('.jpg') ? uri('small.jpg') : uri('small.png');
      const r = await refusal(body(uri(name), small));
      expect(r.message, name).toMatch(why);
      expect(r.field, name).toBe('large');
    }
    expect((await refusal(body(uri('large.webp'), uri('large.webp')))).message).toMatch(/64 × 64/);
  });

  it('refuses things that are not pictures, whatever they claim to be', async () => {
    expect((await refusal(body(uri('drawing.svg')))).message).toMatch(/PNG, JPEG or WebP/);
    expect((await refusal(body(uri('drawing.svg', 'image/png')))).message).toMatch(/SVG/);
    expect((await refusal(body(uri('page.html', 'image/jpeg')))).message).toMatch(/not a PNG, JPEG or WebP/);
    expect((await refusal(body(uri('document.pdf', 'image/webp')))).message).toMatch(/not a PNG, JPEG or WebP/);
    expect((await refusal(body(uri('picture.gif')))).message).toMatch(/PNG, JPEG or WebP/);
  });

  it("refuses a declared type that isn't the bytes', and two different types", async () => {
    expect((await refusal(body(uri('large.png', 'image/webp')))).message).toMatch(/says it is image\/webp but is image\/png/);
    expect((await refusal(body(uri('large.png'), uri('small.webp')))).message).toMatch(/same type/);
  });

  it('refuses malformed bodies', async () => {
    for (const b of [
      null,
      'x',
      [],
      {},
      { large: 1, small: 2 },
      { large: 'data:image/png;base64,***', small: uri('small.png') },
      { large: 'https://example.org/a.png', small: uri('small.png') },
    ])
      expect((await refusal(b)).message).toBeTruthy();
    expect((await refusal({ large: uri('large.png') })).field).toBe('small');
  });
});
