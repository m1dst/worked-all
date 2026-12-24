/**
 * `contest preview` (008 research R5; FR-009–FR-011): a rules document scored locally against
 * ADIF files and/or the entrants' stored contacts, with 005's pipeline (map, merge, reduce), 006's
 * ranking, 007's adjustments and award decisions. It only reads the database and writes nothing,
 * anywhere; a preview of a contest's current rules equals its live boards (SC-003).
 */
import { loadSecretRows, unmatchedCommitments } from '../../apps/worker/src/contests/secrets.js';
import { readSecretsFile, type SecretScopes } from './secrets-file.js';
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import { normalizeQso, qsoFingerprint, resolveStation } from '@sdarc/radio-kit/ham';
import {
  bingoDrawSet,
  checkEntry,
  enrichQso,
  PREVIEW_SEED,
  evaluateQso,
  explainAwards,
  mapQso,
  rulesHash,
  type CompiledContest,
  type Contest,
  type EngineQso,
  type EntrantContext,
} from '@worked-all/rules-engine';
import { getContest, type ContestRow } from '../../apps/worker/src/contests/store.js';
import { getSeed, type SeedFacts } from '../../apps/worker/src/contests/seed.js';
import { buildContext, heldInOrder, listContext, listsFor } from '../../apps/worker/src/entries/context.js';
import { aliasesOf } from '../../apps/worker/src/entries/store.js';
import { rankScores, type RankedRow } from '../../apps/worker/src/public/boards.js';
import { currentListVersion, currentVersionsFor, versionsInForce, type VersionsInForce } from '../../apps/worker/src/refdata/contest-policy.js';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { adjust, adjustmentsStmt, type AdjustmentRow } from '../../apps/worker/src/results/apply.js';
import { compiledFrom, type ScoringContest } from '../../apps/worker/src/scoring/contest-cache.js';
import { CONTACT_COLUMNS, engineQsoOf, type ContactRow } from '../../apps/worker/src/scoring/contacts.js';
import { reduceAll, type ReducedScores } from '../../apps/worker/src/scoring/finish.js';
import { mergeWinners, type Winners } from '../../apps/worker/src/scoring/winners.js';
import { parseArgs, refused, UsageError, type CommandResult } from './args.js';
import { readRules, RulesUnavailable } from './contest.js';
import type { AdminContext } from './context.js';

/** Stored contacts are read this many at a time (Free-plan friendly; constitution I). */
export const PAGE = 1000;

export interface LogFile {
  name: string;
  bytes: Uint8Array;
}

export interface PreviewOptions {
  stored?: boolean;
  logs?: readonly LogFile[];
  /** For the amendment projection: the stored rules' adjustments are applied (default true for stored previews of a registered contest). */
  adjustments?: boolean;
  progress?: (line: string) => void;
  /** 023 (ADR-0024): secret bonuses to score with (a secrets file); otherwise a registered contest's stored ones. */
  secrets?: SecretScopes;
}

export interface PreviewRow {
  rank: number;
  callsign: string;
  group: string | null;
  total: number;
  adjustment: number;
  source: 'stored' | 'log';
}

export interface PreviewAward {
  awardId: string;
  title: string;
  board: string;
  places: { place: number; shared: boolean; winners: { callsign: string; score: number }[] }[];
  notAwarded: number[];
}

export interface Preview {
  contest: { id: string; title: string; registered: boolean; rulesHash: string };
  versions: { country: string; lists: Record<string, string> };
  entrants: number;
  contacts: number;
  boards: { id: string; title: string; hidden: boolean; rows: PreviewRow[] }[];
  awards: PreviewAward[];
  /** Contacts that count nowhere, by the engine's reason code; `ALREADY_CREDITED` for contacts beaten by another. */
  notCounted: Record<string, number>;
  /** 011: where a Bingo contest's cards came from: its stored seed, or PREVIEW-SEED (the real cards will differ). */
  cards?: 'stored-seed' | 'preview-seed';
  /** 023: where a contest's secret bonuses came from: a secrets file, the stored ones, or none (not applied). */
  secretBonuses?: 'file' | 'stored' | 'none';
}

interface Entrant {
  key: number;
  callsign: string;
  group: string | null;
  firstUploadAt: number | null;
  ctx: EntrantContext;
  source: 'stored' | 'log';
  reduced: ReducedScores;
}

const bump = (m: Record<string, number>, code: string, n = 1) => void (m[code] = (m[code] ?? 0) + n);

