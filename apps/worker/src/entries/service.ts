/**
 * Entries (004 US2, US6; FR-015–FR-022, FR-026–FR-028; research R10). One path serves explicit
 * entry, automatic entry on first upload (005) and the organiser. Every change is one batch: the
 * entry, any declaration history, the audit row, and where standings may move a re-score request
 * (005) and, for organiser changes visible on leaderboards, a public changelog entry.
 */
import { checkDeclarationChange, checkEntry, type Contest } from '@worked-all/rules-engine';
import { bumpScoresStmt } from '../public/versions.js';
import { codes } from '../http/errors.js';
import { entryOpen, getContest, type LoadedContest } from '../contests/store.js';
import { buildContext, heldInOrder, listContext, listsFor } from './context.js';
import { aliasesOf, getEntry, summarise, type EntryRow, type EntrySummary } from './store.js';

export type EntryActor = { kind: 'entrant'; playerId: number } | { kind: 'auto'; playerId: number } | { kind: 'organiser'; name: string };

const actorName = (a: EntryActor) => (a.kind === 'organiser' ? `organiser:${a.name}` : a.kind === 'auto' ? `system:auto-entry` : `entrant:${a.playerId}`);
const enteredBy = (a: EntryActor) => (a.kind === 'organiser' ? 'organiser' : a.kind);

export interface EntrantRef {
  playerId: number;
  callsign: string;
}

/** "You can enter if …." in the words of the contest's rules page. */
export function ruleSentence(rule: string): string {
  return `You can enter if ${rule}.`;
}

function audit(db: D1Database, at: number, actor: string, action: string, target: string, reason: string | null, detail?: unknown): D1PreparedStatement {
  return db
    .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(at, actor, action, target, reason, detail === undefined ? null : JSON.stringify(detail));
}

/** A re-score request for one entrant in one contest (005 consumes it), only when the contest can have results. */
export function entrantRescoreStmt(db: D1Database, contestId: string, playerId: number, cause: string, now: number): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at)
       SELECT ?1, 'entrant', json_object('player', CAST(?2 AS INTEGER), 'cause', ?3), ?4 FROM contests WHERE id = ?1 AND status IN ('open', 'closed', 'judging')`,
    )
    .bind(contestId, playerId, cause, now);
}

/** Re-score requests for every contest a player has entered that can still have results. */
export function playerRescoreStmt(db: D1Database, playerId: number, cause: string, now: number, uploadsOpenOnly = false): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at)
       SELECT e.contest_id, 'entrant', json_object('player', CAST(?1 AS INTEGER), 'cause', ?2), ?3 FROM entries e JOIN contests c ON c.id = e.contest_id
        WHERE e.player_id = ?1 AND c.status IN ('open', 'closed', 'judging') AND (?4 = 0 OR (c.status <> 'judging' AND ?3 < c.uploads_close_at))`,
    )
    .bind(playerId, cause, now, uploadsOpenOnly ? 1 : 0);
}

function changelogStmt(db: D1Database, contestId: string, at: number, kind: string, text: string, detail?: unknown): D1PreparedStatement {
  return db
    .prepare('INSERT INTO changelog_entries (contest_id, at, kind, text, detail_json) VALUES (?1, ?2, ?3, ?4, ?5)')
    .bind(contestId, at, kind, text, detail === undefined ? null : JSON.stringify(detail));
}

async function loadEnterable(db: D1Database, contestId: string, actor: EntryActor, now: number): Promise<LoadedContest> {
  const c = await getContest(db, contestId);
  if (!c || c.row.status === 'draft') throw codes.fail('NOT_FOUND', 'No such contest.');
  // 007 (FR-003): from judging on, nobody changes entries; judges use adjustments instead.
  if (c.row.status === 'judging') throw codes.fail('RESULTS_PENDING', `Results for ${c.row.title} are being prepared.`);
  if (c.row.status === 'final') throw codes.fail('ENTRY_CLOSED', `${c.row.title} is final: its entries can no longer change.`);
  if (actor.kind !== 'organiser' && !entryOpen(c.row, now))
    throw codes.fail('ENTRY_CLOSED', `Entry to ${c.row.title} has closed.`, { closedAt: c.row.uploads_close_at });
  return c;
}

