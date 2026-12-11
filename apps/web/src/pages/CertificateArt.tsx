/**
 * 026 (US6, research R13): the artwork that matches a certificate to its contest. Inline SVG and
 * CSS only, no images; every piece is decoration, hidden from assistive technology, and kept to the
 * edges so it never sits under the text. Colours come from theme.css through the classes.
 */
import { CallsignTiles, type TileValues } from '../frame/CallsignTiles.js';

export type ThemeName = 'tiles' | 'bingo' | 'outdoors' | 'distance' | 'classic';
export interface CertificateTheme {
  name: ThemeName;
  tiles?: TileValues;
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

/** Three blank tiles in an L, for each corner of a tiles certificate. */
function CornerTiles({ at }: { at: 'tl' | 'tr' | 'bl' | 'br' }) {
  return (
    <span className={`certificate__corner certificate__corner--${at}`}>
      <span className="tile tile--blank" />
      <span className="tile tile--blank" />
      <span className="tile tile--blank" />
    </span>
  );
}

function BingoCard() {
  const daubed = new Set([0, 6, 12, 18, 24, 4, 8]);
  return (
    <svg className="certificate__bingo-card" viewBox="0 0 100 116" focusable="false">
      <rect className="art-card" x="1" y="1" width="98" height="114" rx="6" />
      <rect className="art-card-head" x="1" y="1" width="98" height="18" rx="6" />
      {Array.from({ length: 25 }, (_, i) => {
        const x = 6 + (i % 5) * 18;
        const y = 24 + Math.floor(i / 5) * 18;
        return (
          <g key={i}>
            <rect className="art-cell" x={x} y={y} width="16" height="16" rx="2" />
            {daubed.has(i) && <circle className="art-daub" cx={x + 8} cy={y + 8} r="6" />}
          </g>
        );
      })}
    </svg>
  );
}

function BingoBall() {
  return (
    <svg className="certificate__bingo-ball" viewBox="0 0 80 80" focusable="false">
      <circle className="art-ball" cx="40" cy="40" r="38" />
      <circle className="art-ball-face" cx="40" cy="40" r="22" />
      <text className="art-ball-number" x="40" y="48" textAnchor="middle">
        73
      </text>
      <ellipse className="art-shine" cx="26" cy="20" rx="9" ry="5" transform="rotate(-30 26 20)" />
    </svg>
  );
}

function Hills() {
  const tree = (x: number, y: number, s: number) => (
    <g key={`${x}-${y}`} transform={`translate(${x} ${y}) scale(${s})`}>
      <rect className="art-trunk" x="-1.5" y="0" width="3" height="6" />
      <polygon className="art-tree" points="0,-22 -9,0 9,0" />
      <polygon className="art-tree" points="0,-30 -7,-12 7,-12" />
    </g>
  );
  return (
    <svg className="certificate__hills" viewBox="0 0 600 90" preserveAspectRatio="none" focusable="false">
      <path className="art-hill-far" d="M0 70 L70 38 L130 58 L210 22 L300 60 L380 30 L460 56 L540 26 L600 48 L600 90 L0 90 Z" />
      <path className="art-hill" d="M0 80 C60 60 110 62 170 74 C230 86 260 50 330 44 C390 40 420 70 480 72 C530 74 570 60 600 62 L600 90 L0 90 Z" />
      {[tree(40, 76, 1), tree(62, 79, 0.8), tree(520, 76, 1), tree(546, 72, 1.1), tree(574, 70, 0.8), tree(250, 66, 0.9)]}
      <line className="art-pole" x1="210" y1="22" x2="210" y2="2" />
      <polygon className="art-flag" points="210,2 230,7 210,12" />
    </svg>
  );
}

function Globe() {
  return (
    <svg className="certificate__globe" viewBox="0 0 120 120" focusable="false">
      <circle className="art-graticule" cx="60" cy="60" r="56" />
      {[20, 38, 56].map((rx) => (
        <ellipse key={rx} className="art-graticule" cx="60" cy="60" rx={rx} ry="56" />
      ))}
      <line className="art-graticule" x1="60" y1="4" x2="60" y2="116" />
      {[-36, -18, 0, 18, 36].map((dy) => {
        const half = Math.sqrt(56 * 56 - dy * dy);
        return <line key={dy} className="art-graticule" x1={60 - half} y1={60 + dy} x2={60 + half} y2={60 + dy} />;
      })}
    </svg>
  );
}

function Arc() {
  return (
    <svg className="certificate__arc" viewBox="0 0 600 70" preserveAspectRatio="none" focusable="false">
      <path className="art-arc" d="M8 62 Q300 -40 592 62" />
      <path className="art-end" d="M8 62 L8 62" />
      <path className="art-end" d="M592 62 L592 62" />
    </svg>
  );
}

/** The artwork for a theme; nothing for the classic certificate. */
export function CertificateArt({ theme }: { theme: CertificateTheme }) {
  if (theme.name === 'classic') return null;
  return (
    <div className="certificate__art" aria-hidden="true">
      {theme.name === 'tiles' && (
        <>
          <CornerTiles at="tl" />
          <CornerTiles at="tr" />
          <CornerTiles at="bl" />
          <CornerTiles at="br" />
        </>
      )}
      {theme.name === 'bingo' && (
        <>
          <BingoCard />
          <BingoBall />
        </>
      )}
      {theme.name === 'outdoors' && <Hills />}
      {theme.name === 'distance' && (
        <>
          <Arc />
          <Globe />
        </>
      )}
    </div>
  );
}
