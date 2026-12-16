/**
 * 023 (ADR-0023): a callsign as Scrabble tiles, each letter with its value from the contest's table.
 * The tiles are hidden from assistive technology; put the plain callsign beside them (as the
 * leaderboard's link does) so a screen reader reads it once.
 */
// The narrow entry keeps the engine out of the main chunk (spec 036, ADR-0039).
import { charValue, type LetterValues } from '@worked-all/rules-engine/letters';

export interface TileValues {
  values: Record<string, number>;
  digits: 'face' | 'table';
}

export function CallsignTiles({ callsign, tiles }: { callsign: string; tiles: TileValues }) {
  const lv: LetterValues = { fn: 'letterValues', of: 'call', values: tiles.values, digits: tiles.digits, partial: true };
  return (
    <span className="tiles" aria-hidden="true">
      {[...callsign.toUpperCase()].map((ch, i) => {
        const v = charValue(ch, lv);
        return (
          <span key={i} className="tile">
            {ch}
            {v > 0 && <span className="tile__value">{v}</span>}
          </span>
        );
      })}
    </span>
  );
}