function normaliseGroup(g: string | null | undefined): string | null {
  const v = (g ?? '').trim().toUpperCase();
  if (!v) return null;
  if (v.length > 40) throw codes.fail('VALIDATION_FAILED', 'A group name can be at most 40 characters.', { field: 'group' });
  return v;
}

/** The group the contest's rule gives (FR-017): from the lists at entry time, or a declaration. */
function groupFor(contest: Contest, listGroup: string | null, declarations: Record<string, string>): string | null {
  const from = contest.entry.groups?.from;
  if (!from) return null;
  if (from === 'list-group') return normaliseGroup(listGroup);
  if (from.startsWith('declaration:')) return normaliseGroup(declarations[from.slice('declaration:'.length)] ?? null);
  return null;
}

/** Checks proposed declarations: known ids, allowed options, and (unless `ignoreLocks`) the locks. */
function checkDeclarations(
  contest: Contest,
  current: Record<string, string>,
  firstUploadAt: number | null,
  proposed: Record<string, string>,
  ignoreLocks: boolean,
): void {
  const known = new Set((contest.entry.declarations ?? []).map((d) => d.id));
  for (const k of Object.keys(proposed))
    if (!known.has(k)) throw codes.fail('VALIDATION_FAILED', `This contest has no "${k}" choice.`, { field: `declarations.${k}` });
  const ctx = { entrantId: '', callsign: '', aliases: [], group: null, declarations: current, lists: [], firstUploadAt };
  for (const issue of checkDeclarationChange(contest, ctx, proposed)) {
    if (issue.code === 'DECLARATION_LOCKED' && ignoreLocks) continue;
    throw codes.fail(issue.code === 'DECLARATION_LOCKED' ? 'DECLARATION_LOCKED' : 'DECLARATION_UNKNOWN_OPTION', issue.message, {
      field: `declarations${issue.path.replaceAll('/', '.')}`,
    });
  }
}

const complete = (contest: Contest, d: Record<string, string>) => (contest.entry.declarations ?? []).every((x) => typeof d[x.id] === 'string');

function changeRows(
  db: D1Database,
  contestId: string,
  playerId: number,
  before: Record<string, string>,
  after: Record<string, string>,
  at: number,
  actor: string,
  reason: string | null,
): D1PreparedStatement[] {
  return Object.keys(after)
    .filter((k) => before[k] !== after[k])
    .map((k) =>
      db
        .prepare(
          'INSERT INTO declaration_changes (contest_id, player_id, declaration, old_value, new_value, at, actor, reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)',
        )
        .bind(contestId, playerId, k, before[k] ?? null, after[k]!, at, actor, reason),
    );
}

export type EnterResult = { ok: true; created: boolean; entry: EntrySummary } | { ok: false; eligible: false; rule: string };

/**
 * Enter (or re-enter, or complete) a contest. Eligibility is judged now, from the lists; the
 * organiser may enter anyone. Declarations given are checked against their options and locks.
 */
