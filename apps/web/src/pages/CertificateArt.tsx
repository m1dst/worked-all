/**
 * The artwork that matches a certificate to its contest (026 US6, research R13; redrawn 2026-12-12,
 * owner: "really cool designs … lots of colour"). Each design has a coloured frame behind the
 * certificate's light panel (`CertificateBackdrop`) and pieces drawn over its edges
 * (`CertificateOverlay`): a rosette for the place, bingo balls, the hills. Inline SVG only, no
 * images; every piece is decoration, hidden from assistive technology, kept clear of the words, and
 * coloured from theme.css through classes (the site's CSP allows no inline styles).
 */
import { useId } from 'react';
import { CallsignTiles, type TileValues } from '../frame/CallsignTiles.js';
import { WORLD_DOTS, WORLD_MAP_SIZE, type Continent } from './world-map.js';

export type ThemeName = 'tiles' | 'bingo' | 'outdoors' | 'distance' | 'classic';
export interface CertificateTheme {
  name: ThemeName;
  tiles?: TileValues;
  /** classic: the continents the contest's countries are in, picked out on the map (none = the world). */
  continents?: string[];
}
export type CertificateKind = 'award' | 'participation' | 'fun';

/**
 * The classic panel's faint world map (owner, 2026-12-12: "Worked all Europe/Asia … a faint map in
 * the background"): dots on land, the contest's own continents a shade darker. Pale enough that
 * every word over it keeps AA contrast (contrast.test.ts).
 */
