/**
 * 029 (US3, FR-014, research R12): the share picture, drawn with Canvas 2D in the member's browser
 * at 1080 × 1920 and offered through the share sheet or as a download. Nothing leaves the site: the
 * fonts are the page's own, and the only pictures are the member's avatar and the club's logo from
 * this site. Colours come from the theme tokens.
 */
import { PERSONALITIES, type MemberYear } from '@worked-all/rules-engine';
import { avatarUrl } from '../avatar/Avatar.js';
import { badgeOf } from '../avatar/badge.js';
import { summaryFigures } from './cards.js';

export const PICTURE = { width: 1080, height: 1920 } as const;
const BADGE = ['blue', 'green', 'purple', 'red', 'teal', 'orange', 'slate', 'pink'] as const;

export interface CanvasLike {
  width: number;
  height: number;
  getContext(id: '2d'): CanvasRenderingContext2D | null;
  toBlob: HTMLCanvasElement['toBlob'];
}
export interface DrawDeps {
  canvas: () => CanvasLike;
  /** Loads a picture from this site, or null when it can't. */
  image: (url: string) => Promise<ImageBitmap | null>;
}

async function loadImage(url: string): Promise<ImageBitmap | null> {
  try {
    const r = await fetch(url, { credentials: 'same-origin' });
    if (!r.ok || typeof createImageBitmap !== 'function') return null;
    return await createImageBitmap(await r.blob());
  } catch {
    return null;
  }
}
export const browserDeps: DrawDeps = { canvas: () => document.createElement('canvas'), image: loadImage };

/** A colour from theme.css (the only place colours live). */
const token = (name: string): string => {
  try {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  } catch {
    return '';
  }
};
const FONT = "'Inter Variable', system-ui, sans-serif";
const HEAD = "'Roboto Variable', system-ui, sans-serif";

async function fontsReady(): Promise<void> {
  try {
    await Promise.all([document.fonts.load(`800 120px ${HEAD}`), document.fonts.load(`600 48px ${FONT}`)]);
  } catch {
    /* the system font will do */
  }
}

function start(deps: DrawDeps, theme: number) {
  const canvas = deps.canvas();
  canvas.width = PICTURE.width;
  canvas.height = PICTURE.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw the picture.');
  const g = ctx.createLinearGradient(0, 0, PICTURE.width, PICTURE.height);
  g.addColorStop(0, token(`--wa-wrap-${theme}-from`));
  g.addColorStop(1, token(`--wa-wrap-${theme}-to`));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, PICTURE.width, PICTURE.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  return { canvas, ctx };
}

/** Text that shrinks until it fits the width. */
function fit(ctx: CanvasRenderingContext2D, text: string, y: number, weight: number, size: number, family = FONT, max = PICTURE.width - 120) {
  let s = size;
  do {
    ctx.font = `${weight} ${s}px ${family}`;
    s -= 4;
  } while (ctx.measureText(text).width > max && s > 20);
  ctx.fillText(text, PICTURE.width / 2, y);
}

const blobOf = (canvas: CanvasLike) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The picture could not be made.'))), 'image/png'));