export async function enter(
  db: D1Database,
  input: {
    contestId: string;
    entrant: EntrantRef;
    actor: EntryActor;
    declarations?: Record<string, string>;
    now: number;
    reason?: string | null;
    refuseQuietly?: boolean;
  },
): Promise<EnterResult> {
  const { entrant, actor, now } = input;
  const c = await loadEnterable(db, input.contestId, actor, now);
  const existing = await getEntry(db, c.row.id, entrant.playerId);
  const proposed = input.declarations ?? {};

  if (existing && existing.status !== 'withdrawn') {
    if (Object.keys(proposed).length)
      return setDeclarations(db, { contestId: c.row.id, entrant, actor, declarations: proposed, now, reason: input.reason ?? null });
    return { ok: true, created: false, entry: summarise(existing, c.row.title, c.contest, c.row.uploads_close_at, now) };
  }

  const aliases = await aliasesOf(db, entrant.playerId);
  const lists = await listsFor(db, c.contest, { playerId: entrant.playerId, callsign: entrant.callsign, aliases }, now);
  const lc = listContext(c.contest, lists, heldInOrder(entrant.callsign, aliases), now);
  if (actor.kind !== 'organiser') {
    const ctx = {
      entrantId: String(entrant.playerId),
      callsign: entrant.callsign,
      aliases,
      group: lc.group,
      declarations: {},
      lists: lc.lists,
      firstUploadAt: null,
    };
    const verdict = checkEntry(c.contest, ctx, lists);
    if (!verdict.eligible) {
      if (input.refuseQuietly) return { ok: false, eligible: false, rule: ruleSentence(verdict.rule) };
      throw codes.fail('ENTRY_NOT_ELIGIBLE', `You can't enter ${c.row.title}. ${ruleSentence(verdict.rule)}`, { rule: ruleSentence(verdict.rule) });
    }
  }

  const before = existing ? (JSON.parse(existing.declarations_json) as Record<string, string>) : {};
  const firstUploadAt = existing?.first_upload_at ?? null;
  checkDeclarations(c.contest, before, firstUploadAt, proposed, actor.kind === 'organiser');
  const declarations = { ...before, ...proposed };
  const group = c.contest.entry.groups?.from?.startsWith('declaration:') || !existing ? groupFor(c.contest, lc.group, declarations) : existing.grp;
  const status = complete(c.contest, declarations) ? 'active' : 'incomplete';
  const who = actorName(actor);
  const stmts = [
    bumpScoresStmt(db, c.row.id, now),
    existing
      ? db
          .prepare(
            "UPDATE entries SET status = ?3, grp = ?4, declarations_json = ?5, withdrawn_at = NULL, withdrawn_by = NULL, updated_at = ?6 WHERE contest_id = ?1 AND player_id = ?2 AND status = 'withdrawn'",
          )
          .bind(c.row.id, entrant.playerId, status, group, JSON.stringify(declarations), now)
      : db
          .prepare(
            'INSERT INTO entries (contest_id, player_id, status, grp, declarations_json, entered_at, entered_by, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?6)',
          )
          .bind(c.row.id, entrant.playerId, status, group, JSON.stringify(declarations), now, enteredBy(actor)),
    ...changeRows(db, c.row.id, entrant.playerId, before, declarations, now, who, input.reason ?? null),
    audit(db, now, who, existing ? 'entry.restore' : 'entry.enter', `${c.row.id}:${entrant.callsign}`, input.reason ?? null, { status, group }),
  ];
  if (existing) stmts.push(entrantRescoreStmt(db, c.row.id, entrant.playerId, 'restore', now));
  try {
    await db.batch(stmts);
  } catch (e) {
    // A concurrent first entry: the primary key already holds it.
    if (!/UNIQUE|PRIMARY KEY/i.test(String(e))) throw e;
  }
  const row = (await getEntry(db, c.row.id, entrant.playerId))!;
  return { ok: true, created: !existing, entry: summarise(row, c.row.title, c.contest, c.row.uploads_close_at, now) };
}

