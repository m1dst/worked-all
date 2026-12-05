/**
 * Worked All's mark (021, the owner's choice of concept A, 2026-12-05): a grid of squares, the
 * worked ones under a tick, and the last one still to get. Decorative: the "Worked All" text beside
 * it names the link. Colours are theme tokens; the same drawing is public/favicon.svg.
 */
const CELLS: [number, number][] = [
  [9, 9],
  [21, 9],
  [33, 9],
  [9, 21],
  [21, 21],
  [33, 21],
  [21, 33],
  [45, 33],
  [9, 45],
  [33, 45],
  [45, 45],
];
const WORKED: [number, number][] = [
  [9, 33],
  [21, 45],
  [33, 33],
  [45, 21],
];

export function BrandMark() {
  return (
    <svg className="brand__mark" viewBox="0 0 64 64" width="36" height="36" aria-hidden="true" focusable="false">
      <rect x="2" y="2" width="60" height="60" rx="10" className="brand__mark-ground" />
      {CELLS.map(([x, y]) => (
        <rect key={`c${x}-${y}`} x={x} y={y} width="10" height="10" rx="2" className="brand__mark-cell" />
      ))}
      {WORKED.map(([x, y]) => (
        <rect key={`w${x}-${y}`} x={x} y={y} width="10" height="10" rx="2" className="brand__mark-worked" />
      ))}
      <rect x="45" y="9" width="10" height="10" rx="2" className="brand__mark-last" />
      <path d="M14 38l12 12 24-24" className="brand__mark-tick" />
    </svg>
  );
}