function avatar(ctx: CanvasRenderingContext2D, callsign: string, img: ImageBitmap | null, cx: number, cy: number, r: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  if (img) {
    ctx.clip();
    ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
  } else {
    const b = badgeOf(callsign);
    ctx.fillStyle = token(`--wa-avatar-${BADGE[b.colour]}`);
    ctx.fill();
    ctx.fillStyle = token('--wa-avatar-ink');
    ctx.font = `800 ${Math.round(r * 0.8)}px ${HEAD}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(b.text, cx, cy + 4);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
}

function footer(ctx: CanvasRenderingContext2D, club: string, address: string, logo: ImageBitmap | null) {
  const ink = token('--wa-on-wrap');
  ctx.fillStyle = ink;
  if (logo) {
    const h = 110;
    const w = Math.min(320, (logo.width / (logo.height || 1)) * h);
    ctx.drawImage(logo, (PICTURE.width - w) / 2, PICTURE.height - 330, w, h);
  }
  fit(ctx, club, PICTURE.height - 170, 700, 44);
  ctx.globalAlpha = 0.9;
  fit(ctx, address, PICTURE.height - 100, 500, 36);
  ctx.globalAlpha = 1;
}

export interface SummaryInput {
  member: MemberYear;
  year: number;
  club: string;
  logoUrl: string | null;
  avatar: { version: number } | null;
}

/** The summary card: the member, their six best figures and their personality. */
export async function drawSummaryPicture(input: SummaryInput, deps: DrawDeps = browserDeps): Promise<Blob> {
  const { member: m, year } = input;
  const [photo, logo] = await Promise.all([
    input.avatar ? deps.image(avatarUrl(m.callsign, input.avatar.version, 'large')) : Promise.resolve(null),
    input.logoUrl ? deps.image(input.logoUrl) : Promise.resolve(null),
    fontsReady(),
  ]);
  const { canvas, ctx } = start(deps, 15);
  const ink = token('--wa-on-wrap');
  const accent = token('--wa-wrap-accent');
  const panel = token('--wa-wrap-softer');

  avatar(ctx, m.callsign, photo, PICTURE.width / 2, 300, 150);
  ctx.fillStyle = ink;
  fit(ctx, m.callsign, 560, 800, 110, HEAD);
  fit(ctx, `My ${year} on the air`, 640, 600, 52);

  const figures = summaryFigures(m);
  const colW = 460;
  const rowH = 230;
  figures.forEach(([label, value], i) => {
    const x = PICTURE.width / 2 + (i % 2 === 0 ? -colW - 10 : 10);
    const y = 720 + Math.floor(i / 2) * (rowH + 20);
    ctx.fillStyle = panel;
    ctx.beginPath();
    ctx.roundRect(x, y, colW, rowH, 28);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.font = `500 38px ${FONT}`;
    ctx.fillText(label, x + colW / 2, y + 72);
    ctx.fillStyle = accent;
    ctx.font = `800 80px ${HEAD}`;
    let s = 80;
    while (ctx.measureText(value).width > colW - 40 && s > 30) ctx.font = `800 ${(s -= 4)}px ${HEAD}`;
    ctx.fillText(value, x + colW / 2, y + 170);
  });

  const p = PERSONALITIES.find((x) => x.id === m.personality.id);
  ctx.fillStyle = ink;
  if (p) fit(ctx, p.name, 1510, 800, 64, HEAD);
  footer(ctx, input.club, `${location.host}/wrapped/${year}/${m.callsign}`, logo);
  return blobOf(canvas);
}

export interface CardInput {
  headline: string;
  line?: string | undefined;
  theme: number;
  callsign: string;
  year: number;
  club: string;
}

/** One card's headline on its own gradient. */
export async function drawCardPicture(input: CardInput, deps: DrawDeps = browserDeps): Promise<Blob> {
  await fontsReady();
  const { canvas, ctx } = start(deps, input.theme);
  ctx.fillStyle = token('--wa-on-wrap');
  fit(ctx, input.callsign, 420, 800, 90, HEAD);
  fit(ctx, `${input.year} on the air`, 500, 600, 48);
  ctx.fillStyle = token('--wa-wrap-accent');
  fit(ctx, input.headline, 960, 800, 140, HEAD);
  ctx.fillStyle = token('--wa-on-wrap');
  if (input.line) fit(ctx, input.line, 1080, 500, 46);
  footer(ctx, input.club, `${location.host}/wrapped/${input.year}/${input.callsign}`, null);
  return blobOf(canvas);
}

/** Offers the picture through the share sheet when the device has one, otherwise downloads it. */
export async function sharePicture(blob: Blob, filename: string, url: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], filename, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
    try {
      await nav.share({ files: [file], url });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // A refused share falls back to the download.
    }
  }
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
  return 'downloaded';
}
