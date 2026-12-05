/**
 * The rules playground's scoring core (010 research R2): a draft rules document scored against a
 * few ADIF logs with the engine's own functions, exactly as the golden harness (002) scores a
 * fixture: map every contact, keep each key's winner, reduce every board the entrant is on, rank,
 * allocate awards. Pure: runs in the playground's Web Worker, in Node and in workerd tests.
 * Nothing here sends or stores anything (FR-017).
 */
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import type { CountryTable } from '@sdarc/radio-kit/dxcc';
import { normalizeQso, qsoFingerprint, resolveStation } from '@sdarc/radio-kit/ham';
import {
  allocateAwards,
  bingoCard,
  bingoMembers,
  CARD_FREE,
  cardLines,
  compareCredits,
  PREVIEW_SEED,
  compileContest,
  creditLabel,
  enrichQso,
  bonusCredits,
  evaluateQso,
  isBonusKey,
  explainQso,
  isOnBoard,
  moveContest,
  rankBoard,
  reduceBoard,
  renderRules,
  rulesViewToMarkdown,
  validateContest,
  withSecrets,
  type SecretScope,
  winnerKey,
  type CandidateCredit,
  type CompiledContest,
  type Contest,
  type EngineQso,
  type EntrantContext,
  type Explanation,
  type ListSnapshot,
  type RefData,
  type RulesView,
  type Score,
  type Standing,
} from '@worked-all/rules-engine';
import { assembleRefData, entrantContext, SHIPPED_LISTS, shippedSnapshot } from '@worked-all/refdata';

export interface PlaygroundLog {
  id: string;
  name: string;
  /** The entrant this log belongs to. */
  callsign: string;
  adif: string | Uint8Array;
  /** Other callsigns the entrant operated as (004's alias rules). */
  aliases: string[];
  group: string | null;
  declarations: Record<string, string>;
}

export interface RefInput {
  countryTable: CountryTable;
  countryVersion: string;
  lists: ListSnapshot[];
}

export interface ScoreInput extends RefInput {
  document: unknown;
  logs: PlaygroundLog[];
  /** Values supplied in the playground, by `CALLSIGN|fingerprint`, then field id. */
  custom?: Record<string, Record<string, string>>;
  /** Move the draft's dates by whole years over the logs, for scoring only (FR-011). */
  fitDates?: boolean;
  /** 011: the seed Bingo cards are drawn with; PREVIEW-SEED unless a test supplies a fixture's seed. */
  cardSeed?: string;
  /** 023 (ADR-0024): secret bonuses pasted into the playground (already checked against the document). */
  secrets?: SecretScope[];
  now: number;
  onProgress?: (done: number, total: number) => void;
}

export interface ReasonCount {
  code: string;
  count: number;
}

export interface ContactRef {
  fingerprint: string;
  call: string;
  qsoAt: number;
  band: string;
  mode: string;
}

export interface EntrantResult {
  callsign: string;
  logs: string[];
  group: string | null;
  contacts: number;
  inPeriod: number;
  scores: Record<string, number>;
  credits: { board: string; key: string; label: string; call: string; qsoAt: number }[];
  needsValue: (ContactRef & { field: string; label: string })[];
  reasons: ReasonCount[];
  contactList: ContactRef[];
  /** 011: a Bingo contest's playground card (from PREVIEW-SEED), with the band of each marked square. */
  card?: {
    size: number;
    targets: string[];
    marked: Record<string, string>;
    lines: { kind: 'row' | 'column' | 'diagonal'; index: number }[];
    fullHouse: boolean;
  };
}

export interface BoardResult {
  id: string;
  title: string;
  hidden: boolean;
  scores: { callsign: string; total: number; credits: number; entities: number; breakdown: Record<string, number>; reachedAt: number | null }[];
  standings: { callsign: string; rank: number; total: number }[];
}

