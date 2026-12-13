/**
 * 026 (owner, 2026-12-13: "add some graphics"): a small line drawing for each fun award, in the
 * card's gold medallion. Decorative only (the award's name is its heading), so hidden from screen
 * readers. Strokes use `currentColor`; colours come from the stylesheet's tokens.
 */
import { useEffect, useState } from 'react';

/** The awards with a drawing of their own; the drawings themselves load in their own chunk. */
const KINDS = new Set([
  'grinder',
  'sniper',
  'long-hauler',
  'globetrotter',
  'never-off-air',
  'lucky-charm',
  'night-owl',
  'marathon',
  'iron-streak',
  'mode-master',
  'zone-ranger',
  'grid-collector',
  'island-hopper',
  'club-spirit',
  'wordsmith',
]);

type Drawings = typeof import('./fun-drawings.js');
let drawings: Drawings | null = null;

/** The drawings, once loaded (every FunIcon on the page shares one import). */
function useDrawings(): Drawings | null {
  const [d, setD] = useState(drawings);
  useEffect(() => {
    if (d) return;
    let live = true;
    void import('./fun-drawings.js').then((m) => {
      drawings = m;
      if (live) setD(m);
    });
    return () => {
      live = false;
    };
  }, [d]);
  return d;
}

export function FunIcon({ kind, className }: { kind: string; className?: string }) {
  const d = useDrawings();
  const known = KINDS.has(kind);
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-kind={known ? kind : 'star'}
    >
      {d && (known ? d.ICONS[kind] : d.STAR)}
    </svg>
  );
}

/** Radio waves for a card's corner: decoration only. */
export function FunWaves({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 120" width="120" height="120" fill="none" stroke="currentColor" aria-hidden="true" focusable="false">
      {/* Quarter circles inside the box, so nothing reaches past the card. */}
      <path d="M120 90a30 30 0 0 0-30 30M120 65a55 55 0 0 0-55 55M120 40a80 80 0 0 0-80 80M120 15a105 105 0 0 0-105 105" />
    </svg>
  );
}

/** The figure with its first number picked out ("18,519 QSOs"); the text read aloud is unchanged. */
export function FunFigure({ text }: { text: string }) {
  const m = /\d[\d,.]*%?/.exec(text);
  if (!m) return <>{text}</>;
  return (
    <>
      {text.slice(0, m.index)}
      <strong className="fun-card__number">{m[0]}</strong>
      {text.slice(m.index + m[0].length)}
    </>
  );
}