/** Change declarations (FR-019): entrants within the locks; the organiser past them, with a reason. */
export async function setDeclarations(
  db: D1Database,
  input: { contestId: string; entrant: EntrantRef; actor: EntryActor; declarations: Record<string, string>; now: number; reason?: string | null },
): Promise<{ ok: true; created: false; entry: EntrySummary }> {
  const { entrant, actor, now } = input;
  const c = await loadEnterable(db, input.contestId, actor, now);
  const row = await getEntry(db, c.row.id, entrant.playerId);
  if (!row || (row.status === 'withdrawn' && actor.kind !== 'organiser')) throw codes.fail('NOT_FOUND', `You haven't entered ${c.row.title}.`);
  const before = JSON.parse(row.declarations_json) as Record<string, string>;
  checkDeclarations(c.contest, before, row.first_upload_at, input.declarations, actor.kind === 'organiser');
  const after = { ...before, ...input.declarations };
  const changes = changeRows(db, c.row.id, entrant.playerId, before, after, now, actorName(actor), input.reason ?? null);
  if (changes.length) {
    const status = row.status === 'withdrawn' ? 'withdrawn' : complete(c.contest, after) ? 'active' : 'incomplete';
    const group = c.contest.entry.groups?.from?.startsWith('declaration:') ? groupFor(c.contest, null, after) : row.grp;
    const stmts = [
      bumpScoresStmt(db, c.row.id, now),
      db
        .prepare('UPDATE entries SET status = ?3, grp = ?4, declarations_json = ?5, updated_at = ?6 WHERE contest_id = ?1 AND player_id = ?2')
        .bind(c.row.id, entrant.playerId, status, group, JSON.stringify(after), now),
      ...changes,
      audit(db, now, actorName(actor), 'entry.set-declaration', `${c.row.id}:${entrant.callsign}`, input.reason ?? null, input.declarations),
    ];
    if (row.first_upload_at !== null) stmts.push(entrantRescoreStmt(db, c.row.id, entrant.playerId, 'declaration', now));
    await db.batch(stmts);
  }
  const fresh = (await getEntry(db, c.row.id, entrant.playerId))!;
  return { ok: true, created: false, entry: summarise(fresh, c.row.title, c.contest, c.row.uploads_close_at, now) };
}

/** Withdraw (FR-022): entrants until uploads close; the organiser until the contest is final (with a public changelog entry). */
export async function withdraw(
  db: D1Database,
  input: {
    contestId: string;
    entrant: EntrantRef;
    actor: EntryActor;
    now: number;
    reason?: string | null;
    privateReason?: boolean;
    by?: 'entrant' | 'organiser' | 'deletion';
  },
): Promise<EntrySummary> {
  const { entrant, actor, now } = input;
  const c = await loadEnterable(db, input.contestId, actor, now);
  const row = await getEntry(db, c.row.id, entrant.playerId);
  if (!row) throw codes.fail('NOT_FOUND', `You haven't entered ${c.row.title}.`);
  if (row.status !== 'withdrawn') {
    const by = input.by ?? (actor.kind === 'organiser' ? 'organiser' : 'entrant');
    const stmts = [
      bumpScoresStmt(db, c.row.id, now),
      db
        .prepare("UPDATE entries SET status = 'withdrawn', withdrawn_at = ?3, withdrawn_by = ?4, updated_at = ?3 WHERE contest_id = ?1 AND player_id = ?2")
        .bind(c.row.id, entrant.playerId, now, by),
      audit(db, now, actorName(actor), 'entry.withdraw', `${c.row.id}:${entrant.callsign}`, input.reason ?? null),
      entrantRescoreStmt(db, c.row.id, entrant.playerId, 'withdrawal', now),
    ];
    if (actor.kind === 'organiser')
      stmts.push(
        changelogStmt(
          db,
          c.row.id,
          now,
          'entrant-withdrawn',
          `${entrant.callsign} was withdrawn by the organiser${input.reason && !input.privateReason ? `: ${input.reason}` : '.'}`,
        ),
      );
    await db.batch(stmts);
  }
  const fresh = (await getEntry(db, c.row.id, entrant.playerId))!;
  return summarise(fresh, c.row.title, c.contest, c.row.uploads_close_at, now);
}

