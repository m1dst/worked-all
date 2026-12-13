/**
 * 004 T051 (FR-037, FR-038, SC-011; constitution IX): every colour pair the site uses meets WCAG 2.2
 * AA in both themes, body text meets 7:1, and no stylesheet but theme.css holds a colour literal.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// jsdom's import.meta.url isn't a file URL; Vitest runs from the repository root.
const SRC = resolve(process.cwd(), 'apps/web/src');
const css = readFileSync(join(SRC, 'theme.css'), 'utf8');

function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`no ${selector} block`);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  const out: Record<string, string> = {};
  for (const m of css.slice(open + 1, close).matchAll(/(--wa-[a-z0-9-]+)\s*:\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}

const light = block(':root {');

function rgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a #rrggbb colour: ${hex}`);
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** [foreground, background, minimum ratio, what it is] */
const PAIRS: [string, string, number, string][] = [
  // 027: letters on each callsign badge colour
  ['--wa-avatar-ink', '--wa-avatar-blue', 4.5, 'callsign badge blue'],
  ['--wa-avatar-ink', '--wa-avatar-green', 4.5, 'callsign badge green'],
  ['--wa-avatar-ink', '--wa-avatar-purple', 4.5, 'callsign badge purple'],
  ['--wa-avatar-ink', '--wa-avatar-red', 4.5, 'callsign badge red'],
  ['--wa-avatar-ink', '--wa-avatar-teal', 4.5, 'callsign badge teal'],
  ['--wa-avatar-ink', '--wa-avatar-orange', 4.5, 'callsign badge orange'],
  ['--wa-avatar-ink', '--wa-avatar-slate', 4.5, 'callsign badge slate'],
  ['--wa-avatar-ink', '--wa-avatar-pink', 4.5, 'callsign badge pink'],
  ['--wa-ink', '--wa-white', 7, 'body text on the page'],
  // Award cards (owner, 2026-12-13): the place on its medal, and the overall winner's navy card.
  ['--wa-ink', '--wa-cert-gold', 4.5, 'place on a gold medal'],
  ['--wa-ink', '--wa-cert-silver', 4.5, 'place on a silver medal'],
  ['--wa-ink', '--wa-cert-bronze', 4.5, 'place on a bronze medal'],
  ['--wa-cert-gold', '--wa-navy', 4.5, "the overall winner's label"],
  ['--wa-on-navy-muted', '--wa-navy', 3, "pill borders on the overall winner's card"],
  ['--wa-fun-gold', '--wa-fun-green', 4.5, 'fun award labels and figures'],
  ['--wa-ink', '--wa-sky', 7, 'body text on panels and cards'],
  ['--wa-ink', '--wa-ok-surface', 7, 'text in a success notice'],
  ['--wa-ink', '--wa-warn-surface', 7, 'text in a warning notice'],
  ['--wa-ink', '--wa-danger-surface', 7, 'text in an error summary'],
  ['--wa-muted', '--wa-white', 4.5, 'hints on the page'],
  ['--wa-muted', '--wa-sky', 4.5, 'hints on panels'],
  ['--wa-blue', '--wa-white', 4.5, 'links and outline buttons'],
  ['--wa-blue', '--wa-sky', 4.5, 'links on panels'],
  ['--wa-blue-hover', '--wa-white', 4.5, 'hovered links'],
  ['--wa-danger', '--wa-white', 4.5, 'field errors'],
  ['--wa-danger', '--wa-danger-surface', 4.5, 'error summary title'],
  ['--wa-ok', '--wa-white', 4.5, '"Entered ✓"'],
  // 024: the rules editor's JSON colours, on the editor and on its active line.
  ['--wa-code-key', '--wa-white', 4.5, 'JSON property names'],
  ['--wa-code-string', '--wa-white', 4.5, 'JSON strings'],
  ['--wa-code-number', '--wa-white', 4.5, 'JSON numbers'],
  ['--wa-code-keyword', '--wa-white', 4.5, 'JSON true, false, null'],
  ['--wa-code-key', '--wa-code-active', 4.5, 'property names on the active line'],
  ['--wa-code-string', '--wa-code-active', 4.5, 'strings on the active line'],
  ['--wa-code-number', '--wa-code-active', 4.5, 'numbers on the active line'],
  ['--wa-code-keyword', '--wa-code-active', 4.5, 'keywords on the active line'],
  ['--wa-muted', '--wa-zebra', 4.5, 'editor line numbers'],
  ['--wa-ok', '--wa-ok-surface', 4.5, 'success accents'],
  ['--wa-warn', '--wa-warn-surface', 3, 'warning border'],
  ['--wa-on-blue', '--wa-blue', 4.5, 'primary button text'],
  ['--wa-on-bonus-2', '--wa-bonus-2', 4.5, 'a double bonus badge'],
  ['--wa-on-bonus-3', '--wa-bonus-3', 4.5, 'a triple bonus badge'],
  ['--wa-on-bonus-more', '--wa-bonus-more', 4.5, 'a bigger bonus badge'],
  ['--wa-on-blue', '--wa-blue-hover', 4.5, 'hovered primary button text'],
  ['--wa-on-navy', '--wa-navy', 4.5, 'header text'],
  ['--wa-on-navy-muted', '--wa-navy', 4.5, 'club name in the header'],
  ['--wa-focus', '--wa-white', 3, 'focus ring on the page'],
  ['--wa-focus', '--wa-sky', 3, 'focus ring on panels'],
  ['--wa-on-navy', '--wa-navy', 3, 'focus ring in the header'],
  ['--wa-control', '--wa-white', 3, 'input borders'],
  // 028: the edge round a flag, against the white and page backgrounds
  ['--wa-flag-edge', '--wa-white', 3, 'flag edge'],
  ['--wa-flag-edge', '--wa-page', 3, 'flag edge on the page background'],
  ['--wa-control', '--wa-sky', 3, 'input borders on panels'],
  ['--wa-gold', '--wa-white', 3, 'gold medal dot'],
  // 021: the club look (page background, header, banner, tables, call to action, footer).
  ['--wa-ink', '--wa-page', 7, 'body text on the page background'],
  ['--wa-muted', '--wa-page', 4.5, 'hints on the page background'],
  ['--wa-blue', '--wa-page', 4.5, 'links on the page background'],
  ['--wa-focus', '--wa-page', 3, 'focus ring on the page background'],
  ['--wa-control', '--wa-page', 3, 'input borders on the page background'],
  ['--wa-ink', '--wa-header', 7, 'navigation in the header'],
  ['--wa-blue', '--wa-header', 4.5, 'current and hovered navigation, underline'],
  ['--wa-focus', '--wa-header', 3, 'focus ring in the header'],
  ['--wa-on-navy', '--wa-navy-deep', 4.5, 'banner text at the gradient’s end'],
  ['--wa-on-navy-muted', '--wa-navy-deep', 4.5, 'banner subtitle at the gradient’s end'],
  ['--wa-on-th', '--wa-th', 4.5, 'table headings'],
  ['--wa-on-navy', '--wa-pill', 4.5, 'a hovered outline button on the banner'],
  // 021: league tables in the club website's style (light in both themes, like the logo's plate).
  ['--wa-league-ink', '--wa-league-cell', 7, 'league table cells'],
  // 023: callsign tiles (letters and their values).
  ['--wa-on-tile', '--wa-tile-face', 7, 'letters and values on callsign tiles'],
  ['--wa-tile-edge', '--wa-league-cell', 3, 'callsign tile edges'],
  // 026: fun awards and the themed certificates.
  ['--wa-fun-gold', '--wa-fun-green', 4.5, 'a fun award’s gold label on its green card'],
  ['--wa-on-fun-green', '--wa-fun-green', 7, 'text on a fun award card'],
  ['--wa-ink', '--wa-fun-paper', 7, 'text on a fun certificate'],
  ['--wa-on-tile', '--wa-tile-face', 7, 'tiles on a certificate'],
  ['--wa-tile-edge', '--wa-fun-paper', 3, 'tile edges on a fun certificate'],
  ['--wa-on-bingo-ball', '--wa-white', 7, 'the number on a bingo ball’s face'],
  ['--wa-league-ink', '--wa-league-head', 7, 'league table headings'],
  ['--wa-league-ink', '--wa-league-label', 7, 'league table callsign column'],
  ['--wa-league-link', '--wa-league-label', 4.5, 'callsign links in a league table'],
  ['--wa-league-link', '--wa-league-cell', 4.5, 'links in league table cells'],
  ['--wa-league-link', '--wa-league-head', 3, 'focus ring in league table headings'],
  ['--wa-league-ink', '--wa-league-top', 7, 'a top score in its column'],
  ['--wa-on-league-overall', '--wa-league-overall', 4.5, 'the overall winner’s total'],
  ['--wa-ink', '--wa-zebra', 7, 'text in shaded table rows'],
  ['--wa-blue', '--wa-zebra', 4.5, 'links in shaded table rows'],
  ['--wa-on-cta', '--wa-cta', 4.5, 'the Register button'],
  ['--wa-on-cta', '--wa-cta-hover', 4.5, 'the hovered Register button'],
  ['--wa-on-footer', '--wa-footer', 7, 'footer text'],
  ['--wa-on-footer-muted', '--wa-footer', 4.5, 'footer small print'],
  ['--wa-footer-link', '--wa-footer', 4.5, 'footer links'],
  ['--wa-silver', '--wa-white', 3, 'silver medal dot'],
  ['--wa-bronze', '--wa-white', 3, 'bronze medal dot'],
  // 030: the organiser Activity charts and figures.
  ['--wa-navy', '--wa-white', 4.5, 'an Activity figure; the second chart series'],
  ['--wa-cta', '--wa-white', 3, 'the third Activity chart series'],
  ['--wa-control', '--wa-white', 3, 'the fourth Activity chart series'],
  // The redesigned certificates (2026-12-12): every word sits on the panel, over the map's dots at worst.
  ['--wa-ink', '--wa-cert-panel', 7, 'certificate text on its panel'],
  ['--wa-cert-muted', '--wa-cert-panel', 4.5, 'a certificate’s small print'],
  ['--wa-ink', '--wa-cert-map-own', 7, 'certificate text over the map’s own continent'],
  ['--wa-cert-muted', '--wa-cert-map-own', 4.5, 'small print over the map’s own continent'],
  ['--wa-cert-muted', '--wa-cert-map', 4.5, 'small print over the map'],
  ['--wa-cert-qr', '--wa-cert-panel', 7, 'the QR code'],
  // 029: the "Worked all continents" pill.
  ['--wa-ink', '--wa-wrap-accent', 7, 'the all-continents pill'],
  // 029: the band donut's slices on the Bands card.
  ['--wa-wrap-series-1', '--wa-wrap-4-from', 3, 'band donut slice 1 (from)'],
  ['--wa-wrap-series-1', '--wa-wrap-4-to', 3, 'band donut slice 1 (to)'],
  ['--wa-wrap-series-2', '--wa-wrap-4-from', 3, 'band donut slice 2 (from)'],
  ['--wa-wrap-series-2', '--wa-wrap-4-to', 3, 'band donut slice 2 (to)'],
  ['--wa-wrap-series-3', '--wa-wrap-4-from', 3, 'band donut slice 3 (from)'],
  ['--wa-wrap-series-3', '--wa-wrap-4-to', 3, 'band donut slice 3 (to)'],
  ['--wa-wrap-series-4', '--wa-wrap-4-from', 3, 'band donut slice 4 (from)'],
  ['--wa-wrap-series-4', '--wa-wrap-4-to', 3, 'band donut slice 4 (to)'],
  ['--wa-wrap-series-5', '--wa-wrap-4-from', 3, 'band donut slice 5 (from)'],
  ['--wa-wrap-series-5', '--wa-wrap-4-to', 3, 'band donut slice 5 (to)'],
  ['--wa-wrap-series-6', '--wa-wrap-4-from', 3, 'band donut slice 6 (from)'],
  ['--wa-wrap-series-6', '--wa-wrap-4-to', 3, 'band donut slice 6 (to)'],
  // 029: Year on the Air: words on both ends of every card's gradient; the gold accent is only
  // used for large figures (3:1).
  ['--wa-on-wrap', '--wa-wrap-1-from', 4.5, 'Hello card text (from)'],
  ['--wa-wrap-accent', '--wa-wrap-1-from', 3, 'Hello card big figure (from)'],
  ['--wa-on-wrap', '--wa-wrap-1-to', 4.5, 'Hello card text (to)'],
  ['--wa-wrap-accent', '--wa-wrap-1-to', 3, 'Hello card big figure (to)'],
  ['--wa-on-wrap', '--wa-wrap-2-from', 4.5, 'The big number card text (from)'],
  ['--wa-wrap-accent', '--wa-wrap-2-from', 3, 'The big number card big figure (from)'],
  ['--wa-on-wrap', '--wa-wrap-2-to', 4.5, 'The big number card text (to)'],
  ['--wa-wrap-accent', '--wa-wrap-2-to', 3, 'The big number card big figure (to)'],
  ['--wa-on-wrap', '--wa-wrap-3-from', 4.5, 'Your rhythm card text (from)'],
  ['--wa-wrap-accent', '--wa-wrap-3-from', 3, 'Your rhythm card big figure (from)'],
  ['--wa-on-wrap', '--wa-wrap-3-to', 4.5, 'Your rhythm card text (to)'],
  ['--wa-wrap-accent', '--wa-wrap-3-to', 3, 'Your rhythm card big figure (to)'],
  ['--wa-on-wrap', '--wa-wrap-4-from', 4.5, 'Bands card text (from)'],
  ['--wa-wrap-accent', '--wa-wrap-4-from', 3, 'Bands card big figure (from)'],
  ['--wa-on-wrap', '--wa-wrap-4-to', 4.5, 'Bands card text (to)'],
  ['--wa-wrap-accent', '--wa-wrap-4-to', 3, 'Bands card big figure (to)'],
  ['--wa-on-wrap', '--wa-wrap-5-from', 4.5, 'Modes card text (from)'],
  ['--wa-wrap-accent', '--wa-wrap-5-from', 3, 'Modes card big figure (from)'],
  ['--wa-on-wrap', '--wa-wrap-5-to', 4.5, 'Modes card text (to)'],
  ['--wa-wrap-accent', '--wa-wrap-5-to', 3, 'Modes card big figure (to)'],
  ['--wa-on-wrap', '--wa-wrap-6-from', 4.5, 'Around the world card text (from)'],
  ['--wa-wrap-accent', '--wa-wrap-6-from', 3, 'Around the world card big figure (from)'],
  ['--wa-on-wrap', '--wa-wrap-6-to', 4.5, 'Around the world card text (to)'],
  ['--wa-wrap-accent', '--wa-wrap-6-to', 3, 'Around the world card big figure (to)'],
  ['--wa-on-wrap', '--wa-wrap-7-from', 4.5, 'New for you card text (from)'],
  ['--wa-wrap-accent', '--wa-wrap-7-from', 3, 'New for you card big figure (from)'],
  ['--wa-on-wrap', '--wa-wrap-7-to', 4.5, 'New for you card text (to)'],
  ['--wa-wrap-accent', '--wa-wrap-7-to', 3, 'New for you card big figure (to)'],
  ['--wa-on-wrap', '--wa-wrap-8-from', 4.5, 'Furthest contact card text (from)'],
  ['--wa-wrap-accent', '--wa-wrap-8-from', 3, 'Furthest contact card big figure (from)'],
  ['--wa-on-wrap', '--wa-wrap-8-to', 4.5, 'Furthest contact card text (to)'],
  ['--wa-wrap-accent', '--wa-wrap-8-to', 3, 'Furthest contact card big figure (to)'],
  ['--wa-on-wrap', '--wa-wrap-9-from', 4.5, 'Rarest catch card text (from)'],
  ['--wa-wrap-accent', '--wa-wrap-9-from', 3, 'Rarest catch card big figure (from)'],
  ['--wa-on-wrap', '--wa-wrap-9-to', 4.5, 'Rarest catch card text (to)'],
  ['--wa-wrap-accent', '--wa-wrap-9-to', 3, 'Rarest catch card big figure (to)'],
  ['--wa-on-wrap', '--wa-wrap-10-from', 4.5, 'Your QSO buddy card text (from)'],
  ['--wa-wrap-accent', '--wa-wrap-10-from', 3, 'Your QSO buddy card big figure (from)'],
  ['--wa-on-wrap', '--wa-wrap-10-to', 4.5, 'Your QSO buddy card text (to)'],
  ['--wa-wrap-accent', '--wa-wrap-10-to', 3, 'Your QSO buddy card big figure (to)'],
  ['--wa-on-wrap', '--wa-wrap-11-from', 4.5, 'Grid squares card text (from)'],
  ['--wa-wrap-accent', '--wa-wrap-11-from', 3, 'Grid squares card big figure (from)'],
  ['--wa-on-wrap', '--wa-wrap-11-to', 4.5, 'Grid squares card text (to)'],
  ['--wa-wrap-accent', '--wa-wrap-11-to', 3, 'Grid squares card big figure (to)'],
  ['--wa-on-wrap', '--wa-wrap-12-from', 4.5, 'Out and about card text (from)'],
  ['--wa-wrap-accent', '--wa-wrap-12-from', 3, 'Out and about card big figure (from)'],
  ['--wa-on-wrap', '--wa-wrap-12-to', 4.5, 'Out and about card text (to)'],
  ['--wa-wrap-accent', '--wa-wrap-12-to', 3, 'Out and about card big figure (to)'],
  ['--wa-on-wrap', '--wa-wrap-13-from', 4.5, 'Your schemes card text (from)'],
  ['--wa-wrap-accent', '--wa-wrap-13-from', 3, 'Your schemes card big figure (from)'],
  ['--wa-on-wrap', '--wa-wrap-13-to', 4.5, 'Your schemes card text (to)'],
  ['--wa-wrap-accent', '--wa-wrap-13-to', 3, 'Your schemes card big figure (to)'],
  ['--wa-on-wrap', '--wa-wrap-14-from', 4.5, 'Your on-air personality card text (from)'],
  ['--wa-wrap-accent', '--wa-wrap-14-from', 3, 'Your on-air personality card big figure (from)'],
  ['--wa-on-wrap', '--wa-wrap-14-to', 4.5, 'Your on-air personality card text (to)'],
  ['--wa-wrap-accent', '--wa-wrap-14-to', 3, 'Your on-air personality card big figure (to)'],
  ['--wa-on-wrap', '--wa-wrap-15-from', 4.5, 'Your year in one picture card text (from)'],
  ['--wa-wrap-accent', '--wa-wrap-15-from', 3, 'Your year in one picture card big figure (from)'],
  ['--wa-on-wrap', '--wa-wrap-15-to', 4.5, 'Your year in one picture card text (to)'],
  ['--wa-wrap-accent', '--wa-wrap-15-to', 3, 'Your year in one picture card big figure (to)'],
];

