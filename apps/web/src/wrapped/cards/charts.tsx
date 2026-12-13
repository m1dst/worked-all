/** 029: the cards' drawings. All decorative (aria-hidden): each card gives the same figures in words. */
import { WORLD_DOTS, WORLD_MAP_SIZE, type Continent } from '../../pages/world-map.js';
import { useMotion } from '../count-up.js';
import { lonBucket } from '../motion.js';

/** Slices that each get a colour of their own (--wa-wrap-series-1…6). */
export const DONUT_SLICES = 6;

/**
 * The largest shares, largest first; past five, the rest are one share ("4 more bands"), so every
 * slice has a colour of its own. The cards' tables still list every share.
 */
export function topShares(parts: readonly [label: string, n: number][], noun = 'band'): [label: string, n: number][] {
  const sorted = [...parts].sort((a, b) => b[1] - a[1]);
  if (sorted.length <= DONUT_SLICES) return sorted;
  const rest = sorted.slice(DONUT_SLICES - 1);
  return [...sorted.slice(0, DONUT_SLICES - 1), [`${rest.length} more ${noun}s`, rest.reduce((s, [, n]) => s + n, 0)]];
}

/** A donut of shares (at most six: see topShares), with a thin gap between slices. */
export function Donut({ parts }: { parts: [label: string, n: number][] }) {
  const total = parts.reduce((s, [, n]) => s + n, 0) || 1;
  const R = 40;
  const C = 2 * Math.PI * R;
  const gap = parts.length > 1 ? 1.2 : 0;
  let at = 0;
  return (
    <svg className="wrap-donut" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      {parts.map(([label, n], i) => {
        const len = (n / total) * C;
        const el = (
          <circle
            key={label}
            className={`wrap-slice wrap-slice--${Math.min(i, DONUT_SLICES - 1) + 1}`}
            data-slice={Math.min(i, 11)}
            cx="50"
            cy="50"
            r={R}
            strokeDasharray={`${Math.max(len - gap, 0.01)} ${C - Math.max(len - gap, 0.01)}`}
            strokeDashoffset={-at}
            transform="rotate(-90 50 50)"
          />
        );
        at += len;
        return el;
      })}
    </svg>
  );
}

/** Plate carrée on the site's 2.5° dot grid, 80°N to 56°S. */
const toMap = (lat: number, lon: number): [number, number] => [(lon + 180) / 2.5, (80 - lat) / 2.5];

/** The site's dot-matrix world, with the worked places lit up (and, optionally, one in the spotlight). */
export function WorldDots({ points, spotlight }: { points: [string, number, number][]; spotlight?: string }) {
  return (
    <svg className="wrap-map" viewBox={`-1 -1 ${WORLD_MAP_SIZE.width + 1} ${WORLD_MAP_SIZE.height + 1}`} aria-hidden="true" focusable="false">
      {(Object.keys(WORLD_DOTS) as Continent[]).map((k) => (
        <path key={k} className="wrap-map-land" d={WORLD_DOTS[k]} />
      ))}
      {points.map(([prefix, lat, lon]) => {
        const [x, y] = toMap(lat, lon);
        return (
          <circle
            key={prefix}
            className={prefix === spotlight ? 'wrap-map-worked wrap-map-spot' : 'wrap-map-worked'}
            cx={x}
            cy={y}
            r={prefix === spotlight ? 2.2 : 1.1}
            data-lon={lonBucket(lon)}
          />
        );
      })}
    </svg>
  );
}

/** A great-circle-like arc that draws itself (decorative: the card gives the distance in words). */
export function Arc() {
  return (
    <svg className="wrap-arc" viewBox="0 0 200 80" aria-hidden="true" focusable="false">
      <circle className="wrap-arc-end" cx="16" cy="66" r="5" />
      <path className="wrap-arc-path" d="M16 66 Q100 -20 184 66" pathLength={1} />
      <circle className="wrap-arc-end wrap-arc-far" cx="184" cy="66" r="5" />
    </svg>
  );
}

/** Falling confetti for the schemes card; none at all with reduced motion. */
export function Confetti() {
  const motion = useMotion();
  if (!motion) return null;
  return (
    <div className="wrap-confetti" aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => (
        <span key={i} className={`wrap-confetti-bit wrap-confetti-bit--${(i % 6) + 1}`} />
      ))}
    </div>
  );
}

/** 033: the finale's burst of colour from the centre; none at all with reduced motion. */
export function Burst() {
  const motion = useMotion();
  if (!motion) return null;
  return (
    <div className="wrap-burst" aria-hidden="true">
      {Array.from({ length: 24 }, (_, i) => (
        <span key={i} className={`wrap-burst-bit wrap-confetti-bit--${(i % 6) + 1}`} data-i={i % 12} />
      ))}
    </div>
  );
}

/** Each personality's badge: a simple symbol in a ring. */
const SYMBOL: Record<string, string> = {
  'dx-hunter': 'M50 22v56M22 50h56M50 50m-16 0a16 16 0 1 0 32 0a16 16 0 1 0-32 0',
  'park-hunter': 'M50 20L28 56h14L30 74h40L58 56h14z',
  'band-hopper': 'M20 60l12-20 12 20 12-20 12 20 12-20',
  collector: 'M28 28h18v18H28zM54 28h18v18H54zM28 54h18v18H28zM54 54h18v18H54z',
  ragchewer: 'M24 30h52v30H46l-14 12V60h-8z',
  'key-pounder': 'M22 50h6M38 50h22M70 50h8',
  'data-whizz': 'M38 28l-14 22 14 22M62 28l14 22-14 22',
  'all-rounder': 'M50 20l9 19 21 3-15 15 4 21-19-10-19 10 4-21-15-15 21-3z',
};
export function Badge({ id }: { id: string }) {
  return (
    <svg className="wrap-badge" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <circle className="wrap-badge-ring" cx="50" cy="50" r="46" />
      <path className="wrap-badge-symbol" d={SYMBOL[id] ?? SYMBOL['all-rounder']} pathLength={1} />
    </svg>
  );
}