/** Organiser: correct an entry's group (FR-017, US6 AS3). */
export async function setGroup(
  db: D1Database,
  input: { contestId: string; entrant: EntrantRef; organiser: string; group: string; reason: string; privateReason?: boolean; now: number },
): Promise<EntrySummary> {
  const actor: EntryActor = { kind: 'organiser', name: input.organiser };
  const c = await loadEnterable(db, input.contestId, actor, input.now);
  const row = await getEntry(db, c.row.id, input.entrant.playerId);
  if (!row) throw codes.fail('NOT_FOUND', `${input.entrant.callsign} hasn't entered ${c.row.title}.`);
  const group = normaliseGroup(input.group);
  if (group !== row.grp) {
    await db.batch([
      bumpScoresStmt(db, c.row.id, input.now),
      db
        .prepare('UPDATE entries SET grp = ?3, updated_at = ?4 WHERE contest_id = ?1 AND player_id = ?2')
        .bind(c.row.id, input.entrant.playerId, group, input.now),
      audit(db, input.now, actorName(actor), 'entry.set-group', `${c.row.id}:${input.entrant.callsign}`, input.reason, { from: row.grp, to: group }),
      changelogStmt(
        db,
        c.row.id,
        input.now,
        'entrant-group',
        `An entrant's ${(c.contest.entry.groups?.label ?? 'group').toLowerCase()} was corrected${input.privateReason ? '.' : `: ${input.reason}`}`,
        {
          callsign: input.entrant.callsign,
          from: row.grp,
          to: group,
        },
      ),
      entrantRescoreStmt(db, c.row.id, input.entrant.playerId, 'group', input.now),
    ]);
  }
  const fresh = (await getEntry(db, c.row.id, input.entrant.playerId))!;
  return summarise(fresh, c.row.title, c.contest, c.row.uploads_close_at, input.now);
}

export type RerunRefusal = {
  ok: false;
  code: 'NOT_FOUND' | 'RESULTS_FINAL' | 'CONTEST_NOT_CLOSED' | 'NOT_ELIGIBLE' | 'SOURCE_INVALID';
  message: string;
  rule?: string;
};

/**
 * 025 (research R4): whether a contest can take a re-run's entries: closed or in judging (or open
 * with its uploads closed), never final, never still taking uploads.
 */
export function rerunContestRefusal(c: LoadedContest | null, now: number): RerunRefusal | null {
  if (!c || c.row.status === 'draft') return { ok: false, code: 'NOT_FOUND', message: 'No such contest.' };
  if (c.row.status === 'final') return { ok: false, code: 'RESULTS_FINAL', message: `${c.row.title} is final: its results can no longer change.` };
  if (c.row.status === 'closed' || c.row.status === 'judging') return null;
  if (c.row.status === 'open' && now >= c.row.uploads_close_at) return null;
  return { ok: false, code: 'CONTEST_NOT_CLOSED', message: `${c.row.title} is still taking uploads: a re-run is for a contest that has finished.` };
}

/**
 * 025: the entry rules for a re-run's entrant, always checked (the organiser may enter anyone
 * elsewhere, but an import mustn't put an ineligible entrant on the public results). Returns the
 * group the contest's rule gives, or the refusal.
 */
export async function rerunEligibility(
  db: D1Database,
  c: LoadedContest,
  entrant: { playerId: number | null; callsign: string; aliases: string[] },
  input: { group?: string | null; declarations?: Record<string, string> },
  now: number,
): Promise<{ ok: true; group: string | null; status: 'active' | 'incomplete'; declarations: Record<string, string> } | RerunRefusal> {
  const lists = await listsFor(db, c.contest, entrant, now);
  const lc = listContext(c.contest, lists, heldInOrder(entrant.callsign, entrant.aliases), now);
  const ctx = {
    entrantId: String(entrant.playerId ?? 0),
    callsign: entrant.callsign,
    aliases: entrant.aliases,
    group: lc.group,
    declarations: {},
    lists: lc.lists,
    firstUploadAt: null,
  };
  const verdict = checkEntry(c.contest, ctx, lists);
  if (!verdict.eligible)
    return {
      ok: false,
      code: 'NOT_ELIGIBLE',
      message: `${entrant.callsign} can't enter ${c.row.title}. ${ruleSentence(verdict.rule)}`,
      rule: ruleSentence(verdict.rule),
    };
  const declarations = input.declarations ?? {};
  try {
    checkDeclarations(c.contest, {}, null, declarations, true);
  } catch (err) {
    // The entrant list's declarations, not the entrant, are wrong: say which and why.
    return { ok: false, code: 'SOURCE_INVALID', message: `${entrant.callsign}'s declarations in entrants.json: ${(err as Error).message}` };
  }
  return {
    ok: true,
    group: groupFor(c.contest, lc.group, declarations) ?? normaliseGroup(input.group),
    status: complete(c.contest, declarations) ? 'active' : 'incomplete',
    declarations,
  };
}