export interface PlaygroundResult {
  contestId: string;
  title: string;
  countryVersion: string;
  listVersions: Record<string, string>;
  /** Years the draft's dates were moved for this playground (0 when not). */
  datesMovedBy: number;
  boards: BoardResult[];
  awards: { awardId: string; title: string; board: string; place: number; callsign: string | null; score: number | null }[];
  entrants: EntrantResult[];
  notes: string[];
}

/** The draft isn't a valid rules document: nothing is scored. */
export class DocumentInvalid extends Error {}

const NOT_THIS_STATION = 'NOT_THIS_STATION';
const DUPLICATE = 'DUPLICATE';

function bump(m: Map<string, number>, code: string): void {
  m.set(code, (m.get(code) ?? 0) + 1);
}
const counts = (m: Map<string, number>): ReasonCount[] =>
  [...m.entries()].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count || (a.code < b.code ? -1 : 1));

/** Custom field values in a log travel as `APP_WA_<FIELD>` (as the presets' fixture logs do). */
function customOf(r: Record<string, string>): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(r)) if (k.startsWith('APP_WA_')) out[k.slice(7).toLowerCase()] = v;
  return Object.keys(out).length ? out : undefined;
}

export function validDocument(doc: unknown): Contest {
  const r = validateContest(doc);
  if (!r.ok) throw new DocumentInvalid(`The rules document is not valid (${r.errors.length} error${r.errors.length === 1 ? '' : 's'}).`);
  return r.contest;
}

/** The reference data: the given lists, plus every shipped list (003) not given. */
export function refDataOf(ref: RefInput): RefData {
  const given = new Set(ref.lists.map((l) => l.name));
  const shipped = Object.keys(SHIPPED_LISTS)
    .filter((n) => !given.has(n))
    .map((n) => shippedSnapshot(n));
  return assembleRefData({ countryTable: ref.countryTable, countryVersion: ref.countryVersion, lists: [...ref.lists, ...shipped] });
}

/** The rules page the site would show for this document. */
export function rulesViewOf(doc: unknown, ref: RefInput): RulesView {
  return renderRules(compileContest(validDocument(doc), refDataOf(ref)));
}

export function rulesMarkdown(doc: unknown, ref: RefInput): string {
  return rulesViewToMarkdown(rulesViewOf(doc, ref));
}

interface Parsed {
  callsign: string;
  logs: string[];
  aliases: string[];
  group: string | null;
  declarations: Record<string, string>;
  eqs: EngineQso[];
  contacts: number;
  refused: Map<string, number>;
}

/** Parses, normalises, resolves and fingerprints every log, grouped by entrant (FR-005). */
function parseLogs(input: ScoreInput, notes: string[]): Parsed[] {
  const byCall = new Map<string, Parsed>();
  for (const log of input.logs) {
    const callsign = log.callsign.trim().toUpperCase();
    let p = byCall.get(callsign);
    if (!p) {
      p = { callsign, logs: [], aliases: [], group: log.group, declarations: { ...log.declarations }, eqs: [], contacts: 0, refused: new Map() };
      byCall.set(callsign, p);
    } else notes.push(`${callsign} has ${p.logs.length + 1} logs: combined as one entrant, as two uploads are.`);
    p.logs.push(log.name);
    for (const a of log.aliases) if (!p.aliases.includes(a.toUpperCase())) p.aliases.push(a.toUpperCase());
    const player = { callsign, aliases: p.aliases };
    for (const rec of parseAdif(log.adif).records) {
      p.contacts++;
      const n = normalizeQso(recordToQsoInput(rec, { extended: true }));
      if (!n.ok) {
        bump(p.refused, n.reason);
        continue;
      }
      const s = resolveStation(n.qso, player);
      if (!s.ok) {
        bump(p.refused, NOT_THIS_STATION);
        continue;
      }
      const custom = customOf(rec);
      p.eqs.push({
        qso: n.qso,
        stationCall: s.stationCallsign,
        stationSource: s.source,
        fingerprint: qsoFingerprint(n.qso, s.stationBase),
        ...(custom ? { custom } : {}),
      });
    }
  }
  return [...byCall.values()];
}