/** The versions a preview compiles with: those in force for a registered contest (new lists at their current revision), else the current ones. */
async function versionsFor(db: D1Database, contest: Contest, registered: boolean, now: number): Promise<VersionsInForce> {
  const store = createD1RefStore(db);
  if (!registered) return currentVersionsFor(store, contest, now);
  const v = await versionsInForce(store, contest.id, now);
  const current = await currentVersionsFor(store, contest, now);
  const lists: Record<string, string> = {};
  for (const name of Object.keys(current.lists)) lists[name] = v.lists[name] ?? (await currentListVersion(store, name))!;
  // A draft or published contest has no versions applied yet: it would open with the current ones.
  return { ...v, country: v.country ?? current.country, lists };
}

/** Scores one entrant's contacts: map and merge, then evaluate the ones that count nowhere for their reasons. */
function scoreContacts(
  cc: CompiledContest,
  ctx: EntrantContext,
  contacts: Iterable<EngineQso>,
  winners: Winners,
  reasons: Record<string, number>,
  mapped: Set<string>,
): number {
  let n = 0;
  for (const eq of contacts) {
    n++;
    const enriched = enrichQso(cc, eq);
    const credits = mapQso(cc, enriched, ctx);
    if (credits.length) {
      mergeWinners(winners, credits);
      mapped.add(eq.fingerprint);
      continue;
    }
    const first = evaluateQso(cc, enriched, ctx).find((r) => !r.ok);
    bump(reasons, first && !first.ok ? first.code : 'NOT_COUNTED');
  }
  return n;
}

/** Contacts that produced candidates but none of whose credits won count as already credited. */
function alreadyCredited(winners: Winners, mapped: Set<string>, reasons: Record<string, number>) {
  const won = new Set([...winners.values()].map((w) => w.fingerprint));
  let n = 0;
  for (const f of mapped) if (!won.has(f)) n++;
  if (n) bump(reasons, 'ALREADY_CREDITED', n);
}

/** One stored entrant's contacts in the period, in pages, minus the contest's exclusions. */
async function* storedContacts(db: D1Database, contestId: string, playerId: number, start: number, end: number): AsyncGenerator<EngineQso[]> {
  let after = '';
  for (;;) {
    const rows = (
      await db
        .prepare(
          `SELECT ${CONTACT_COLUMNS} FROM contacts c WHERE c.player_id = ?1 AND c.fingerprint > ?2 AND c.qso_at >= ?3 AND c.qso_at < ?4
             AND NOT EXISTS (SELECT 1 FROM contact_exclusions x WHERE x.player_id = c.player_id AND x.contest_id = ?5 AND x.fingerprint = c.fingerprint)
           ORDER BY c.fingerprint LIMIT ${PAGE}`,
        )
        .bind(playerId, after, start, end, contestId)
        .all<ContactRow>()
    ).results;
    if (rows.length) yield rows.map((r) => engineQsoOf(r, contestId));
    if (rows.length < PAGE) return;
    after = rows.at(-1)!.fingerprint;
  }
}

interface StoredPerson {
  player_id: number;
  callsign: string;
  grp: string | null;
  declarations_json: string;
  first_upload_at: number | null;
}

/** Who a stored preview scores: a registered contest's active entries, or everyone with contacts in the period who passes the entry rules. */
async function storedEntrants(
  db: D1Database,
  contest: Contest,
  row: ContestRow | null,
  cc: CompiledContest,
  now: number,
  cardOpts: { cardSeed?: SeedFacts } = {},
): Promise<{ person: StoredPerson; ctx: EntrantContext }[]> {
  const out: { person: StoredPerson; ctx: EntrantContext }[] = [];
  const entered =
    row && row.status !== 'draft'
      ? (
          await db
            .prepare(
              `SELECT e.player_id, p.callsign, e.grp, e.declarations_json, e.first_upload_at FROM entries e JOIN players p ON p.id = e.player_id
                WHERE e.contest_id = ?1 AND e.status = 'active' AND p.status <> 'deleted' ORDER BY e.player_id`,
            )
            .bind(contest.id)
            .all<StoredPerson>()
        ).results
      : null;
  if (entered) {
    for (const p of entered)
      out.push({
        person: p,
        ctx: await buildContext(
          db,
          contest,
          {
            playerId: p.player_id,
            callsign: p.callsign,
            aliases: await aliasesOf(db, p.player_id),
            grp: p.grp,
            declarations: JSON.parse(p.declarations_json) as Record<string, string>,
            firstUploadAt: p.first_upload_at,
          },
          now,
          cardOpts,
        ),
      });
    return out;
  }
  const people = (
    await db
      .prepare(
        `SELECT p.id AS player_id, p.callsign FROM players p WHERE p.status <> 'deleted'
            AND EXISTS (SELECT 1 FROM contacts c WHERE c.player_id = p.id AND c.qso_at >= ?1 AND c.qso_at < ?2) ORDER BY p.id`,
      )
      .bind(cc.period.start, cc.period.end)
      .all<{ player_id: number; callsign: string }>()
  ).results;
  for (const p of people) {
    const aliases = await aliasesOf(db, p.player_id);
    const lists = await listsFor(db, contest, { playerId: p.player_id, callsign: p.callsign, aliases }, now);
    const group = listContext(contest, lists, heldInOrder(p.callsign, aliases), now).group;
    const facts = { playerId: p.player_id, callsign: p.callsign, aliases, grp: group, declarations: {}, firstUploadAt: null };
    const ctx = await buildContext(db, contest, facts, now, cardOpts);
    if (!checkEntry(contest, ctx, lists).eligible) continue;
    out.push({ person: { player_id: p.player_id, callsign: p.callsign, grp: group, declarations_json: '{}', first_upload_at: null }, ctx });
  }
  return out;
}