/**
 * 025 (research R4): the entry a re-run writes, as statements for the caller's batch. The contest
 * must be closed or in judging, and the entrant eligible. No `entry.enter` audit row: the run's
 * `rerun.import` row records it. An entrant already entered gets no statements.
 */
export async function enterForRerun(
  db: D1Database,
  input: {
    contestId: string;
    entrant: EntrantRef;
    organiser: string;
    group?: string | null;
    declarations?: Record<string, string>;
    firstUploadAt: number;
    now: number;
    reason?: string | null;
  },
): Promise<{ ok: true; stmts: D1PreparedStatement[]; group: string | null; status: 'active' | 'incomplete' } | RerunRefusal> {
  const { entrant, now } = input;
  const c = await getContest(db, input.contestId);
  const refused = rerunContestRefusal(c, now);
  if (refused) return refused;
  const existing = await getEntry(db, c!.row.id, entrant.playerId);
  if (existing) return { ok: true, stmts: [], group: existing.grp, status: existing.status === 'incomplete' ? 'incomplete' : 'active' };
  const e = await rerunEligibility(db, c!, { ...entrant, aliases: await aliasesOf(db, entrant.playerId) }, input, now);
  if (!e.ok) return e;
  const who = actorName({ kind: 'organiser', name: input.organiser });
  return {
    ok: true,
    group: e.group,
    status: e.status,
    stmts: [
      bumpScoresStmt(db, c!.row.id, now),
      db
        .prepare(
          `INSERT INTO entries (contest_id, player_id, status, grp, declarations_json, entered_at, entered_by, first_upload_at, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'organiser', ?7, ?6)`,
        )
        .bind(c!.row.id, entrant.playerId, e.status, e.group, JSON.stringify(e.declarations), now, input.firstUploadAt),
      ...changeRows(db, c!.row.id, entrant.playerId, {}, e.declarations, now, who, input.reason ?? null),
    ],
  };
}

/** For feature 005: enter an eligible entrant automatically when an upload of theirs is accepted (FR-020). */
export async function ensureEntry(db: D1Database, contestId: string, entrant: EntrantRef, now: number): Promise<EnterResult> {
  return enter(db, { contestId, entrant, actor: { kind: 'auto', playerId: entrant.playerId }, now, refuseQuietly: true });
}

/** For feature 005's import batch: records the first accepted upload once; never changes it afterwards (FR-021). */
export function markFirstUploadStmt(db: D1Database, contestId: string, playerId: number, at: number): D1PreparedStatement {
  return db
    .prepare('UPDATE entries SET first_upload_at = ?3, updated_at = ?3 WHERE contest_id = ?1 AND player_id = ?2 AND first_upload_at IS NULL')
    .bind(contestId, playerId, at);
}

/** For features 005–007: the engine's entrant context for an entry (FR-023). */
export async function entrantContextFor(db: D1Database, contestId: string, playerId: number, now: number) {
  const c = await getContest(db, contestId);
  const p = await db.prepare('SELECT callsign FROM players WHERE id = ?1').bind(playerId).first<{ callsign: string }>();
  const row = await getEntry(db, contestId, playerId);
  if (!c || !p || !row) return null;
  return buildContext(
    db,
    c.contest,
    {
      playerId,
      callsign: p.callsign,
      aliases: await aliasesOf(db, playerId),
      grp: row.grp,
      declarations: JSON.parse(row.declarations_json) as Record<string, string>,
      firstUploadAt: row.first_upload_at,
    },
    now,
  );
}

export type { EntryRow };
