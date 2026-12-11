/**
 * 026 (ADR-0027; research R3, R4): the closed list of unofficial fun award kinds, in the order they
 * are shown, and the one-line figure each card prints. Pure; the same text on every platform.
 */

export const FUN_KIND_IDS = [
  'grinder',
  'sniper',
  'long-hauler',
  'globetrotter',
  'never-off-air',
  'lucky-charm',
  'night-owl',
  'marathon',
  'iron-streak',
  'band-hopper',
  'mode-master',
  'zone-ranger',
  'grid-collector',
  'island-hopper',
  'miles-per-watt',
  'club-spirit',
  'wordsmith',
] as const;

export type FunKindId = (typeof FUN_KIND_IDS)[number];

export interface FunKind {
  id: FunKindId;
  label: string;
  /** The Sniper: the lowest measure wins. */
  lowerWins: boolean;
}

const LABELS: Record<FunKindId, string> = {
  grinder: 'THE GRINDER',
  sniper: 'THE SNIPER',
  'long-hauler': 'THE LONG HAULER',
  globetrotter: 'THE GLOBETROTTER',
  'never-off-air': 'NEVER OFF AIR',
  'lucky-charm': 'LUCKY CHARM',
  'night-owl': 'NIGHT OWL',
  marathon: 'THE MARATHON',
  'iron-streak': 'IRON STREAK',
  'band-hopper': 'BAND HOPPER',
  'mode-master': 'MODE MASTER',
  'zone-ranger': 'ZONE RANGER',
  'grid-collector': 'GRID COLLECTOR',
  'island-hopper': 'ISLAND HOPPER',
  'miles-per-watt': 'MILES PER WATT',
  'club-spirit': 'CLUB SPIRIT',
  wordsmith: 'WORDSMITH',
};

export const FUN_KINDS: readonly FunKind[] = FUN_KIND_IDS.map((id) => ({ id, label: LABELS[id], lowerWins: id === 'sniper' }));

export function isFunKind(id: string): id is FunKindId {
  return (FUN_KIND_IDS as readonly string[]).includes(id);
}

/** What a figure needs beyond the measure. */
export interface FunFigureDetail {
  /** The Sniper: scoring periods, and whether they are calendar months. */
  periods?: number;
  periodsAreMonths?: boolean;
  /** The Long Hauler: the worked station's country name. */
  country?: string;
  /** The Marathon: the UTC date, YYYY-MM-DD. */
  day?: string;
}

/** English thousands separators, without Intl (identical on every runtime). */
export function thousands(n: number): string {
  const s = String(Math.round(Math.abs(n)));
  const out = s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return n < 0 ? `-${out}` : out;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const count = (n: number, one: string, many: string) => `${thousands(n)} ${n === 1 ? one : many}`;

function dayText(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]}`;
}

/** The card's one-line figure for a kind's measure (research R4). */
export function funFigure(kind: FunKindId, measure: number, detail: FunFigureDetail = {}): string {
  switch (kind) {
    case 'grinder':
      return count(measure, 'QSO', 'QSOs');
    case 'sniper': {
      const p = detail.periods ?? 0;
      const word = detail.periodsAreMonths === false ? ['period', 'periods'] : ['month', 'months'];
      return `${thousands(p)} scoring ${p === 1 ? word[0] : word[1]} from just ${count(measure, 'QSO', 'QSOs')}`;
    }
    case 'long-hauler':
      return detail.country ? `${thousands(measure)} km to ${detail.country}` : `${thousands(measure)} km`;
    case 'globetrotter':
      return `${count(measure, 'country', 'countries')} worked`;
    case 'never-off-air':
      return `QSOs on ${measure === 1 ? '1 day' : `${thousands(measure)} different days`}`;
    case 'lucky-charm':
      return `${thousands(measure)}% of QSOs on a bonus`;
    case 'night-owl':
      return `${count(measure, 'QSO', 'QSOs')} between midnight and 5 am`;
    case 'marathon':
      return detail.day ? `${count(measure, 'QSO', 'QSOs')} on ${dayText(detail.day)}` : `${count(measure, 'QSO', 'QSOs')} in one day`;
    case 'iron-streak':
      return `${count(measure, 'day', 'days')} on air in a row`;
    case 'band-hopper':
      return count(measure, 'band', 'bands');
    case 'mode-master':
      return count(measure, 'mode', 'modes');
    case 'zone-ranger':
      return count(measure, 'CQ zone', 'CQ zones');
    case 'grid-collector':
      return count(measure, 'grid square', 'grid squares');
    case 'island-hopper':
      return count(measure, 'island', 'islands');
    case 'miles-per-watt':
      return `${thousands(measure)} km per watt`;
    case 'club-spirit':
      return `${count(measure, 'QSO', 'QSOs')} with club members`;
    case 'wordsmith':
      return `${count(measure, 'point', 'points')} from one QSO`;
  }
}