export function WorldMap({ continents = [] }: { continents?: string[] }) {
  const own = new Set(continents);
  return (
    <svg
      className="certificate__map"
      viewBox={`-1 -1 ${WORLD_MAP_SIZE.width + 1} ${WORLD_MAP_SIZE.height + 1}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      {(Object.keys(WORLD_DOTS) as Continent[]).map((k) => (
        <path key={k} className={own.has(k) ? 'cert-map-own' : 'cert-map-land'} d={WORLD_DOTS[k]} />
      ))}
    </svg>
  );
}

/** Words as rows of tiles (a fun award's name on a tiles certificate), with the plain words for screen readers. */
export function WordTiles({ text, tiles }: { text: string; tiles: TileValues }) {
  return (
    <>
      <span className="word-tiles" aria-hidden="true">
        {text.split(/\s+/).map((w, i) => (
          <CallsignTiles key={i} callsign={w} tiles={tiles} />
        ))}
      </span>
      <span className="visually-hidden">{text}</span>
    </>
  );
}

// ── The frames ────────────────────────────────────────────────────────────────────────────────
// Each fills the whole certificate at its own size (no viewBox, so nothing stretches); patterns
// repeat in CSS pixels. The ids are per certificate, as the print-all page shows many at once.

function ClassicFrame({ id }: { id: string }) {
  return (
    <>
      <defs>
        <pattern id={`${id}-waves`} width="96" height="28" patternUnits="userSpaceOnUse">
          <path className="cert-wave-a" d="M0 7 Q24 -3 48 7 T96 7" />
          <path className="cert-wave-b" d="M0 21 Q24 11 48 21 T96 21" />
        </pattern>
      </defs>
      <rect className="cert-navy" width="100%" height="100%" />
      <rect fill={`url(#${id}-waves)`} width="100%" height="100%" />
    </>
  );
}

/** A Latin square of the five kinds of square, so every colour shows in every row and column. */
const SQUARES = ['cert-tw', 'cert-dl', 'cert-sq', 'cert-dw', 'cert-tl'];
function TilesFrame({ id }: { id: string }) {
  return (
    <>
      <defs>
        <pattern id={`${id}-board`} width="150" height="150" patternUnits="userSpaceOnUse">
          {Array.from({ length: 25 }, (_, i) => {
            const x = i % 5;
            const y = Math.floor(i / 5);
            return <rect key={i} className={SQUARES[(x + 2 * y) % 5]} x={x * 30 + 2} y={y * 30 + 2} width="26" height="26" rx="3" />;
          })}
        </pattern>
      </defs>
      <rect className="cert-board" width="100%" height="100%" />
      <rect fill={`url(#${id}-board)`} width="100%" height="100%" />
    </>
  );
}

const CONFETTI: [number, number, number, string][] = [
  [8, 10, 5, 'cert-ball-b'],
  [40, 18, 3, 'cert-ball-o'],
  [70, 8, 4, 'cert-ball-g'],
  [22, 44, 4, 'cert-ball-i'],
  [58, 40, 6, 'cert-ball-n'],
  [84, 52, 3, 'cert-ball-b'],
  [10, 74, 3, 'cert-ball-g'],
  [44, 70, 5, 'cert-ball-o'],
  [76, 82, 4, 'cert-ball-i'],
];
function BingoFrame({ id }: { id: string }) {
  return (
    <>
      <defs>
        <pattern id={`${id}-confetti`} width="92" height="92" patternUnits="userSpaceOnUse">
          {CONFETTI.map(([x, y, r, c]) => (
            <circle key={`${x}-${y}`} className={c} cx={x} cy={y} r={r} />
          ))}
        </pattern>
      </defs>
      <rect className="cert-hall" width="100%" height="100%" />
      <rect fill={`url(#${id}-confetti)`} width="100%" height="100%" />
    </>
  );
}

function OutdoorsFrame({ id }: { id: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop className="cert-stop-sky-a" offset="0" />
          <stop className="cert-stop-sky-b" offset="0.55" />
          <stop className="cert-stop-sky-c" offset="1" />
        </linearGradient>
      </defs>
      <rect fill={`url(#${id}-sky)`} width="100%" height="100%" />
    </>
  );
}

const STARS: [number, number, number][] = [
  [6, 8, 1.2],
  [30, 20, 0.8],
  [52, 6, 1.6],
  [70, 30, 1],
  [14, 40, 1.4],
  [44, 48, 0.8],
  [64, 62, 1.3],
  [22, 70, 1],
  [78, 76, 0.9],
];
function DistanceFrame({ id }: { id: string }) {
  return (
    <>
      <defs>
        <radialGradient id={`${id}-night`} cx="0.5" cy="0.45" r="0.75">
          <stop className="cert-stop-night-b" offset="0" />
          <stop className="cert-stop-night" offset="1" />
        </radialGradient>
        <pattern id={`${id}-stars`} width="84" height="84" patternUnits="userSpaceOnUse">
          {STARS.map(([x, y, r]) => (
            <circle key={`${x}-${y}`} className="cert-star" cx={x} cy={y} r={r} />
          ))}
        </pattern>
      </defs>
      <rect fill={`url(#${id}-night)`} width="100%" height="100%" />
      <rect fill={`url(#${id}-stars)`} width="100%" height="100%" />
    </>
  );
}

/** Great-circle paths sweeping across the frame and behind the panel. */
function Paths() {
  return (
    <svg className="certificate__paths" viewBox="0 0 1000 600" preserveAspectRatio="none" focusable="false">
      <path className="cert-path cert-path-a" d="M-20 520 Q300 -120 1020 160" />
      <path className="cert-path cert-path-b" d="M-20 120 Q520 -60 1020 420" />
      <path className="cert-path cert-path-c" d="M60 620 Q560 260 1020 40" />
    </svg>
  );
}

function Globe() {
  return (
    <svg className="certificate__globe" viewBox="0 0 200 200" focusable="false">
      <circle className="cert-ocean" cx="100" cy="100" r="96" />
      {[30, 60, 84].map((rx) => (
        <ellipse key={rx} className="cert-grid" cx="100" cy="100" rx={rx} ry="96" />
      ))}
      <line className="cert-grid" x1="100" y1="4" x2="100" y2="196" />
      {[-64, -32, 0, 32, 64].map((dy) => {
        const half = Math.sqrt(96 * 96 - dy * dy);
        return <line key={dy} className="cert-grid" x1={100 - half} y1={100 + dy} x2={100 + half} y2={100 + dy} />;
      })}
      <circle className="cert-grid" cx="100" cy="100" r="96" />
    </svg>
  );
}

function Sun() {
  return (
    <svg className="certificate__sun" viewBox="0 0 200 200" focusable="false">
      {Array.from({ length: 12 }, (_, i) => (
        <line key={i} className="cert-ray" x1="100" y1="100" x2="100" y2="6" transform={`rotate(${i * 30} 100 100)`} />
      ))}
      <circle className="cert-sun" cx="100" cy="100" r="52" />
    </svg>
  );
}

/** The design's frame, behind the panel. Classic is drawn too: the club's navy with blue waves. */
export function CertificateBackdrop({ theme }: { theme: CertificateTheme }) {
  const id = `cert${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <div className="certificate__art" aria-hidden="true">
      <svg className="certificate__frame" width="100%" height="100%" focusable="false">
        {theme.name === 'classic' && <ClassicFrame id={id} />}
        {theme.name === 'tiles' && <TilesFrame id={id} />}
        {theme.name === 'bingo' && <BingoFrame id={id} />}
        {theme.name === 'outdoors' && <OutdoorsFrame id={id} />}
        {theme.name === 'distance' && <DistanceFrame id={id} />}
      </svg>
      {theme.name === 'outdoors' && <Sun />}
      {theme.name === 'distance' && (
        <>
          <Paths />
          <Globe />
        </>
      )}
    </div>
  );
}

// ── Over the edges ────────────────────────────────────────────────────────────────────────────

const PLACE_CLASS = ['', 'gold', 'silver', 'bronze'];
const SUFFIX: Record<number, string> = { 1: 'st', 2: 'nd', 3: 'rd' };
const ordinalShort = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (SUFFIX[n % 10] ?? 'th')}`;

/** A rosette with ribbon tails: the place for an award, "Well done" for taking part, a star for fun. */
function Rosette({ kind, place }: { kind: CertificateKind; place: number | null }) {
  const metal = kind === 'award' && place !== null && place <= 3 ? PLACE_CLASS[place] : kind === 'fun' ? 'gold' : 'blue';
  const petals = Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2;
    return <circle key={i} className={`cert-rim-${metal}`} cx={60 + Math.cos(a) * 43} cy={58 + Math.sin(a) * 43} r="10" />;
  });
  // The words sit in an HTML label over the white face (not SVG text), so contrast checks see them on white.
  return (
    <span className="certificate__rosette">
      <svg viewBox="0 0 120 160" focusable="false">
        <polygon className="cert-ribbon-a" points="38,80 60,90 46,156 34,144 22,152" />
        <polygon className="cert-ribbon-b" points="82,80 60,90 74,156 86,144 98,152" />
        {petals}
        <circle className={`cert-metal-${metal}`} cx="60" cy="58" r="45" />
        <circle className={`cert-ring-${metal}`} cx="60" cy="58" r="36" />
        <circle className="cert-face" cx="60" cy="58" r="31" />
        {kind === 'fun' && (
          <polygon
            className={`cert-metal-${metal}`}
            points={Array.from({ length: 10 }, (_, i) => {
              const r = i % 2 ? 9 : 22;
              const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
              return `${60 + Math.cos(a) * r},${58 + Math.sin(a) * r}`;
            }).join(' ')}
          />
        )}
      </svg>
      {kind === 'award' && place !== null ? (
        <span className="certificate__rosette-label">{ordinalShort(place)}</span>
      ) : kind !== 'fun' ? (
        <span className="certificate__rosette-label certificate__rosette-label--small">
          Well
          <br />
          done
        </span>
      ) : null}
    </span>
  );
}

const BALLS: [string, number, string][] = [
  ['B', 7, 'b'],
  ['I', 22, 'i'],
  ['N', 38, 'n'],
  ['G', 51, 'g'],
  ['O', 73, 'o'],
];
function Ball({ letter, n, c }: { letter: string; n: number; c: string }) {
  return (
    <span className={`certificate__ball certificate__ball--${c}`}>
      <svg viewBox="0 0 80 80" focusable="false">
        <circle className={`cert-ball-${c} cert-ball-edge`} cx="40" cy="40" r="37" />
        <circle className="cert-face" cx="40" cy="40" r="23" />
        <ellipse className="cert-shine" cx="24" cy="18" rx="9" ry="5" transform="rotate(-30 24 18)" />
      </svg>
      <span className="certificate__ball-label">
        <span className="certificate__ball-letter">{letter}</span>
        <span className="certificate__ball-number">{n}</span>
      </span>
    </span>
  );
}

function Hills() {
  const pine = (x: number, y: number, s: number) => (
    <g key={`${x}-${y}`} transform={`translate(${x} ${y}) scale(${s})`}>
      <polygon className="cert-pine" points="0,-30 -10,-4 10,-4" />
      <polygon className="cert-pine" points="0,-40 -8,-18 8,-18" />
      <rect className="cert-pine" x="-1.5" y="-4" width="3" height="6" />
    </g>
  );
  return (
    <svg className="certificate__hills" viewBox="0 0 1000 170" preserveAspectRatio="none" focusable="false">
      <path className="cert-peak-far" d="M0 120 L90 60 L160 96 L270 18 L360 88 L460 40 L560 100 L660 30 L760 92 L860 50 L1000 104 L1000 170 L0 170 Z" />
      <path className="cert-snow" d="M270 18 L246 40 L262 36 L272 46 L284 34 L294 40 Z M660 30 L638 50 L654 46 L664 56 L676 44 L684 48 Z" />
      <path
        className="cert-peak-mid"
        d="M0 140 C120 100 200 104 300 126 C400 148 460 92 580 86 C680 82 740 124 840 120 C920 118 960 104 1000 108 L1000 170 L0 170 Z"
      />
      <path className="cert-peak-near" d="M0 160 C140 134 260 140 380 154 C500 168 600 136 720 140 C840 144 920 156 1000 150 L1000 170 L0 170 Z" />
      {[pine(60, 150, 1), pine(92, 156, 0.8), pine(860, 150, 1.1), pine(900, 154, 0.9), pine(940, 150, 1), pine(560, 140, 0.9)]}
      <line className="cert-pole" x1="270" y1="18" x2="270" y2="-6" />
      <polygon className="cert-flag" points="270,-6 296,0 270,6" />
    </svg>
  );
}

/** The pieces drawn over the panel's edges. */
export function CertificateOverlay({ theme, kind, place }: { theme: CertificateTheme; kind: CertificateKind; place: number | null }) {
  return (
    <div className="certificate__overlay" aria-hidden="true">
      {theme.name === 'bingo' && (
        <>
          <span className="certificate__balls certificate__balls--left">
            {BALLS.slice(0, 2).map(([l, n, c]) => (
              <Ball key={l} letter={l} n={n} c={c} />
            ))}
          </span>
          <span className="certificate__balls certificate__balls--right">
            {BALLS.slice(2).map(([l, n, c]) => (
              <Ball key={l} letter={l} n={n} c={c} />
            ))}
          </span>
        </>
      )}
      {theme.name === 'outdoors' && <Hills />}
      <Rosette kind={kind} place={place} />
    </div>
  );
}