const yearOf = (epoch: number) => new Date(epoch * 1000).getUTCFullYear();
const epochOf = (iso: string) => Date.parse(iso) / 1000;

/** Whole years that move the draft's period over the logs' first contact; 0 when a contact is already inside. */
function yearsToFit(contest: Contest, parsed: Parsed[]): number {
  const all = parsed.flatMap((p) => p.eqs.map((e) => e.qso.qsoAt));
  if (all.length === 0) return 0;
  const start = epochOf(contest.period.start);
  const end = epochOf(contest.period.end);
  if (all.some((t) => t >= start && t < end)) return 0;
  return yearOf(Math.min(...all)) - yearOf(start);
}

interface Prepared {
  contest: Contest;
  cc: CompiledContest;
  ref: RefData;
  datesMovedBy: number;
  parsed: Parsed[];
  notes: string[];
  /** 011: the draw set for playground cards (a Bingo contest only). */
  members: string[] | null;
  cardSeed: string;
}

/** The playground's own seed: the real contest's cards come from a secret seed and will differ. */
export const PLAYGROUND_CARDS_NOTE = "Playground cards: the real contest's cards will differ.";
/** 023: what the results say about secret bonuses. */
export const PLAYGROUND_SECRETS_NOTE = 'Using the pasted secret bonuses.';
export const PLAYGROUND_NO_SECRETS_NOTE = 'Secret bonuses may add to these scores: paste the secrets file to apply them.';

function prepare(input: ScoreInput): Prepared {
  let contest = validDocument(input.document);
  const notes: string[] = [];
  const parsed = parseLogs(input, notes);
  let datesMovedBy = 0;
  if (input.fitDates) {
    datesMovedBy = yearsToFit(contest, parsed);
    if (datesMovedBy !== 0) {
      const moved = moveContest(contest as unknown as Record<string, unknown>, {
        id: contest.id,
        year: yearOf(epochOf(contest.period.start)) + datesMovedBy,
        title: contest.title,
      });
      // The results banner says so (datesMovedBy).
      contest = validDocument(moved.doc);
    }
  }
  const ref = refDataOf(input);
  // 023: pasted secret bonuses score like the site's stored ones; without them the results say so.
  const secrets = contest.secretBonuses && input.secrets?.length ? input.secrets : [];
  const cc = compileContest(withSecrets(contest, secrets), ref);
  if (contest.secretBonuses) notes.push(secrets.length ? PLAYGROUND_SECRETS_NOTE : PLAYGROUND_NO_SECRETS_NOTE);
  const cardSeed = input.cardSeed ?? PREVIEW_SEED;
  if (cc.bingo && cardSeed === PREVIEW_SEED) notes.push(PLAYGROUND_CARDS_NOTE);
  return { contest, cc, ref, datesMovedBy, parsed, notes, members: cc.bingo ? bingoMembers(cc) : null, cardSeed };
}

function contextOf(prep: Prepared, p: Parsed): EntrantContext {
  const at = epochOf(prep.contest.period.start);
  const fromLists = entrantContext(prep.contest, prep.ref, p.callsign, at);
  return {
    entrantId: p.callsign,
    callsign: p.callsign,
    aliases: p.aliases,
    group: p.group ?? fromLists.group,
    declarations: p.declarations,
    lists: fromLists.lists,
    firstUploadAt: null,
    ...(prep.members ? { card: bingoCard(prep.members, prep.cc, prep.cardSeed, p.callsign) } : {}),
  };
}

function withCustom(input: ScoreInput, callsign: string, eq: EngineQso): EngineQso {
  const supplied = input.custom?.[`${callsign}|${eq.fingerprint}`];
  return supplied ? { ...eq, custom: { ...eq.custom, ...supplied } } : eq;
}

