/**
 * 023 T015 (research R10): an independent oracle for SDARC's Scrabble 2026, transcribed line by line
 * from m1dst/SdarcFunctions: ScrabbleBonusCalculator.cs at commit 5f86c284db (the code the 2026 service
 * actually ran, committed 2026-12-10), the rest at ebfab189c68d9d37cb5b77a36ead1fb53a67fda5. The earlier
 * commit's double rules for March, July, August and September were not the ones deployed: with them
 * 29 of the 147 published league rows differed; with these, all 147 match.
 *   - ScrabbleBonusCalculator.cs (ApplyMonthlyBonus, IsDoubleBonus, IsTripleBonus);
 *   - AdifLogImporter.cs lines 344-373 (the "Scrabble Score" region).
 *
 * It must never import the engine (src/): it exists to check the engine's scrabble-2026 preset.
 * C#'s DateTime here is the QSO's UTC time; DayOfWeek is Sunday = 0 … Saturday = 6.
 */

const SUNDAY = 0;
const MONDAY = 1;
const THURSDAY = 4;
const FRIDAY = 5;

interface Parts {
  month: number;
  day: number;
  dayOfWeek: number;
  hour: number;
  minute: number;
}
const parts = (t: Date): Parts => ({
  month: t.getUTCMonth() + 1,
  day: t.getUTCDate(),
  dayOfWeek: t.getUTCDay(),
  hour: t.getUTCHours(),
  minute: t.getUTCMinutes(),
});

/** ScrabbleBonusCalculator.IsDoubleBonus. */
export function isDoubleBonus(t: Date): boolean {
  const q = parts(t);
  switch (q.month) {
    case 1: // January: 09:00
      return q.hour === 9 && q.minute === 0;
    case 2: // February: 14th of the month
      return q.day === 14;
    case 3: // March: the hour or minute contains the digit 3 (C# Hour.ToString(), no leading zero)
      return String(q.hour).includes('3') || String(q.minute).includes('3');
    case 4: // April: First Sunday of the month
      return q.dayOfWeek === SUNDAY && q.day <= 7;
    case 5: // May: Prime minute (simple example: 3, 7, 11)
      return [3, 7, 11].includes(q.minute);
    case 6: // June: Longest day (21st)
      return q.day === 21;
    case 7: // July: the hour or minute contains the digit 7
      return String(q.hour).includes('7') || String(q.minute).includes('7');
    case 8: // August: any Thursday
      return q.dayOfWeek === THURSDAY;
    case 9: // September: Monday, in the hour after midnight
      return q.dayOfWeek === MONDAY && q.hour === 0;
    case 10: // October: Halloween
      return q.day === 31;
    case 11: // November: Thursday at 11:11
      return q.dayOfWeek === THURSDAY && q.hour === 11 && q.minute === 11;
    default:
      return false;
  }
}

/** ScrabbleBonusCalculator.IsTripleBonus. */
export function isTripleBonus(t: Date): boolean {
  const q = parts(t);
  switch (q.month) {
    case 1: // January: Friday at 17:00
      return q.dayOfWeek === FRIDAY && q.hour === 17;
    case 2: // February: Last day (28th)
      return q.day === 28;
    case 3: // March: First Monday of the month
      return q.dayOfWeek === MONDAY && q.day <= 7;
    case 4: // April: Upload on 15th
      return q.day === 15;
    case 5: // May: Minute divisible by 13
      return q.minute % 13 === 0;
    case 6: // June: Upload at noon
      return q.hour === 12 && q.minute === 0;
    case 7: // July: Upload on 4th (Independence Day theme)
      return q.day === 4;
    case 8: // August: Upload at 08:08
      return q.hour === 8 && q.minute === 8;
    case 9: // September: Friday the 13th
      return q.day === 13 && q.dayOfWeek === FRIDAY;
    case 10: // October: Upload at midnight
      return q.hour === 0 && q.minute === 0;
    case 11: // November: Upload on 30th
      return q.day === 30;
    default:
      return false;
  }
}

/** ScrabbleBonusCalculator.ApplyMonthlyBonus: the triple is checked first. */
export function applyMonthlyBonus(t: Date, baseScore: number): number {
  if (isTripleBonus(t)) return baseScore * 3;
  if (isDoubleBonus(t)) return baseScore * 2;
  return baseScore;
}

/** The multiplier ApplyMonthlyBonus applies at `t` (1, 2 or 3). */
export function bonusMultiplier(t: Date): 1 | 2 | 3 {
  return isTripleBonus(t) ? 3 : isDoubleBonus(t) ? 2 : 1;
}

/**
 * AdifLogImporter.cs "Scrabble Score": `char.IsLetter` then the A-Z switch (any other letter scores
 * 0), `char.IsDigit` then `c - '0'`, anything else nothing. The importer scored `qso.Callsign`,
 * the ADIF CALL upper-cased.
 */
export function scrabbleScore(callsign: string): number {
  let score = 0;
  for (const c of callsign.toUpperCase()) {
    if (/\p{L}/u.test(c)) {
      switch (c) {
        case 'A':
        case 'E':
        case 'I':
        case 'L':
        case 'N':
        case 'O':
        case 'R':
        case 'S':
        case 'T':
        case 'U':
          score += 1;
          break;
        case 'D':
        case 'G':
          score += 2;
          break;
        case 'B':
        case 'C':
        case 'M':
        case 'P':
          score += 3;
          break;
        case 'F':
        case 'H':
        case 'V':
        case 'W':
        case 'Y':
          score += 4;
          break;
        case 'K':
          score += 5;
          break;
        case 'J':
        case 'X':
          score += 8;
          break;
        case 'Q':
        case 'Z':
          score += 10;
          break;
        default:
          break;
      }
    } else if (/[0-9]/.test(c)) {
      score += c.charCodeAt(0) - 48;
    }
  }
  return score;
}
