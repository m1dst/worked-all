/**
 * 021 (owner, 2026-12-05: "add some hero images to each page"): original line drawings for the navy
 * page banners, drawn for this site in the banner's own pale colour (tokens, via CSS). Decorative,
 * hidden from screen readers; the site serves them itself (no outside images).
 */
export type HeroArtKind = 'globe' | 'trophy' | 'chart' | 'antenna' | 'book';

/** Radio waves rising from a point, as concentric arcs. */
function Waves({ x, y, r = 18, n = 3 }: { x: number; y: number; r?: number; n?: number }) {
  return (
    <g className="hero-art__line">
      {Array.from({ length: n }, (_, i) => {
        const rr = r * (i + 1);
        return <path key={i} d={`M${x - rr * 0.7} ${y - rr * 0.7} A${rr} ${rr} 0 0 1 ${x + rr * 0.7} ${y - rr * 0.7}`} />;
      })}
    </g>
  );
}

function Globe() {
  return (
    <g>
      <circle cx="250" cy="125" r="95" className="hero-art__line" />
      <g className="hero-art__thin">
        {[30, 60, 85].map((rx) => (
          <ellipse key={rx} cx="250" cy="125" rx={rx} ry="95" />
        ))}
        {[-60, -30, 0, 30, 60].map((dy) => {
          const w = Math.sqrt(95 * 95 - dy * dy);
          return <path key={dy} d={`M${250 - w} ${125 + dy} H${250 + w}`} />;
        })}
      </g>
      <circle cx="286" cy="96" r="6" className="hero-art__dot" />
      <circle cx="212" cy="148" r="4" className="hero-art__dot" />
      <circle cx="262" cy="170" r="4" className="hero-art__dot" />
      <path d="M286 96 Q250 110 212 148" className="hero-art__thin" />
      <path d="M286 96 Q290 140 262 170" className="hero-art__thin" />
      <path d="M90 220 V150 M78 220 L90 150 L102 220 M82 190 H98" className="hero-art__line" />
      <Waves x={90} y={150} r={16} />
    </g>
  );
}

function Trophy() {
  return (
    <g className="hero-art__line">
      <path d="M190 50 H310 V95 Q310 150 250 160 Q190 150 190 95 Z" />
      <path d="M190 70 H160 Q155 115 195 120 M310 70 H340 Q345 115 305 120" />
      <path d="M250 160 V190 M215 200 H285 V215 H215 Z" />
      <g className="hero-art__thin">
        <path d="M110 70 l5 12 13 1 -10 8 4 13 -12 -7 -12 7 4 -13 -10 -8 13 -1 Z" />
        <path d="M370 120 l4 9 10 1 -8 6 3 10 -9 -5 -9 5 3 -10 -8 -6 10 -1 Z" />
        <path d="M120 170 l3 7 8 1 -6 5 2 8 -7 -4 -7 4 2 -8 -6 -5 8 -1 Z" />
      </g>
    </g>
  );
}

function Chart() {
  return (
    <g>
      <g className="hero-art__line">
        <path d="M120 215 H380" />
        {[
          [140, 150],
          [190, 115],
          [240, 135],
          [290, 80],
          [340, 55],
        ].map(([x, top]) => (
          <rect key={x} x={x! - 16} y={top} width="32" height={215 - top!} rx="3" />
        ))}
      </g>
      <path d="M140 132 L190 97 L240 117 L290 62 L340 37" className="hero-art__thin" />
      <circle cx="340" cy="37" r="6" className="hero-art__dot" />
    </g>
  );
}

function Antenna() {
  return (
    <g>
      <g className="hero-art__line">
        <path d="M250 220 L230 60 M250 220 L270 60 M230 60 H270 M222 40 H278" />
        <path d="M200 30 H300 M210 22 V38 M290 22 V38" />
      </g>
      <g className="hero-art__thin">
        {[90, 120, 150, 180, 205].map((y) => {
          const half = 20 - ((220 - y) / 160) * 10 + 10;
          return <path key={y} d={`M${250 - half} ${y} L${250 + half} ${y - 22} M${250 + half} ${y} L${250 - half} ${y - 22}`} />;
        })}
      </g>
      <Waves x={250} y={22} r={26} n={4} />
    </g>
  );
}

function Book() {
  return (
    <g>
      <g className="hero-art__line">
        <path d="M250 70 Q200 50 140 60 V200 Q200 190 250 210 Q300 190 360 200 V60 Q300 50 250 70 Z" />
        <path d="M250 70 V210" />
      </g>
      <g className="hero-art__thin">
        {[90, 110, 130, 150, 170].map((y) => (
          <path key={y} d={`M160 ${y} Q200 ${y - 8} 235 ${y + 4} M265 ${y + 4} Q300 ${y - 8} 340 ${y}`} />
        ))}
      </g>
      <path d="M300 40 H330 M300 40 V30 M318 52 l12 -12" className="hero-art__thin" />
    </g>
  );
}

const ART = { globe: Globe, trophy: Trophy, chart: Chart, antenna: Antenna, book: Book } as const;

export function HeroArt({ kind }: { kind: HeroArtKind }) {
  const Art = ART[kind];
  return (
    <svg className="hero-art" viewBox="0 0 440 240" preserveAspectRatio="xMaxYMid meet" aria-hidden="true" focusable="false">
      <Art />
    </svg>
  );
}
