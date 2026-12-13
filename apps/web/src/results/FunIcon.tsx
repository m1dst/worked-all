/**
 * 026 (owner, 2026-12-13: "add some graphics"): a small line drawing for each fun award, in the
 * card's gold medallion. Decorative only (the award's name is its heading), so hidden from screen
 * readers. Strokes use `currentColor`; colours come from the stylesheet's tokens.
 */
import type { ReactNode } from 'react';

const ICONS: Record<string, ReactNode> = {
  // A cog: grinding through the contacts.
  grinder: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
      <circle cx="12" cy="12" r="6.5" />
    </>
  ),
  // Crosshairs: few contacts, every one counting.
  sniper: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 1.5v5M12 17.5v5M1.5 12h5M17.5 12h5" />
    </>
  ),
  // A long arc over the horizon to a far station.
  'long-hauler': (
    <>
      <path d="M3 19c3-9 12-13 18-12" />
      <path d="M17 4l4 3-3.5 3.5" />
      <path d="M2 21h20" />
      <circle cx="3.5" cy="18.5" r="1" />
    </>
  ),
  // The globe.
  globetrotter: (
    <>
      <circle cx="12" cy="12" r="9" />
      <ellipse cx="12" cy="12" rx="4" ry="9" />
      <path d="M3 12h18M4.5 7.5h15M4.5 16.5h15" />
    </>
  ),
  // A mast sending all day.
  'never-off-air': (
    <>
      <path d="M12 9l-4 12M12 9l4 12M9.3 17h5.4" />
      <circle cx="12" cy="8" r="1.5" />
      <path d="M8.5 4.5a5 5 0 0 0 0 7M15.5 4.5a5 5 0 0 1 0 7M5.7 2a9 9 0 0 0 0 12M18.3 2a9 9 0 0 1 0 12" />
    </>
  ),
  // A four-leaf clover.
  'lucky-charm': (
    <>
      <path d="M12 12c-4-1-6-3-5-5.5s4-1.5 5 1.5c1-3 4-4 5-1.5s-1 4.5-5 5.5z" />
      <path d="M12 12c-4 1-6 3-5 5.5s4 1.5 5-1.5c1 3 4 4 5 1.5s-1-4.5-5-5.5z" />
      <path d="M12 12l3 9" />
    </>
  ),
  // The moon and a star.
  'night-owl': (
    <>
      <path d="M15 3.5a8.5 8.5 0 1 0 5.5 13A7 7 0 0 1 15 3.5z" />
      <path d="M18.5 3v3M17 4.5h3" />
    </>
  ),
  // A stopwatch: one long day.
  marathon: (
    <>
      <circle cx="12" cy="13.5" r="7.5" />
      <path d="M12 13.5V9M10 2.5h4M12 2.5V6M18.5 6.5l1.5-1.5" />
    </>
  ),
  // A flame: the streak kept alight.
  'iron-streak': (
    <>
      <path d="M12 21.5c-4 0-6.5-2.7-6.5-6.2 0-4 3.4-5.8 4-10.3 2.7 1.8 3.6 4.4 3.2 6.6 1-.6 1.8-1.7 2-3 2 1.9 3.8 4.2 3.8 6.7 0 3.5-2.5 6.2-6.5 6.2z" />
      <path d="M12 21.5c-1.7 0-2.8-1.2-2.8-2.8 0-1.9 1.6-2.6 2.2-4.4 1.8 1.2 3.4 2.5 3.4 4.4 0 1.6-1.1 2.8-2.8 2.8z" />
    </>
  ),
  // Bars of different heights: band after band.
  'band-hopper': <path d="M3 20h18M5 20v-5M9 20V9M13 20v-8M17 20V5M7 6l2-2 2 2M15 2.5l2 2" />,
  // Sliders: mode after mode.
  'mode-master': (
    <>
      <path d="M5 3v18M12 3v18M19 3v18" />
      <rect x="3" y="13" width="4" height="3" rx="1" />
      <rect x="10" y="6" width="4" height="3" rx="1" />
      <rect x="17" y="10" width="4" height="3" rx="1" />
    </>
  ),
  // A compass.
  'zone-ranger': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
      <path d="M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21" />
    </>
  ),
  // A grid of squares, one ticked.
  'grid-collector': (
    <>
      <rect x="3" y="3" width="18" height="18" rx="1.5" />
      <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
      <path d="M10.5 12l1.2 1.2 2-2.4" />
    </>
  ),
  // An island in the sea.
  'island-hopper': (
    <>
      <path d="M2 19c2 1.3 4 1.3 6 0s4-1.3 6 0 4 1.3 6 0" />
      <path d="M5 16c2-3 12-3 14 0" />
      <path d="M12 15V7M12 7c-1.5-2-4-2.5-6-1.5M12 7c1.5-2 4-2.5 6-1.5M12 7c-1-1.8-1-3.5 0-4.5" />
    </>
  ),
  // A lightning bolt: distance from little power.
  'miles-per-watt': <path d="M13.5 2L5 13.5h6L10 22l9-12h-6.2z" />,
  // Two operators side by side.
  'club-spirit': (
    <>
      <circle cx="8" cy="8" r="3" />
      <circle cx="16.5" cy="8.5" r="2.5" />
      <path d="M2.5 20c.5-4 3-6 5.5-6s5 2 5.5 6M13.5 14.5c.9-.6 1.9-.9 3-.9 2.3 0 4.3 1.8 4.8 5.4" />
    </>
  ),
  // A letter tile.
  wordsmith: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
      <path d="M8 16l4-9 4 9M9.5 13h5" />
    </>
  ),
};

// Any award without a drawing of its own gets a star.
const STAR = <path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" />;

export function FunIcon({ kind, className }: { kind: string; className?: string }) {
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
      data-kind={kind in ICONS ? kind : 'star'}
    >
      {ICONS[kind] ?? STAR}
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