/** The engine QSOs of one ADIF file, resolved for its station (STATION_CALLSIGN, else the file name). */
function logContacts(file: LogFile, reasons: Record<string, number>): { callsign: string; contacts: EngineQso[] } {
  const parsed = parseAdif(file.bytes);
  const records = parsed.records.map((r) => recordToQsoInput(r, { extended: true }));
  const stem = (file.name.split(/[\\/]/).pop() ?? file.name).replace(/\.[^.]*$/, '');
  const callsign = (records.find((r) => r.station)?.station ?? stem).toUpperCase();
  const contacts: EngineQso[] = [];
  for (const rec of records) {
    const n = normalizeQso(rec);
    if (!n.ok) {
      bump(reasons, n.reason);
      continue;
    }
    const st = resolveStation(n.qso, { callsign, aliases: [] });
    if (!st.ok) {
      bump(reasons, st.reason);
      continue;
    }
    contacts.push({ qso: n.qso, stationCall: st.stationCallsign, stationSource: st.source, fingerprint: qsoFingerprint(n.qso, st.stationBase) });
  }
  return { callsign, contacts };
}

/** The preview itself (read only). Throws RulesUnavailable when the database has no country file. */
export async function preview(db: D1Database, contest: Contest, now: number, opts: PreviewOptions): Promise<Preview> {
  const loaded = await getContest(db, contest.id);
  const registered = loaded !== null;
  const hash = await rulesHash(contest);
  const versions = await versionsFor(db, contest, registered, now);
  if (!versions.country)
    throw new RulesUnavailable('This database has no country file yet, so the rules can’t be compiled. Import one first: npm run admin -- country check');
  const row: ContestRow = {
    ...(loaded?.row ?? { id: contest.id, title: contest.title, status: 'draft', created_at: now, updated_at: now }),
    title: contest.title,
    rules_json: JSON.stringify(contest),
    rules_hash: hash,
    starts_at: Math.floor(Date.parse(contest.period.start) / 1000),
    ends_at: Math.floor(Date.parse(contest.period.end) / 1000),
    uploads_close_at: loaded?.row.uploads_close_at ?? Math.floor(Date.parse(contest.period.uploadsCloseAt ?? contest.period.end) / 1000),
  } as ContestRow;
  const sc: ScoringContest = await compiledFrom(createD1RefStore(db), row, contest, now, versions, opts.secrets);
  const committed = contest.secretBonuses?.commitments.length ?? 0;
  const secretBonuses: Preview['secretBonuses'] = !contest.secretBonuses
    ? undefined
    : opts.secrets
      ? 'file'
      : committed && unmatchedCommitments(contest, await loadSecretRows(db, contest.id)).length === 0
        ? 'stored'
        : 'none';
  const cc = sc.cc;
  // 011: a Bingo contest's cards, drawn in memory (nothing is written): from the stored seed of a
  // published contest, else from PREVIEW-SEED and the set as it is now.
  let cardSeed: SeedFacts | undefined;
  if (contest.bingo) {
    const s = loaded ? await getSeed(db, contest.id) : null;
    cardSeed = s ? { seed: s.seed, members: JSON.parse(s.members) as string[] } : { seed: PREVIEW_SEED, members: bingoDrawSet(contest, cc.ref) };
  }
  const cardOpts = cardSeed ? { cardSeed } : {};
  const reasons: Record<string, number> = {};
  const entrants: Entrant[] = [];
  let contacts = 0;

  if (opts.stored) {
    const people = await storedEntrants(db, contest, loaded?.row ?? null, cc, now, cardOpts);
    for (const [i, { person, ctx }] of people.entries()) {
      const winners: Winners = new Map();
      const mapped = new Set<string>();
      for await (const page of storedContacts(db, contest.id, person.player_id, cc.period.start, cc.period.end))
        contacts += scoreContacts(cc, ctx, page, winners, reasons, mapped);
      alreadyCredited(winners, mapped, reasons);
      entrants.push({
        key: person.player_id,
        callsign: person.callsign,
        group: person.grp,
        firstUploadAt: person.first_upload_at,
        ctx,
        source: 'stored',
        reduced: reduceAll(sc, winners, ctx),
      });
      if ((i + 1) % 20 === 0) opts.progress?.(`Scored ${i + 1} of ${people.length} entrants…`);
    }
  }
  for (const [i, file] of (opts.logs ?? []).entries()) {
    const { callsign, contacts: qsos } = logContacts(file, reasons);
    const lists = await listsFor(db, contest, { playerId: null, callsign, aliases: [] }, now);
    const group = listContext(contest, lists, [callsign], now).group;
    const ctx = await buildContext(
      db,
      contest,
      { playerId: -(i + 1), callsign, aliases: [], grp: group, declarations: {}, firstUploadAt: null },
      now,
      cardOpts,
    );
    const winners: Winners = new Map();
    const mapped = new Set<string>();
    contacts += scoreContacts(cc, ctx, qsos, winners, reasons, mapped);
    alreadyCredited(winners, mapped, reasons);
    entrants.push({ key: -(i + 1), callsign, group, firstUploadAt: null, ctx, source: 'log', reduced: reduceAll(sc, winners, ctx) });
  }

  // Rank each board as the live site does, with the judges' adjustments in force for stored entrants.
  const adjustments: AdjustmentRow[] =
    registered && opts.stored && opts.adjustments !== false ? ((await adjustmentsStmt(db, contest.id).all<AdjustmentRow>()).results ?? []) : [];
  const byKey = new Map(entrants.map((e) => [e.key, e]));
  const standings: Record<string, RankedRow[]> = {};
  const boards: Preview['boards'] = [];
  for (const b of contest.leaderboards) {
    const rows = entrants.flatMap((e) => {
      const s = e.reduced.scores.find((x) => x.board === b.id);
      if (!s) return [];
      return [
        {
          player_id: e.key,
          callsign: e.callsign,
          grp: e.group,
          first_upload_at: e.firstUploadAt,
          total: s.total,
          entities: s.entities,
          credits: s.credits,
          reached_at: s.reachedAt,
          completed_at: s.completedAt ?? null,
          breakdown_json: JSON.stringify(s.breakdown),
          bonuses_json: JSON.stringify(s.bonuses),
        },
      ];
    });
    const ranked = rankScores(contest, b.id, adjust(b.id, rows, adjustments));
    standings[b.id] = ranked;
    boards.push({
      id: b.id,
      title: b.title,
      hidden: Boolean(b.hidden),
      rows: ranked.map((r) => ({
        rank: r.rank,
        callsign: r.callsign,
        group: r.group,
        total: r.score.total,
        adjustment: r.adjustment,
        source: byKey.get(r.playerId)!.source,
      })),
    });
  }
  const callsign = (id: string) => byKey.get(Number(id))?.callsign ?? id;
  const { awards } = explainAwards({ contest } as unknown as CompiledContest, standings);
  return {
    contest: { id: contest.id, title: contest.title, registered, rulesHash: hash },
    versions: sc.versions,
    entrants: entrants.length,
    contacts,
    boards,
    awards: awards.map((a) => ({
      awardId: a.awardId,
      title: a.title,
      board: a.board,
      places: a.places.map((p) => ({ place: p.place, shared: p.shared, winners: p.winners.map((w) => ({ callsign: callsign(w.entrantId), score: w.score })) })),
      notAwarded: a.notAwarded.map((n) => n.place),
    })),
    notCounted: Object.fromEntries(Object.entries(reasons).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))),
    ...(cardSeed ? { cards: cardSeed.seed === PREVIEW_SEED ? ('preview-seed' as const) : ('stored-seed' as const) } : {}),
    ...(secretBonuses ? { secretBonuses } : {}),
  };
}

