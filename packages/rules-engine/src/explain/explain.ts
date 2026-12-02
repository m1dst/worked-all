/**
 * explainQso (FR-060, contracts/explanations.md): for one QSO, one plain-English sentence per
 * visible leaderboard saying what it did, or why it didn't count. Codes are stable; messages are
 * en-GB and reuse the rules-page phrases.
 */
import type { CompiledContest } from '../compile/compile.js';
import { groupLabel } from '../registry/dimensions.js';
import { evaluateQso, type BoardEvaluation } from '../score/map.js';
import { winnerKey } from '../score/merge.js';
import { describeEntrantPredicate, describePredicate, subjectOf } from '../rules-text/describe.js';
import { formatDate, formatEndInclusive, formatStart, joinAnd, plural, PROPAGATION } from '../rules-text/phrases.js';
import type { Scalar } from '../schema/types.js';
import type { CandidateCredit, EnrichedQso, EntrantContext, Explanation } from '../types.js';

const pad = (n: number) => String(n).padStart(2, '0');
const at = (t: number) => {
  const d = new Date(t * 1000);
  return `${formatDate(t)} at ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
};
const joinOr = (items: string[]) => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`);

/** A display name for an entity value: the country name for countries, otherwise the value. */
function entityName(cc: CompiledContest, value: Scalar | undefined): string {
  if (value === undefined) return '?';
  if (cc.entityIsCountry && cc.entityOf === 'country') return cc.ref.countryTable.entities.find((e) => e.primaryPrefix === value)?.name ?? String(value);
  return String(value);
}

/** "Germany · 20m · Voice": the credit key with readable labels. */
export function creditLabel(cc: CompiledContest, boardId: string, dims: Record<string, Scalar>): string {
  const board = cc.boards.find((b) => b.id === boardId)!;
  return board.keyDims
    .map((d) => {
      const v = dims[d];
      if (d === 'entity') return entityName(cc, v);
      if (d === 'modeGroup' || d === 'bandGroup') return groupLabel(String(v));
      return String(v);
    })
    .join(' · ');
}

function failureMessage(cc: CompiledContest, r: Extract<BoardEvaluation, { ok: false }>, eq: EnrichedQso): string {
  const board = cc.boards.find((b) => b.id === r.board)!;
  const src = cc.contest.leaderboards.find((l) => l.id === r.board);
  const label = cc.contest.entity.label;
  const labelPlural = cc.contest.entity.labelPlural ?? `${label}s`;
  switch (r.code) {
    case 'ENTRANT_NOT_ELIGIBLE': {
      if (r.reason === 'entry') return "You're not eligible to enter this contest.";
      const why = src?.entrants ? `it's open only if ${describeEntrantPredicate(src.entrants, cc)}` : 'it is limited to certain entrants';
      return `You're not in this table (${board.title}): ${why}.`;
    }
    case 'OUTSIDE_PERIOD': {
      if (r.reason === 'segment-uploads-closed') {
        const closed = cc.segments.find((s) => s.id === cc.segmentAt(eq.qsoAt));
        return `Uploads for ${closed?.title ?? 'this period'} closed on ${at(closed?.uploadsCloseAt ?? 0)}; this contact arrived later.`;
      }
      const seg = r.reason === 'segment' && board.segment ? board.segment : null;
      const [name, start, end] = seg ? [seg.title, seg.start, seg.end] : ['the contest', cc.period.start, cc.period.end];
      return `Made on ${at(eq.qsoAt)}, outside ${name} (${formatStart(start)} to ${formatEndInclusive(end)}).`;
    }
    case 'BAND_EXCLUDED':
      return `${eq.source.qso.band} doesn't count here. Counting bands: ${joinAnd(r.values ?? [])}.`;
    case 'MODE_EXCLUDED':
      return `${eq.source.qso.mode} doesn't count here. Counting modes: ${joinAnd(r.values ?? [])}.`;
    case 'PROPAGATION_EXCLUDED': {
      const words = (r.values ?? []).map((x) => PROPAGATION[x] ?? x);
      return r.reason === 'only' ? `Only contacts via ${joinOr(words)} count here.` : `Contacts via ${joinOr(words)} don't count here.`;
    }
    case 'STATION_EXCLUDED': {
      const call = r.values?.[0] ?? eq.source.stationCall;
      return r.reason === 'operator' ? `Contacts made as ${call} don't count (only contacts made with your own callsign count here).` : `Contacts made as ${call} don't count.`;
    }
    case 'FIELD_MISSING':
      return `This needs ${subjectOf(r.field ?? '', cc)}, which isn't in your log for this contact.`;
    case 'ENTITY_UNKNOWN':
      return `${eq.source.qso.workedCallsign} couldn't be matched to a ${label} (country file ${cc.ref.countryVersion}).`;
    case 'FILTER_NOT_MET':
      return r.predicate ? `Doesn't meet: ${describePredicate(r.predicate, cc)}.` : "Doesn't meet this table's conditions.";
    case 'ENTITY_NOT_IN_SET': {
      const name = entityName(cc, eq.values[cc.entityOf]);
      const count = cc.validSet?.size;
      return `${name} isn't one of the ${count === undefined || count === null ? '' : `${count} `}${labelPlural} in this contest.`;
    }
  }
}

export type WinnerLookup = ReadonlyMap<string, CandidateCredit>;

export function explainQso(cc: CompiledContest, eq: EnrichedQso, entrant: EntrantContext, winners?: WinnerLookup): Explanation[] {
  const out: Explanation[] = [];
  for (const r of evaluateQso(cc, eq, entrant)) {
    const board = cc.boards.find((b) => b.id === r.board)!;
    if (board.hidden) continue;
    if (!r.ok) {
      out.push({ board: r.board, outcome: 'not-counted', code: r.code, message: failureMessage(cc, r, eq) });
      continue;
    }
    const label = creditLabel(cc, r.board, r.credit.dims);
    const winner = winners?.get(winnerKey(r.credit));
    if (winner && winner.fingerprint !== r.credit.fingerprint) {
      out.push({
        board: r.board,
        outcome: 'not-counted',
        code: 'ALREADY_CREDITED',
        message: `Already credited: ${label} was first worked with ${winner.call} on ${at(winner.qsoAt)}.`,
        supersededBy: { call: winner.call, qsoAt: winner.qsoAt },
      });
      continue;
    }
    const mult = r.credit.multiplierLabel ? ` (${r.credit.multiplierLabel})` : '';
    const approx = eq.approximations.includes('distance') ? ' (distance estimated from country centres)' : '';
    out.push({
      board: r.board,
      outcome: 'counted',
      code: 'COUNTED',
      message: `Counts: ${label}, ${plural(r.credit.points, 'point')}${mult}${approx}.`,
      credit: { key: r.credit.key, label, points: r.credit.points },
    });
  }
  return out;
}