export function scorePlayground(input: ScoreInput): PlaygroundResult {
  const prep = prepare(input);
  const { cc, contest } = prep;
  const total = prep.parsed.reduce((n, p) => n + p.eqs.length, 0);
  let done = 0;
  const scoresByBoard = new Map<string, Score[]>(cc.boards.map((b) => [b.id, []]));
  const periodStart = epochOf(contest.period.start);
  const periodEnd = epochOf(contest.period.end);
  const entrants: EntrantResult[] = [];

  for (const p of prep.parsed) {
    const ctx = contextOf(prep, p);
    const reasons = new Map(p.refused);
    const winners = new Map<string, CandidateCredit>();
    const main = cc.boards.find((b) => isOnBoard(cc, b.id, ctx))?.id ?? cc.boards[0]!.id;
    const mainCandidates = new Map<string, string>();
    const seen = new Set<string>();
    const needsValue: EntrantResult['needsValue'] = [];
    const contactList: ContactRef[] = [];
    let inPeriod = 0;
    for (const raw of p.eqs) {
      if (++done % 1000 === 0) input.onProgress?.(done, total);
      if (seen.has(raw.fingerprint)) {
        bump(reasons, DUPLICATE);
        continue;
      }
      seen.add(raw.fingerprint);
      const eq = withCustom(input, p.callsign, raw);
      const ref: ContactRef = { fingerprint: eq.fingerprint, call: eq.qso.workedCallsign, qsoAt: eq.qso.qsoAt, band: eq.qso.band, mode: eq.qso.mode };
      contactList.push(ref);
      const enriched = enrichQso(cc, eq);
      const evals = evaluateQso(cc, enriched, ctx);
      // 016 (ADR-0022): bonus credits (places activated) merge like any other.
      for (const bc of bonusCredits(cc, enriched, ctx)) {
        const cur = winners.get(winnerKey(bc));
        if (!cur || compareCredits(bc, cur) < 0) winners.set(winnerKey(bc), bc);
      }
      // In the contest's dates, whatever else decides whether it counts.
      if (eq.qso.qsoAt >= periodStart && eq.qso.qsoAt < periodEnd) inPeriod++;
      for (const r of evals) {
        if (!r.ok) {
          if (r.board !== main) continue;
          bump(reasons, r.code);
          if (r.code === 'FIELD_MISSING' && r.field) {
            const f = contest.customFields?.find((x) => x.id === r.field || `custom.${x.id}` === r.field);
            if (f) needsValue.push({ ...ref, field: f.id, label: f.label });
          }
          continue;
        }
        const k = winnerKey(r.credit);
        const cur = winners.get(k);
        if (!cur || compareCredits(r.credit, cur) < 0) winners.set(k, r.credit);
        if (r.board === main) mainCandidates.set(eq.fingerprint, k);
      }
    }
    for (const [fp, k] of mainCandidates) if (winners.get(k)!.fingerprint !== fp) bump(reasons, 'ALREADY_CREDITED');

    const scores: Record<string, number> = {};
    for (const b of cc.boards) {
      if (!isOnBoard(cc, b.id, ctx)) continue;
      const s = reduceBoard(
        cc,
        b.id,
        [...winners.values()].filter((w) => w.board === b.id),
        ctx,
      );
      scoresByBoard.get(b.id)!.push(s);
      scores[b.id] = s.total;
    }
    entrants.push({
      callsign: p.callsign,
      logs: p.logs,
      group: ctx.group,
      contacts: p.contacts,
      inPeriod,
      scores,
      credits: [...winners.values()]
        .filter((w) => !isBonusKey(w.key))
        .sort(compareCredits)
        .map((w) => ({ board: w.board, key: w.key, label: creditLabel(cc, w.board, w.dims), call: w.call, qsoAt: w.qsoAt })),
      needsValue,
      reasons: counts(reasons),
      contactList,
      ...(ctx.card
        ? {
            card: cardOf(
              cc,
              ctx.card,
              [...winners.values()].filter((w) => w.board === main),
              contactList,
            ),
          }
        : {}),
    });
  }
  input.onProgress?.(total, total);

  const standings: Record<string, Standing[]> = {};
  const boards: BoardResult[] = cc.boards.map((b) => {
    const list = scoresByBoard.get(b.id)!;
    standings[b.id] = rankBoard(cc, b.id, list);
    return {
      id: b.id,
      title: contest.leaderboards.find((l) => l.id === b.id)?.title ?? b.id,
      hidden: Boolean(b.hidden),
      scores: list.map((s) => ({
        callsign: s.entrantId,
        total: s.total,
        credits: s.credits,
        entities: s.entities,
        breakdown: s.breakdown,
        reachedAt: s.reachedAt,
      })),
      standings: standings[b.id]!.map((s) => ({ callsign: s.entrantId, rank: s.rank, total: s.score.total })),
    };
  });
  const awards = allocateAwards(cc, standings).map((a) => ({
    awardId: a.awardId,
    title: a.title,
    board: a.board,
    place: a.place,
    callsign: a.entrantId,
    score: a.score,
  }));
  return {
    contestId: contest.id,
    title: contest.title,
    countryVersion: prep.ref.countryVersion,
    listVersions: Object.fromEntries(Object.values(prep.ref.lists).map((l) => [l.name, l.version])),
    datesMovedBy: prep.datesMovedBy,
    boards,
    awards,
    entrants,
    notes: prep.notes,
  };
}

