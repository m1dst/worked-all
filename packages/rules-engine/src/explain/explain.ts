/**
 * explainQso (FR-060, contracts/explanations.md): for one QSO, one plain-English sentence per
 * visible leaderboard saying what it did, or why it didn't count. Codes are stable; messages are
 * en-GB and reuse the rules-page phrases.
 */
import type { SecretScope } from '../secrets/types.js';
import { letterValue } from '../points/letter-values.js';
import { CARD_FREE, linePositions, lineName } from '../bingo/card.js';
import type { BoardRules, CompiledContest, CompiledRules } from '../compile/compile.js';
import { groupLabel } from '../registry/dimensions.js';
import { COUNTRY_FIELDS, REFERENCE_KINDS } from '../registry/fields.js';
import { bonusCredits, evaluateQso, type BoardEvaluation } from '../score/map.js';
import { winnerKey } from '../score/merge.js';
import { describeEntrantPredicate, describePredicate, firstOfMembers, memberPhrase, subjectOf } from '../rules-text/describe.js';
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
function entityName(cc: CompiledContest, value: Scalar | undefined, rules: CompiledRules = cc.rules): string {
  if (value === undefined) return '?';
  if (rules.entityIsCountry && rules.entityOf === 'country') return cc.ref.countryTable.entities.find((e) => e.primaryPrefix === value)?.name ?? String(value);
  return String(value);
}

/** The rules a board counts a credit with (011: a `segments` board uses the credit's segment's). */
function rulesFor(cc: CompiledContest, boardId: string, segment: Scalar | undefined): BoardRules {
  const board = cc.boards.find((b) => b.id === boardId)!;
  return (board.bySegment && segment !== undefined ? board.bySegment[String(segment)] : undefined) ?? board.base;
}

/** "Germany · 20m · Voice": the credit key with readable labels. `entityNote` follows the entity ("GB-0001 (park)", 016). */
export function creditLabel(cc: CompiledContest, boardId: string, dims: Record<string, Scalar>, entityNote?: string): string {
  const r = rulesFor(cc, boardId, dims.segment);
  return r.keyDims
    .map((d) => {
      const v = dims[d];
      if (d === 'entity') return entityName(cc, v, r.rules) + (entityNote ? ` (${entityNote})` : '');
      if (d === 'segment') return cc.segments.find((s) => s.id === String(v))?.title ?? String(v);
      if (d === 'modeGroup' || d === 'bandGroup') return groupLabel(String(v));
      return String(v);
    })
    .join(' · ');
}

/** "marks Row 2, Column 4" and "completes Row 2" (011): where a Bingo credit lands on the entrant's card. */
function bingoPlacement(cc: CompiledContest, target: string, entrant: EntrantContext, winners: WinnerLookup | undefined, boardId: string): string {
  const b = cc.bingo;
  const card = entrant.card;
  if (!b || !card) return '';
  const i = card.indexOf(target);
  if (i < 0) return '';
  const row = Math.floor(i / b.size) + 1;
  const col = (i % b.size) + 1;
  let text = `, marks Row ${row}, Column ${col}`;
  if (winners) {
    const marked = new Set([...winners.values()].filter((w) => w.board === boardId).map((w) => String(w.dims.entity)));
    marked.add(target);
    const done = linePositions(b.size, b.diagonals).filter((l) => l.cells.includes(i) && l.cells.every((c) => card[c] === CARD_FREE || marked.has(card[c]!)));
    if (done.length) text += ` and completes ${done.map((l) => lineName(l.line)).join(' and ')}`;
  }
  return text;
}