describe.each([['light', light]])('the %s theme', (_name, t) => {
  it.each(PAIRS)('%s on %s ≥ %s:1 (%s)', (fg, bg, min) => {
    expect(t[fg], fg).toBeDefined();
    expect(t[bg], bg).toBeDefined();
    expect(contrast(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(min);
  });
});

describe('theme structure', () => {
  it('there is no dark theme (owner, 2026-12-05): one palette, light only', () => {
    expect(css).not.toMatch(/prefers-color-scheme|data-theme/);
    expect(light['color-scheme' as never]).toBeUndefined();
    expect(css).toMatch(/color-scheme:\s*light;/);
  });

  it('the theme defines the six tokens from master spec §9', () => {
    for (const k of ['--wa-navy', '--wa-blue', '--wa-sky', '--wa-line', '--wa-white', '--wa-ink']) expect(light[k], k).toBeDefined();
    // 021: the club website's colours (owner, 2026-12-05).
    expect(light['--wa-navy']).toBe('#0b2a4a');
    expect(light['--wa-blue']).toBe('#1474c4');
    expect(light['--wa-cta']).toBe('#d7372a');
  });

  it('no other stylesheet holds a colour literal: components use tokens', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.css') && !p.endsWith('theme.css')) files.push(p);
      }
    };
    walk(SRC);
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i);
  });
});