/** A playground card: which targets are marked (with the marking contact's band), its lines and full house. */
function cardOf(cc: CompiledContest, targets: string[], won: CandidateCredit[], contacts: ContactRef[]): NonNullable<EntrantResult['card']> {
  const band = new Map(contacts.map((c) => [c.fingerprint, c.band]));
  const marked: Record<string, string> = {};
  for (const w of won) {
    const t = String(w.dims.entity);
    if (targets.includes(t)) marked[t] = band.get(w.fingerprint) ?? '';
  }
  const set = new Set(Object.keys(marked));
  const b = cc.bingo!;
  return {
    size: b.size,
    targets,
    marked,
    lines: set.size ? cardLines(targets, set, b.size, b.diagonals) : [],
    fullHouse: set.size === targets.filter((t) => t !== CARD_FREE).length,
  };
}

/** The engine's explanation of one contact, per board (FR-007). */
export function explain(input: ScoreInput, callsign: string, fingerprint: string): Explanation[] {
  const prep = prepare(input);
  const p = prep.parsed.find((x) => x.callsign === callsign.toUpperCase());
  if (!p) return [];
  const ctx = contextOf(prep, p);
  const winners = new Map<string, CandidateCredit>();
  let target: EngineQso | undefined;
  for (const raw of p.eqs) {
    const eq = withCustom(input, p.callsign, raw);
    if (eq.fingerprint === fingerprint) target ??= eq;
    const enriched = enrichQso(prep.cc, eq);
    for (const bc of bonusCredits(prep.cc, enriched, ctx)) {
      const cur = winners.get(winnerKey(bc));
      if (!cur || compareCredits(bc, cur) < 0) winners.set(winnerKey(bc), bc);
    }
    for (const r of evaluateQso(prep.cc, enriched, ctx)) {
      if (!r.ok) continue;
      const k = winnerKey(r.credit);
      const cur = winners.get(k);
      if (!cur || compareCredits(r.credit, cur) < 0) winners.set(k, r.credit);
    }
  }
  // 023: the playground is the organiser's own: pasted secret bonuses are named in explanations.
  return target ? explainQso(prep.cc, enrichQso(prep.cc, target), ctx, winners, { revealed: input.secrets ?? [] }) : [];
}