function failureMessage(cc: CompiledContest, r: Extract<BoardEvaluation, { ok: false }>, eq: EnrichedQso): string {
  const board = cc.boards.find((b) => b.id === r.board)!;
  const src = cc.contest.leaderboards.find((l) => l.id === r.board);
  // The rules of the contact's segment (011), so "continent" in January, "square" in February.
  const rules = rulesFor(cc, r.board, cc.segments.length ? cc.segmentAt(eq.qsoAt) : undefined).rules;
  const label = rules.entity.label;
  const labelPlural = rules.entity.labelPlural ?? `${label}s`;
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
      return r.reason === 'operator'
        ? `Contacts made as ${call} don't count (only contacts made with your own callsign count here).`
        : `Contacts made as ${call} don't count.`;
    }
    case 'FIELD_MISSING': {
      // 016: a firstOf dimension names every field that could have supplied it.
      const members = r.field ? firstOfMembers(r.field, cc) : null;
      if (members) return `This contact has no ${joinOr(members.map((m) => memberPhrase(m, cc)))}, so it can't count.`;
      return `This needs ${subjectOf(r.field ?? '', cc)}, which isn't in your log for this contact.`;
    }
    case 'ENTITY_UNKNOWN':
      // 012: only a country-file field is "matched"; any other missing value is named (no locator, no satellite …).
      return r.field && !COUNTRY_FIELDS.has(r.field)
        ? `This contact has no value for ${subjectOf(r.field, cc)}, so it can't count.`
        : `${eq.source.qso.workedCallsign} couldn't be matched to a ${label} (country file ${cc.ref.countryVersion}).`;
    case 'FILTER_NOT_MET':
      return r.predicate ? `Doesn't meet: ${describePredicate(r.predicate, cc)}.` : "Doesn't meet this table's conditions.";
    case 'ENTITY_NOT_IN_SET': {
      const name = entityName(cc, eq.values[rules.entityOf], rules);
      const count = rules.validSet?.size;
      const where = rules.segmentId ? (cc.segments.find((s) => s.id === rules.segmentId)?.title ?? 'this period') : 'this contest';
      return `${name} isn't one of the ${count === undefined || count === null ? '' : `${count} `}${labelPlural} in ${where}.`;
    }
    case 'NOT_ON_CARD':
      if (r.reason === 'no-card') return "Your Bingo card isn't available yet, so nothing can be marked.";
      return `${entityName(cc, eq.values[rules.entityOf], rules)} isn't on your card.`;
  }
}

/** 016: what kind of place a `firstOf` entity is, from the reference field that supplied it ("park"). */
function supplyingKind(cc: CompiledContest, boardId: string, eq: EnrichedQso): string | undefined {
  const members = firstOfMembers(rulesFor(cc, boardId, cc.segments.length ? cc.segmentAt(eq.qsoAt) : undefined).rules.entityOf, cc);
  const from = members?.find((m) => eq.values[m] !== undefined);
  return from === undefined ? undefined : REFERENCE_KINDS[from];
}

export type WinnerLookup = ReadonlyMap<string, CandidateCredit>;

/**
 * 016 (ADR-0022): what a contact does for `eachValue` bonuses on one board: "Also counts towards
 * Places activated (GB-0002)." or "Places activated: GB-0002 already counted from …".
 */
function bonusLines(cc: CompiledContest, boardId: string, extras: CandidateCredit[], eq: EnrichedQso, winners: WinnerLookup | undefined): string {
  let text = '';
  for (const bc of extras) {
    if (bc.board !== boardId) continue;
    const index = Number(bc.key.slice(1, bc.key.indexOf('|')));
    const bonus = rulesFor(cc, boardId, cc.segments.length ? cc.segmentAt(eq.qsoAt) : undefined).rules.bonuses[index];
    if (!bonus) continue;
    const value = String(Object.values(bc.dims)[0]);
    const w = winners?.get(winnerKey(bc));
    text +=
      w && w.fingerprint !== bc.fingerprint
        ? ` ${bonus.label}: ${value} already counted from ${at(w.qsoAt)}.`
        : ` Also counts towards ${bonus.label} (${value}).`;
  }
  return text;
}

/**
 * 023 (ADR-0023): "K 5 + 1 1 + A 1 + B 3 + C 3 = 13 × 3 (Friday tea time) = 39 (/ not scored)" for a
 * contest scored by letter values; null otherwise.
 */
/** 023 (ADR-0024): what an explanation says about a secret bonus: neutral until its period is revealed. */
export interface ExplainOptions {
  revealed?: readonly SecretScope[];
}

type SecretInfo = NonNullable<Explanation['secret']>;

function secretInfo(credit: { multiplierLabel?: string; secretRef?: string }, opts: ExplainOptions): SecretInfo | undefined {
  if (!credit.secretRef) return undefined;
  const [scope, index] = credit.secretRef.split(',')[0]!.split('#');
  const rule = opts.revealed?.find((s) => s.scope === scope)?.rules[Number(index)];
  if (rule) return { times: rule.times, revealed: true, label: rule.label, description: rule.description };
  const times = Number(/secret bonus ×(\d+)/i.exec(credit.multiplierLabel ?? '')?.[1] ?? 0);
  return { times, revealed: false };
}