const ord = (n: number) => `${n}${[11, 12, 13].includes(n % 100) ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

export function previewText(p: Preview, opts: { board?: string; top?: number } = {}): string {
  const top = opts.top ?? 20;
  const lines = [
    `Preview of ${p.contest.title} (${p.contest.id}${p.contest.registered ? '' : ', not registered'}): ${p.entrants} entrant${p.entrants === 1 ? '' : 's'}, ${p.contacts} contacts. Nothing was written.`,
    `Country file ${p.versions.country}${Object.keys(p.versions.lists).length ? `; lists ${Object.values(p.versions.lists).join(', ')}` : ''}`,
  ];
  if (p.cards === 'preview-seed')
    lines.push("Bingo cards: drawn from PREVIEW-SEED, because this contest has no seed yet. The real contest's cards will differ.");
  if (p.cards === 'stored-seed') lines.push("Bingo cards: the contest's own cards (its stored seed).");
  if (p.secretBonuses === 'file') lines.push('Secret bonuses: applied, from the secrets file given.');
  if (p.secretBonuses === 'stored') lines.push("Secret bonuses: applied, from the contest's stored secrets.");
  if (p.secretBonuses === 'none') lines.push('Secret bonuses: NOT applied (give --secrets <file>); scores leave them out.');
  for (const b of p.boards) {
    if (opts.board ? b.id !== opts.board : b.hidden) continue;
    lines.push('', `${b.title} (${b.id}): ${b.rows.length} ranked`);
    for (const r of b.rows.slice(0, top))
      lines.push(
        `  ${String(r.rank).padStart(3)}  ${r.callsign.padEnd(12)} ${String(r.total).padStart(7)}${r.adjustment ? `  (${r.adjustment > 0 ? '+' : ''}${r.adjustment} adjusted)` : ''}${r.source === 'log' ? '  [log]' : ''}`,
      );
    if (b.rows.length > top) lines.push(`  … and ${b.rows.length - top} more (--top ${b.rows.length})`);
  }
  if (p.awards.length) {
    lines.push('', 'Awards:');
    for (const a of p.awards) {
      lines.push(`  ${a.title}`);
      for (const pl of a.places)
        lines.push(`    ${ord(pl.place)}${pl.shared ? ' (shared)' : ''}: ${pl.winners.map((w) => `${w.callsign} (${w.score})`).join(', ')}`);
      for (const n of a.notAwarded) lines.push(`    ${ord(n)}: not awarded`);
    }
  }
  const reasons = Object.entries(p.notCounted);
  lines.push('', reasons.length ? `Not counted: ${reasons.map(([k, v]) => `${v} ${k}`).join(', ')}` : 'Not counted: none');
  return lines.join('\n');
}

export async function contestPreview(c: AdminContext, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv);
  const [target] = a.positional;
  if (!target || (!a.has('stored') && !a.has('logs')))
    throw new UsageError(
      'usage: contest preview <file or contest> [--logs <files or folder>]… [--stored] [--board <id>] [--top <n>]  (at least one of --logs and --stored)',
    );
  const top = a.get('top') === undefined ? 20 : Number(a.get('top'));
  if (!Number.isInteger(top) || top < 1) throw new UsageError('--top must be a whole number, at least 1');
  let contest: Contest;
  const registered = /^[a-z0-9-]+$/.test(target) ? await getContest(c.db, target) : null;
  if (registered) contest = registered.contest;
  else {
    const r = await readRules(c, target);
    if (!r.ok) return r.result;
    contest = r.contest;
  }
  if (a.get('board') && !contest.leaderboards.some((b) => b.id === a.get('board'))) return refused(`${contest.id} has no board "${a.get('board')}".`);
  const logs: LogFile[] = [];
  for (const path of a.all('logs')) {
    if (!c.files) throw new Error('--logs needs file access');
    for (const f of await c.files.list(path)) if (/\.(adi|adif)$/i.test(f)) logs.push({ name: f, bytes: await c.files.readBytes(f) });
  }
  if (a.has('logs') && logs.length === 0) return refused(`No .adi or .adif files in ${a.all('logs').join(', ')}.`);
  try {
    let secrets: SecretScopes | undefined;
    const secretsPath = a.get('secrets');
    if (secretsPath) {
      const s = await readSecretsFile(c, secretsPath, contest);
      if (!s.ok) return s.result;
      secrets = s.scopes;
    }
    const p = await preview(c.db, contest, c.now, {
      stored: a.has('stored'),
      logs,
      ...(c.progress ? { progress: c.progress } : {}),
      ...(secrets ? { secrets } : {}),
    });
    return { code: 0, text: previewText(p, { ...(a.get('board') ? { board: a.get('board')! } : {}), top }), json: p };
  } catch (e) {
    if (e instanceof RulesUnavailable) return refused(e.message);
    throw e;
  }
}
