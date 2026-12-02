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
  for (const m of css.slice(open + 1, close).matchAll(/(--wa-[a-z-]+)\s*:\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}

const light = block(':root {');
const dark = block(":root[data-theme='dark'] {");
const darkByPreference = block(":root:not([data-theme='light']) {");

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
  ['--wa-ink', '--wa-white', 7, 'body text on the page'],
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
  ['--wa-ok', '--wa-ok-surface', 4.5, 'success accents'],
  ['--wa-warn', '--wa-warn-surface', 3, 'warning border'],
  ['--wa-on-blue', '--wa-blue', 4.5, 'primary button text'],
  ['--wa-on-blue', '--wa-blue-hover', 4.5, 'hovered primary button text'],
  ['--wa-on-navy', '--wa-navy', 4.5, 'header text'],
  ['--wa-on-navy-muted', '--wa-navy', 4.5, 'club name in the header'],
  ['--wa-focus', '--wa-white', 3, 'focus ring on the page'],
  ['--wa-focus', '--wa-sky', 3, 'focus ring on panels'],
  ['--wa-on-navy', '--wa-navy', 3, 'focus ring in the header'],
  ['--wa-control', '--wa-white', 3, 'input borders'],
  ['--wa-control', '--wa-sky', 3, 'input borders on panels'],
  ['--wa-gold', '--wa-white', 3, 'gold medal dot'],
  ['--wa-silver', '--wa-white', 3, 'silver medal dot'],
  ['--wa-bronze', '--wa-white', 3, 'bronze medal dot'],
];

describe.each([
  ['light', light],
  ['dark', dark],
])('the %s theme', (_name, t) => {
  it.each(PAIRS)('%s on %s ≥ %s:1 (%s)', (fg, bg, min) => {
    expect(t[fg], fg).toBeDefined();
    expect(t[bg], bg).toBeDefined();
    expect(contrast(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(min);
  });
});

describe('theme structure', () => {
  it('the dark theme is the same whether chosen or taken from the device', () => {
    expect(darkByPreference).toEqual(dark);
  });

  it('both themes define the same tokens, including the six from master spec §9', () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).filter((k) => !['--wa-radius', '--wa-font', '--wa-mono'].includes(k)).sort());
    for (const k of ['--wa-navy', '--wa-blue', '--wa-sky', '--wa-line', '--wa-white', '--wa-ink']) expect(light[k], k).toBeDefined();
    expect(light['--wa-navy']).toBe('#0b2545');
    expect(light['--wa-blue']).toBe('#1d5fd1');
    expect(light['--wa-ink']).toBe('#1b2433');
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