/** The multiplier's name in an explanation: a public label, or the secret one (named once revealed). */
function multiplierName(credit: { multiplierLabel?: string }, secret: SecretInfo | undefined): string | undefined {
  if (!secret) return credit.multiplierLabel;
  if (!secret.revealed) return credit.multiplierLabel?.replace(/^Secret bonus ×\d+$/, 'secret bonus');
  const named = `${secret.label}: ${secret.description}`;
  return credit.multiplierLabel?.match(/^Secret bonus ×\d+$/) ? named : `${credit.multiplierLabel} (${named})`;
}

function letterBreakdown(cc: CompiledContest, eq: EnrichedQso, credit: { points: number; multiplierLabel?: string }): string | null {
  const seg = cc.segments.length ? cc.segmentAt(eq.qsoAt) : undefined;
  const v = ((seg && cc.segmentRules[seg]) || cc.rules).points.value;
  if (typeof v === 'number' || v.fn !== 'letterValues') return null;
  const call = eq.values[v.of];
  if (typeof call !== 'string') return 'no callsign to score';
  const r = letterValue(call, v);
  const scored = r.parts.filter((x) => x.value > 0);
  const unscored = [...new Set(r.parts.filter((x) => x.value === 0).map((x) => x.ch))];
  let text = `${scored.length ? scored.map((x) => `${x.ch} ${x.value}`).join(' + ') : '0'} = ${r.total}`;
  if (credit.points !== r.total && r.total > 0)
    text += ` × ${credit.points / r.total}${credit.multiplierLabel ? ` (${credit.multiplierLabel})` : ''} = ${credit.points}`;
  if (unscored.length) text += ` (${unscored.join(' ')} not scored)`;
  return text;
}

/** A letter-scored contact's bonus size (points over its letters' total), or null when not letter-scored. */
function letterTimes(cc: CompiledContest, eq: EnrichedQso, points: number): number | null {
  const seg = cc.segments.length ? cc.segmentAt(eq.qsoAt) : undefined;
  const v = ((seg && cc.segmentRules[seg]) || cc.rules).points.value;
  if (typeof v === 'number' || v.fn !== 'letterValues') return null;
  const call = eq.values[v.of];
  if (typeof call !== 'string') return null;
  const total = letterValue(call, v).total;
  return total > 0 ? points / total : 1;
}

export function explainQso(cc: CompiledContest, eq: EnrichedQso, entrant: EntrantContext, winners?: WinnerLookup, opts: ExplainOptions = {}): Explanation[] {
  const explained = explainBoards(cc, eq, entrant, winners, opts);
  const extras = bonusCredits(cc, eq, entrant);
  if (extras.length) for (const e of explained) e.message += bonusLines(cc, e.board, extras, eq, winners);
  return explained;
}

function explainBoards(cc: CompiledContest, eq: EnrichedQso, entrant: EntrantContext, winners: WinnerLookup | undefined, opts: ExplainOptions): Explanation[] {
  const out: Explanation[] = [];
  for (const r of evaluateQso(cc, eq, entrant)) {
    const board = cc.boards.find((b) => b.id === r.board)!;
    if (board.hidden) continue;
    if (!r.ok) {
      out.push({ board: r.board, outcome: 'not-counted', code: r.code, message: failureMessage(cc, r, eq) });
      continue;
    }
    const label = creditLabel(cc, r.board, r.credit.dims, supplyingKind(cc, r.board, eq));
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
    const secret = secretInfo(r.credit, opts);
    const name = multiplierName(r.credit, secret);
    const mult = name ? ` (${name})` : '';
    const approx = eq.approximations.includes('distance') ? ' (distance estimated from country centres)' : '';
    if (cc.bingo) {
      out.push({
        board: r.board,
        outcome: 'counted',
        code: 'COUNTED',
        message: `Counts: ${label}${bingoPlacement(cc, String(r.credit.dims.entity), entrant, winners, r.board)}.`,
        credit: { key: r.credit.key, label, points: r.credit.points },
      });
      continue;
    }
    const letters = letterBreakdown(cc, eq, { points: r.credit.points, ...(name ? { multiplierLabel: name } : {}) });
    const tiles = letterTimes(cc, eq, r.credit.points);
    out.push({
      board: r.board,
      outcome: 'counted',
      code: 'COUNTED',
      message: letters
        ? `Counts: ${label}, ${plural(r.credit.points, 'point')}: ${letters}.`
        : `Counts: ${label}, ${plural(r.credit.points, 'point')}${mult}${approx}.`,
      credit: {
        key: r.credit.key,
        label,
        points: r.credit.points,
        ...(tiles !== null ? { letters: { times: tiles, ...(tiles > 1 && name ? { bonus: name } : {}) } } : {}),
      },
      ...(secret ? { secret } : {}),
    });
  }
  return out;
}
