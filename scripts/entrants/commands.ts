/**
 * The organiser's entrant commands (004 contracts/cli.md; FR-026–FR-028). Runtime-neutral: they run
 * over a D1 binding (radio-kit's `openD1` in the CLI, Miniflare D1 in the tests, feature 008's admin
 * tool later). Every write is audited with actor, time, target and reason; a missing --reason is a
 * usage error and changes nothing.
 */
import { addAlias, approveAliasRequest, rejectAliasRequest, revokeAlias } from '../../apps/worker/src/entrants/aliases.js';
import { approveAvatar, rejectAvatar, removeAvatar } from '../../apps/worker/src/avatars/store.js';
import { applyHomeCountriesStmts, planHomeCountries, type HomeCountryPlan } from '../../apps/worker/src/entrants/home-countries.js';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { RefdataError } from '@worked-all/refdata';
import { resolveAccount } from '../../apps/worker/src/entrants/callsigns.js';
import { deleteAccountAsOrganiser, restoreAccount, suspendAccount } from '../../apps/worker/src/entrants/moderation.js';
import { switchPrimary } from '../../apps/worker/src/entrants/primary.js';
import { issueRecovery } from '../../apps/worker/src/entrants/recovery.js';
import { validateEntrantCallsign } from '../../apps/worker/src/entrants/registration.js';
import { enter, setDeclarations, setGroup, withdraw, type EntryActor } from '../../apps/worker/src/entries/service.js';
import { HttpError } from '../../apps/worker/src/entrants/registration.js';
import { checkLogoBytes, isValidClubUrl, logoDataUri, parseLogoDataUri } from '@sdarc/radio-kit/branding';
import {
  isAnalyticsToken,
  clearSettingStmt,
  LOGO_KEY,
  loadSettings,
  NOTICE_KEY,
  noticeProblem,
  noticeShowing,
  parseInvite,
  parseNotice,
  REGISTRATION_MODES,
  setRawSettingStmt,
  setSettingStmt,
  type HomeNotice,
  type RegistrationMode,
} from '../../apps/worker/src/settings.js';
import { loadQuietDays, parseQuietDays, QUIET_MAX, QUIET_MIN, setQuietDaysStmts } from '../../apps/worker/src/activity/settings.js';

export interface CommandContext {
  db: D1Database;
  now: number;
  /** Organiser name; audit rows record `organiser:<name>` (data-model.md). */
  actor: string;
  /** Reads a local file for `settings logo set` (the CLI passes Node's; tests pass their own). */
  readFile?: (path: string) => Uint8Array;
}

export interface CommandResult {
  /** 0 success, 1 refused, 2 usage error. */
  code: 0 | 1 | 2;
  text: string;
  json: unknown;
}

export class UsageError extends Error {}

const BOOLEAN_FLAGS = new Set(['json', 'yes', 'private', 'clear', 'apply', 'all']);

interface Args {
  positional: string[];
  flags: Map<string, string[]>;
}

export function parseArgs(argv: readonly string[]): Args {
  const positional: string[] = [];
  const flags = new Map<string, string[]>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) {
      positional.push(a);
      continue;
    }
    const name = a.slice(2);
    const value = BOOLEAN_FLAGS.has(name) ? 'true' : argv[++i];
    if (value === undefined) throw new UsageError(`--${name} needs a value`);
    flags.set(name, [...(flags.get(name) ?? []), value]);
  }
  return { positional, flags };
}

const flag = (a: Args, name: string) => a.flags.get(name)?.at(-1);
const ok = (text: string, json: unknown): CommandResult => ({ code: 0, text, json });
const refused = (text: string, json: unknown = { error: text }): CommandResult => ({ code: 1, text, json });
const fmt = (t: number | null | undefined) => (t === null || t === undefined ? '' : new Date(t * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC');

function reasonOf(a: Args): string {
  const r = (flag(a, 'reason') ?? '').trim();
  if (!r) throw new UsageError('This command needs --reason "<why>" (it is recorded in the audit trail).');
  if (r.length > 300) throw new UsageError('A reason can be at most 300 characters.');
  return r;
}

function callsignOf(input: string | undefined, usage: string): string {
  if (!input) throw new UsageError(usage);
  const v = validateEntrantCallsign(input);
  if (!v.ok) throw new HttpError('VALIDATION_FAILED', v.message);
  return v.callsign;
}

export function table(head: string[], rows: (string | number | null)[][]): string {
  const cells = [head, ...rows.map((r) => r.map((x) => (x === null ? '' : String(x))))];
  const widths = head.map((_, i) => Math.max(...cells.map((r) => r[i]!.length)));
  return cells
    .map((r) =>
      r
        .map((c, i) => c.padEnd(widths[i]!))
        .join('  ')
        .trimEnd(),
    )
    .join('\n');
}

function audit(c: CommandContext, action: string, target: string, reason: string | null, detail?: unknown): D1PreparedStatement {
  return c.db
    .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(c.now, `organiser:${c.actor}`, action, target, reason, detail === undefined ? null : JSON.stringify(detail));
}

interface PlayerRow {
  id: number;
  callsign: string;
  status: 'active' | 'suspended' | 'deleted';
  created_at: number;
}
async function player(c: CommandContext, callsign: string): Promise<PlayerRow | null> {
  return c.db.prepare('SELECT id, callsign, status, created_at FROM players WHERE callsign = ?1').bind(callsign).first<PlayerRow>();
}
async function mustPlayer(c: CommandContext, callsign: string): Promise<PlayerRow> {
  const p = await player(c, callsign);
  if (!p) throw new HttpError('NOT_FOUND', `No entrant ${callsign} is registered.`);
  return p;
}

// ── entrants ─────────────────────────────────────────────────────────────────────────────────

// ── home countries (028 contracts/cli.md) ────────────────────────────────────────────────────

const HOME_USAGE = 'usage: entrants home-countries <contest>|--all [--apply --reason "<why>"]';
const SAMPLE = 10;

async function homeCountries(c: CommandContext, a: Args): Promise<CommandResult> {
  const all = flag(a, 'all') === 'true';
  const one = a.positional[0];
  if (all === !!one) throw new UsageError(HOME_USAGE);
  const apply = flag(a, 'apply') === 'true';
  const reason = apply ? reasonOf(a) : null;
  const ids = all ? (await c.db.prepare('SELECT id FROM contests ORDER BY id').all<{ id: string }>()).results.map((r) => r.id) : [one!];
  const store = createD1RefStore(c.db);
  const plans: HomeCountryPlan[] = [];
  const skipped: string[] = [];
  for (const id of ids) {
    let plan: HomeCountryPlan | null;
    try {
      plan = await planHomeCountries(c.db, store, id, c.now);
    } catch (e) {
      // --all passes over a contest with no country file yet: it has no home countries to work out.
      if (all && e instanceof RefdataError && (e.code === 'REFDATA_VERSION_MISSING' || e.code === 'REFDATA_NOT_FOUND')) {
        skipped.push(id);
        continue;
      }
      throw e;
    }
    if (!plan) return refused(`No contest ${id}.`);
    plans.push(plan);
  }
  if (apply)
    for (const plan of plans) {
      const stmts = applyHomeCountriesStmts(c.db, plan, c.now);
      if (!stmts.length) continue;
      const batch = [...stmts, audit(c, 'entrants.home_countries', plan.contest, reason, { rows: plan.changes.length })];
      for (let i = 0; i < batch.length; i += 500) await c.db.batch(batch.slice(i, i + 500));
    }
  const show = (v: string | null) => v ?? '—';
  const text = [
    ...plans.flatMap((p) => [
      `${p.contest}: ${p.set} to set, ${p.changed} to change, ${p.right} already right`,
      ...p.changes.slice(0, SAMPLE).map((ch) => `  ${ch.callsign}: ${show(ch.from)} → ${show(ch.to)}`),
      ...(p.changes.length > SAMPLE ? [`  … and ${p.changes.length - SAMPLE} more`] : []),
    ]),
    ...skipped.map((id) => `${id}: skipped, no country file yet`),
    apply ? 'Applied.' : 'Dry run: nothing was written. Add --apply --reason "<why>" to write these changes.',
  ].join('\n');
  return ok(
    text,
    plans.map((p) => ({
      contest: p.contest,
      set: p.set,
      changed: p.changed,
      right: p.right,
      sample: p.changes.slice(0, SAMPLE).map((ch) => ({ callsign: ch.callsign, from: ch.from, to: ch.to })),
    })),
  );
}

async function entrants(c: CommandContext, cmd: string | undefined, a: Args): Promise<CommandResult> {
  switch (cmd) {
    case 'home-countries':
      return await homeCountries(c, a);
    case 'list': {
      const contest = flag(a, 'contest');
      const group = flag(a, 'group')?.toUpperCase();
      const status = flag(a, 'status');
      if (contest) {
        const rows = await c.db
          .prepare(
            `SELECT p.callsign, p.status AS account, e.status, e.grp, e.declarations_json, e.entered_at, e.first_upload_at
               FROM entries e JOIN players p ON p.id = e.player_id WHERE e.contest_id = ?1 ORDER BY p.callsign`,
          )
          .bind(contest)
          .all<{
            callsign: string;
            account: string;
            status: string;
            grp: string | null;
            declarations_json: string;
            entered_at: number;
            first_upload_at: number | null;
          }>();
        const list = rows.results
          .filter((r) => (!group || r.grp === group) && (!status || r.status === status || r.account === status))
          .map((r) => ({
            callsign: r.callsign,
            account: r.account,
            status: r.status,
            group: r.grp,
            declarations: JSON.parse(r.declarations_json) as Record<string, string>,
            enteredAt: r.entered_at,
            firstUploadAt: r.first_upload_at,
          }));
        return ok(
          list.length
            ? table(
                ['CALLSIGN', 'ENTRY', 'GROUP', 'DECLARATIONS', 'ENTERED', 'FIRST UPLOAD', 'ACCOUNT'],
                list.map((e) => [
                  e.callsign,
                  e.status,
                  e.group,
                  Object.entries(e.declarations)
                    .map(([k, v]) => `${k}=${v}`)
                    .join(' '),
                  fmt(e.enteredAt),
                  fmt(e.firstUploadAt),
                  e.account,
                ]),
              )
            : `No entries match in ${contest}.`,
          list,
        );
      }
      const rows = await c.db
        .prepare(
          `SELECT p.callsign, p.status, p.created_at, (SELECT group_concat(a.callsign, ' ') FROM player_aliases a WHERE a.player_id = p.id AND a.status = 'approved') AS aliases
             FROM players p ORDER BY p.callsign`,
        )
        .all<{ callsign: string; status: string; created_at: number; aliases: string | null }>();
      const list = rows.results
        .filter((r) => !status || r.status === status)
        .map((r) => ({ callsign: r.callsign, status: r.status, registeredAt: r.created_at, aliases: r.aliases ? r.aliases.split(' ') : [] }));
      return ok(
        list.length
          ? table(
              ['CALLSIGN', 'STATUS', 'ALIASES', 'REGISTERED'],
              list.map((e) => [e.callsign, e.status, e.aliases.join(' '), fmt(e.registeredAt)]),
            )
          : 'No entrants match.',
        list,
      );
    }
    case 'show': {
      const call = callsignOf(a.positional[0], 'usage: entrants show <CALL>');
      // 040: the primary or any approved alias finds the account.
      const found = await resolveAccount(c.db, call);
      if (!found) throw new HttpError('NOT_FOUND', `No entrant ${call} is registered.`);
      const p: PlayerRow = { id: found.id, callsign: found.callsign, status: found.status, created_at: found.createdAt };
      const [aliases, requests, entries, history, sessions, identity] = await Promise.all([
        c.db
          .prepare('SELECT callsign, status FROM player_aliases WHERE player_id = ?1 ORDER BY callsign')
          .bind(p.id)
          .all<{ callsign: string; status: string }>(),
        c.db.prepare('SELECT id, callsign, status, requested_at, reason FROM alias_requests WHERE player_id = ?1 ORDER BY id').bind(p.id).all(),
        c.db
          .prepare(
            'SELECT contest_id, status, grp, declarations_json, entered_at, entered_by, first_upload_at, withdrawn_by FROM entries WHERE player_id = ?1 ORDER BY contest_id',
          )
          .bind(p.id)
          .all(),
        c.db
          .prepare('SELECT contest_id, declaration, old_value, new_value, at, actor, reason FROM declaration_changes WHERE player_id = ?1 ORDER BY at, id')
          .bind(p.id)
          .all(),
        c.db
          .prepare('SELECT COUNT(*) AS live, MAX(last_seen_at) AS last_seen FROM sessions WHERE player_id = ?1 AND revoked_at IS NULL AND expires_at > ?2')
          .bind(p.id, c.now)
          .first<{ live: number; last_seen: number | null }>(),
        c.db.prepare('SELECT primary_changed_at FROM player_identity WHERE player_id = ?1').bind(p.id).first<{ primary_changed_at: number | null }>(),
      ]);
      const primaryChangedAt = identity?.primary_changed_at ?? null;
      const json = {
        callsign: p.callsign,
        status: p.status,
        registeredAt: p.created_at,
        primaryChangedAt,
        aliases: aliases.results,
        aliasRequests: requests.results,
        entries: entries.results,
        declarationHistory: history.results,
        sessions: { live: sessions?.live ?? 0, lastSeenAt: sessions?.last_seen ?? null },
      };
      const lines = [
        `${p.callsign} (${p.status}), registered ${fmt(p.created_at)}`,
        `Main callsign: ${primaryChangedAt === null ? 'never changed' : `last changed ${fmt(primaryChangedAt)}`}`,
        `Aliases: ${aliases.results.map((x) => `${x.callsign} (${x.status})`).join(', ') || 'none'}`,
        `Signed in on ${json.sessions.live} device(s); last seen ${fmt(json.sessions.lastSeenAt) || 'never'}`,
        'Entries:',
        ...(entries.results as { contest_id: string; status: string; grp: string | null; declarations_json: string }[]).map(
          (e) => `  ${e.contest_id}: ${e.status}${e.grp ? `, ${e.grp}` : ''} ${e.declarations_json}`,
        ),
      ];
      return ok(lines.join('\n'), json);
    }
    case 'suspend':
    case 'restore': {
      const call = callsignOf(a.positional[0], `usage: entrants ${cmd} <CALL> --reason "<why>"`);
      const reason = reasonOf(a);
      const p = await mustPlayer(c, call);
      if (cmd === 'suspend') {
        if (p.status !== 'active') return refused(`${call} is ${p.status}.`);
        // 038: the shared service (the site's Accounts page uses it too); no organiser guard here.
        await suspendAccount(c.db, { callsign: call, actor: `organiser:${c.actor}`, reason, now: c.now, guard: { on: false } });
        return ok(`${call} is suspended: signed out everywhere, and can't sign in, recover or upload until restored. Standings are unchanged.`, {
          callsign: call,
          status: 'suspended',
        });
      }
      if (p.status === 'deleted') return refused(`${call} was deleted; restore it with: recovery issue ${call} --reason "<why>"`);
      if (p.status !== 'suspended') return refused(`${call} isn't suspended.`);
      await restoreAccount(c.db, { callsign: call, actor: `organiser:${c.actor}`, reason, now: c.now, guard: { on: false } });
      return ok(`${call} is active again.`, { callsign: call, status: 'active' });
    }
    case 'delete': {
      const call = callsignOf(a.positional[0], 'usage: entrants delete <CALL> --confirm <CALL> --reason "<why>"');
      const reason = reasonOf(a);
      if ((flag(a, 'confirm') ?? '').toUpperCase() !== call) throw new UsageError(`Deleting ${call} needs --confirm ${call}.`);
      const p = await mustPlayer(c, call);
      if (p.status === 'deleted') return refused(`${call} is already deleted.`);
      // 038: the shared service (the site's Accounts page uses it too); no organiser guard here.
      await deleteAccountAsOrganiser(c.db, { callsign: call, actor: `organiser:${c.actor}`, reason, now: c.now, guard: { on: false } });
      return ok(`${call} is deleted. The callsign stays reserved; restore it with recovery issue.`, { callsign: call, status: 'deleted' });
    }
    default:
      throw new UsageError('entrants commands: list, show <CALL>, suspend <CALL>, restore <CALL>, delete <CALL>');
  }
}

// ── recovery ─────────────────────────────────────────────────────────────────────────────────

async function recovery(c: CommandContext, cmd: string | undefined, a: Args): Promise<CommandResult> {
  if (cmd !== 'issue') throw new UsageError('recovery commands: issue <CALL> --reason "<why>"');
  const call = callsignOf(a.positional[0], 'usage: recovery issue <CALL> --reason "<why>"');
  const reason = reasonOf(a);
  const p = await mustPlayer(c, call);
  if (p.status === 'suspended') return refused(`${call} is suspended. Restore the account first: entrants restore ${call} --reason "<why>"`);
  // 024: the same service as the site's organiser page.
  const issued = await issueRecovery(c.db, { callsign: call, actor: c.actor, reason, now: c.now });
  const restoring = issued.restored;
  return ok(
    [
      restoring ? `${call} was deleted and is restored.` : null,
      `Recovery code for ${call} (shown once; valid until ${fmt(issued.expiresAt)}):`,
      '',
      `  ${issued.code}`,
      '',
      `Give it to ${call} by the club's usual means. They redeem it at /recover with their callsign; it works once.`,
      'Any earlier unused code is cancelled, and every session of this account has ended.',
    ]
      .filter((x) => x !== null)
      .join('\n'),
    { callsign: call, code: issued.code, expiresAt: issued.expiresAt, restored: restoring },
  );
}

// ── aliases ──────────────────────────────────────────────────────────────────────────────────

async function aliases(c: CommandContext, cmd: string | undefined, a: Args): Promise<CommandResult> {
  const organiser = c.actor;
  switch (cmd) {
    case 'pending': {
      const rows = await c.db
        .prepare(
          "SELECT r.id, p.callsign AS entrant, r.callsign, r.requested_at FROM alias_requests r JOIN players p ON p.id = r.player_id WHERE r.status = 'requested' ORDER BY r.requested_at, r.id",
        )
        .all<{ id: number; entrant: string; callsign: string; requested_at: number }>();
      return ok(
        rows.results.length
          ? table(
              ['ID', 'ENTRANT', 'ALIAS', 'REQUESTED'],
              rows.results.map((r) => [r.id, r.entrant, r.callsign, fmt(r.requested_at)]),
            )
          : 'No alias requests are waiting.',
        rows.results,
      );
    }
    case 'approve':
    case 'reject': {
      const id = Number(a.positional[0]);
      if (!Number.isInteger(id) || id <= 0) throw new UsageError(`usage: aliases ${cmd} <request-id> --reason "<why>"`);
      const reason = reasonOf(a);
      if (cmd === 'approve') {
        const r = await approveAliasRequest(c.db, { id, organiser, reason, now: c.now });
        return ok(`${r.callsign} is now an approved alias; affected open entries will be re-scored.`, r);
      }
      const call = await rejectAliasRequest(c.db, { id, organiser, reason, now: c.now });
      return ok(`The request for ${call} is rejected.`, { id, callsign: call });
    }
    case 'add': {
      const call = callsignOf(a.positional[0], 'usage: aliases add <CALL> <ALIAS> --reason "<why>"');
      if (!a.positional[1]) throw new UsageError('usage: aliases add <CALL> <ALIAS> --reason "<why>"');
      const reason = reasonOf(a);
      const p = await mustPlayer(c, call);
      const alias = await addAlias(c.db, { playerId: p.id, alias: a.positional[1], organiser, reason, now: c.now });
      return ok(`${alias} is now an approved alias of ${call}.`, { callsign: call, alias });
    }
    case 'revoke': {
      if (!a.positional[0]) throw new UsageError('usage: aliases revoke <ALIAS> --reason "<why>"');
      const reason = reasonOf(a);
      const r = await revokeAlias(c.db, { alias: a.positional[0], organiser, reason, now: c.now });
      return ok(`${r.callsign} is no longer an alias of ${r.holder}; it can be registered again.`, r);
    }
    case 'primary': {
      // 040 (contracts/cli.md): the same switch as the organiser's account page; no 24-hour rule.
      const usage = 'usage: aliases primary <ACCOUNT> <CALLSIGN> --reason "<why>"';
      const account = callsignOf(a.positional[0], usage);
      if (!a.positional[1]) throw new UsageError(usage);
      const reason = reasonOf(a);
      const found = await resolveAccount(c.db, account);
      if (!found || found.status === 'deleted') throw new UsageError(`No entrant ${account} is registered.`);
      try {
        const r = await switchPrimary(c.db, { playerId: found.id, to: a.positional[1], actor: `organiser:${organiser}`, reason, now: c.now, by: 'organiser' });
        return ok(
          `${r.from} -> ${r.to}: main callsign switched. ${r.from} is now another callsign.\nRe-scoring queued in ${r.contests} contest${r.contests === 1 ? '' : 's'}.`,
          r,
        );
      } catch (e) {
        // Asking for the wrong thing is a usage error; the account changing under us is a refusal.
        if (e instanceof HttpError && e.code !== 'PRIMARY_CHANGED') throw new UsageError(e.message);
        throw e;
      }
    }
    default:
      throw new UsageError('aliases commands: pending, approve <id>, reject <id>, add <CALL> <ALIAS>, revoke <ALIAS>, primary <ACCOUNT> <CALLSIGN>');
  }
}

// ── avatars (027 contracts/cli.md) ───────────────────────────────────────────────────────────

const AVATARS_USAGE = 'avatars commands: pending, approve <id> [--reason "<why>"], reject <id> --reason "<why>", remove <CALL> --reason "<why>"';

async function avatars(c: CommandContext, cmd: string | undefined, a: Args): Promise<CommandResult> {
  const actor = `organiser:${c.actor}`;
  const idOf = () => {
    const id = Number(a.positional[0]);
    if (!Number.isInteger(id) || id <= 0) throw new UsageError(AVATARS_USAGE);
    return id;
  };
  switch (cmd) {
    case 'pending': {
      const rows = (
        await c.db
          .prepare(
            `SELECT a.id, p.callsign, a.submitted_at, a.type, length(a.large) AS large, length(a.small) AS small
               FROM avatars a JOIN players p ON p.id = a.player_id WHERE a.state = 'waiting' ORDER BY a.submitted_at, a.id`,
          )
          .all<{ id: number; callsign: string; submitted_at: number; type: string; large: number; small: number }>()
      ).results;
      return ok(
        rows.length
          ? `${table(
              ['ID', 'ENTRANT', 'SENT', 'TYPE', 'BYTES (LARGE / SMALL)'],
              rows.map((r) => [r.id, r.callsign, fmt(r.submitted_at), r.type, `${r.large} / ${r.small}`]),
            )}\n\nThe command line can't show a picture: look at each photo on the organiser page (/organiser#avatars) before approving it.`
          : 'No photos are waiting.',
        rows.map((r) => ({ id: r.id, callsign: r.callsign, submittedAt: r.submitted_at, type: r.type, bytes: { large: r.large, small: r.small } })),
      );
    }
    case 'approve': {
      const id = idOf();
      const given = (flag(a, 'reason') ?? '').trim();
      const reason = given ? reasonOf(a) : null;
      const sha = await c.db.prepare("SELECT sha256 FROM avatars WHERE id = ?1 AND state = 'waiting'").bind(id).first<{ sha256: string }>();
      const r = await approveAvatar(c.db, { id, actor, reason, now: c.now });
      return ok(`${r.callsign}'s photo is approved (version ${r.version}, SHA-256 ${sha?.sha256 ?? '?'}).`, { ...r, sha256: sha?.sha256 ?? null });
    }
    case 'reject': {
      const id = idOf();
      const reason = reasonOf(a);
      const r = await rejectAvatar(c.db, { id, actor, reason, now: c.now });
      return ok(`${r.callsign}'s photo is rejected; they'll see the reason on their account page.`, r);
    }
    case 'remove': {
      const call = callsignOf(a.positional[0], 'usage: avatars remove <CALL> --reason "<why>"');
      const reason = reasonOf(a);
      const p = await mustPlayer(c, call);
      await removeAvatar(c.db, { playerId: p.id, now: c.now, actor, organiserReason: reason });
      return ok(`${call}'s photo is removed; they'll see the reason on their account page.`, { callsign: call });
    }
    default:
      throw new UsageError(AVATARS_USAGE);
  }
}

// ── entries ──────────────────────────────────────────────────────────────────────────────────

async function entries(c: CommandContext, cmd: string | undefined, a: Args): Promise<CommandResult> {
  const [contestId, callInput, extra] = a.positional;
  const usage = (rest: string) => new UsageError(`usage: entries ${cmd} <contest> <CALL>${rest} --reason "<why>"`);
  if (!['set-group', 'set-declaration', 'withdraw', 'restore', 'add'].includes(cmd ?? ''))
    throw new UsageError('entries commands: set-group, set-declaration, withdraw, restore, add');
  if (!contestId || !callInput) throw usage(cmd === 'set-group' ? ' <GROUP>' : cmd === 'set-declaration' ? ' <id>=<value>' : '');
  const call = callsignOf(callInput, 'usage: entries …');
  const reason = reasonOf(a);
  const p = await mustPlayer(c, call);
  const entrant = { playerId: p.id, callsign: call };
  const actor: EntryActor = { kind: 'organiser', name: c.actor };
  const privateReason = flag(a, 'private') === 'true';
  switch (cmd) {
    case 'set-group': {
      if (!extra) throw usage(' <GROUP>');
      const e = await setGroup(c.db, { contestId, entrant, organiser: c.actor, group: extra, reason, privateReason, now: c.now });
      return ok(`${call}'s group in ${contestId} is now ${e.group ?? 'none'}.`, e);
    }
    case 'set-declaration': {
      const m = /^([^=]+)=(.+)$/.exec(extra ?? '');
      if (!m) throw usage(' <id>=<value>');
      const r = await setDeclarations(c.db, { contestId, entrant, actor, declarations: { [m[1]!]: m[2]! }, now: c.now, reason });
      return ok(`${call}'s ${m[1]} in ${contestId} is now ${m[2]}.`, r.entry);
    }
    case 'withdraw': {
      const e = await withdraw(c.db, { contestId, entrant, actor, now: c.now, reason, privateReason });
      return ok(`${call} is withdrawn from ${contestId}.`, e);
    }
    case 'restore':
    case 'add': {
      const declarations: Record<string, string> = {};
      for (const d of a.flags.get('declare') ?? []) {
        const m = /^([^=]+)=(.+)$/.exec(d);
        if (!m) throw new UsageError('--declare takes <id>=<value>');
        declarations[m[1]!] = m[2]!;
      }
      const r = await enter(c.db, { contestId, entrant, actor, declarations, now: c.now, reason });
      if (!r.ok) return refused(r.rule);
      return ok(`${call} is ${r.entry.status === 'active' ? 'entered in' : 'entered (incomplete) in'} ${contestId}.`, r.entry);
    }
  }
  throw new UsageError('unreachable');
}

// ── registration, allowlist, settings ─────────────────────────────────────────────────────────

async function registration(c: CommandContext, cmd: string | undefined, a: Args): Promise<CommandResult> {
  if (cmd === 'show') {
    const s = await loadSettings(c.db);
    const n = (await c.db.prepare('SELECT COUNT(*) AS n FROM registration_allowlist').first<{ n: number }>())!.n;
    return ok(
      `Registration mode: ${s.registrationMode}\nAllowlist: ${n} callsign(s)\nClub name: ${s.clubName}\nHuman check site key: ${s.turnstileSiteKey ? 'set' : 'not set'}`,
      {
        mode: s.registrationMode,
        allowlist: n,
        clubName: s.clubName,
        turnstileSiteKey: !!s.turnstileSiteKey,
      },
    );
  }
  if (cmd === 'mode') {
    const mode = a.positional[0] as RegistrationMode | undefined;
    if (!mode || !REGISTRATION_MODES.includes(mode)) throw new UsageError(`usage: registration mode <${REGISTRATION_MODES.join('|')}> --reason "<why>"`);
    const reason = reasonOf(a);
    await c.db.batch([setSettingStmt(c.db, 'registrationMode', mode, c.now), audit(c, 'registration.mode', 'registration.mode', reason, { mode })]);
    return ok(`Registration mode is now ${mode}.`, { mode });
  }
  throw new UsageError('registration commands: show, mode <open|lists|allowlist|closed>');
}

async function allowlist(c: CommandContext, cmd: string | undefined, a: Args): Promise<CommandResult> {
  if (cmd !== 'add' && cmd !== 'remove') throw new UsageError('allowlist commands: add <CALL>… [--note …], remove <CALL>…');
  if (a.positional.length === 0) throw new UsageError(`usage: allowlist ${cmd} <CALL>… --reason "<why>"`);
  if (a.positional.length > 100) throw new UsageError('At most 100 callsigns per command.');
  const reason = reasonOf(a);
  const calls = a.positional.map((x) => callsignOf(x, 'usage: allowlist …'));
  const note = flag(a, 'note')?.slice(0, 200) ?? null;
  const stmts =
    cmd === 'add'
      ? calls.map((x) =>
          c.db
            .prepare('INSERT INTO registration_allowlist (callsign, note, created_at) VALUES (?1, ?2, ?3) ON CONFLICT (callsign) DO UPDATE SET note = ?2')
            .bind(x, note, c.now),
        )
      : calls.map((x) => c.db.prepare('DELETE FROM registration_allowlist WHERE callsign = ?1').bind(x));
  await c.db.batch([...stmts, ...calls.map((x) => audit(c, `allowlist.${cmd}`, x, reason))]);
  return ok(`${cmd === 'add' ? 'Added to' : 'Removed from'} the allowlist: ${calls.join(', ')}`, { callsigns: calls });
}

const SETTINGS_USAGE =
  'settings commands: club-name "<name>", club-url <url>|--clear, logo set <file>|clear|show, invite <email|url>|--clear, source-url <url>|--clear, analytics <site token>|--clear, quiet-days [<7–365>], notice set|show|clear';

/** An address setting (021): set after its check, or cleared with --clear; both audited. */
async function addressSetting(
  c: CommandContext,
  a: Args,
  o: { command: string; key: 'clubUrl' | 'clubInvite' | 'sourceUrl' | 'analyticsToken'; stored: string; what: string; check: (v: string) => string | null },
): Promise<CommandResult> {
  const reason = reasonOf(a);
  if (flag(a, 'clear')) {
    await c.db.batch([clearSettingStmt(c.db, o.key), audit(c, `settings.${o.command}-clear`, o.stored, reason)]);
    return ok(`The ${o.what} is cleared.`, { [o.key]: null });
  }
  const value = (a.positional[0] ?? '').trim();
  if (!value) throw new UsageError(`usage: settings ${o.command} <value>|--clear --reason "<why>"`);
  const problem = o.check(value);
  if (problem) return refused(problem);
  await c.db.batch([setSettingStmt(c.db, o.key, value, c.now), audit(c, `settings.${o.command}`, o.stored, reason, { value })]);
  return ok(`The ${o.what} is now ${value}.`, { [o.key]: value });
}

const urlProblem = (v: string) =>
  isValidClubUrl(v)
    ? null
    : `${v} isn't a usable address: it must start with http:// or https://, have a full host name, be at most 200 characters and hold no user name or password.`;

async function logoCommand(c: CommandContext, sub: string | undefined, a: Args): Promise<CommandResult> {
  if (sub === 'show') {
    const row = await c.db
      .prepare('SELECT value_json, updated_at FROM settings WHERE key = ?1')
      .bind(LOGO_KEY)
      .first<{ value_json: string; updated_at: number }>();
    if (!row) return ok('No logo set.', { logo: null });
    const check = parseLogoDataUri(JSON.parse(row.value_json));
    if (!check.ok) return ok(`A logo is stored but isn't usable (it ${check.reason}); the site shows the club name.`, { logo: { usable: false } });
    const kind = check.type.slice(6).toUpperCase();
    return ok(`${kind}, ${check.bytes.length.toLocaleString('en-GB')} bytes, set ${fmt(row.updated_at)}`, {
      logo: { type: check.type, bytes: check.bytes.length, setAt: row.updated_at },
    });
  }
  if (sub === 'clear') {
    const reason = reasonOf(a);
    await c.db.batch([clearSettingStmt(c.db, LOGO_KEY), audit(c, 'settings.logo-clear', LOGO_KEY, reason)]);
    return ok('The logo is cleared; the header shows the club name.', { logo: null });
  }
  if (sub === 'set') {
    const file = a.positional[0];
    if (!file) throw new UsageError('usage: settings logo set <file> --reason "<why>"');
    const reason = reasonOf(a);
    if (!c.readFile) throw new UsageError('settings logo set needs a file reader (run it from the command line).');
    let bytes: Uint8Array;
    try {
      bytes = c.readFile(file);
    } catch {
      return refused(`Can't read ${file}.`);
    }
    const check = checkLogoBytes(bytes);
    if (!check.ok) return refused(`${file} ${check.reason}.`);
    await c.db.batch([
      setRawSettingStmt(c.db, LOGO_KEY, logoDataUri(check.type, check.bytes), c.now),
      audit(c, 'settings.logo', LOGO_KEY, reason, { type: check.type, bytes: check.bytes.length }),
    ]);
    return ok(
      `The logo is set (${check.type.slice(6).toUpperCase()}, ${check.bytes.length.toLocaleString('en-GB')} bytes); the site shows it within a minute.`,
      { logo: { type: check.type, bytes: check.bytes.length } },
    );
  }
  throw new UsageError('settings logo commands: set <file>, clear, show');
}

const NOTICE_USAGE =
  'settings notice commands: set --title "<title>" --text "<text>" --url <url> [--link-text "<wording>"] [--until YYYY-MM-DD] --reason "<why>", show, clear --reason "<why>"';

/** 037 (contracts/commands.md): the notice as the home page shows it, one line each. */
function noticeBlock(n: HomeNotice): string {
  return [`  ${n.title} (On another site)`, `  ${n.text}`, `  ${n.linkText} → ${n.url}`, ...(n.until ? [`  until ${n.until} (UTC)`] : [])].join('\n');
}

/** 037: the home notice, pointing to a contest run on another site; set whole, shown, or cleared, each write audited. */
async function noticeCommand(c: CommandContext, sub: string | undefined, a: Args): Promise<CommandResult> {
  if (sub === 'show') {
    const row = await c.db.prepare('SELECT value_json FROM settings WHERE key = ?1').bind(NOTICE_KEY).first<{ value_json: string }>();
    if (!row) return ok('No notice set.', { notice: null, showing: false });
    let n: HomeNotice | null;
    try {
      n = parseNotice(JSON.parse(row.value_json));
    } catch {
      n = null;
    }
    if (!n) return ok("A notice is stored but isn't usable; the home page doesn't show it.", { notice: null, showing: false });
    if (!noticeShowing(n, c.now)) return ok(`Lapsed on ${n.until}; the home page doesn't show it.`, { notice: n, showing: false });
    return ok(`Showing:\n${noticeBlock(n)}`, { notice: n, showing: true });
  }
  if (sub === 'clear') {
    const reason = reasonOf(a);
    await c.db.batch([clearSettingStmt(c.db, NOTICE_KEY), audit(c, 'settings.notice-clear', NOTICE_KEY, reason)]);
    return ok('The notice is cleared; the home page no longer shows it.', { notice: null, showing: false });
  }
  if (sub === 'set') {
    const input = { title: flag(a, 'title'), text: flag(a, 'text'), url: flag(a, 'url'), linkText: flag(a, 'link-text'), until: flag(a, 'until') };
    if (input.title === undefined || input.text === undefined || input.url === undefined)
      throw new UsageError(
        'usage: settings notice set --title "<title>" --text "<text>" --url <url> [--link-text "<wording>"] [--until YYYY-MM-DD] --reason "<why>"',
      );
    const reason = reasonOf(a);
    const problem = noticeProblem(input);
    if (problem) return refused(problem);
    // Only the fields given, trimmed: setting again replaces the whole notice.
    const stored: Record<string, string> = {};
    for (const [k, v] of Object.entries(input)) if (v !== undefined) stored[k] = v.trim();
    const n = parseNotice(stored)!;
    await c.db.batch([setRawSettingStmt(c.db, NOTICE_KEY, stored, c.now), audit(c, 'settings.notice', NOTICE_KEY, reason, stored)]);
    const showing = noticeShowing(n, c.now);
    return ok(
      showing
        ? `The home page now shows a notice:\n${noticeBlock(n)}`
        : `The notice is stored:\n${noticeBlock(n)}\nThat day has passed, so the home page won't show it.`,
      { notice: n, showing },
    );
  }
  throw new UsageError(NOTICE_USAGE);
}

async function settings(c: CommandContext, cmd: string | undefined, a: Args): Promise<CommandResult> {
  if (cmd === 'club-name') {
    const name = (a.positional[0] ?? '').trim();
    if (!name || name.length > 80) throw new UsageError('usage: settings club-name "<name, up to 80 characters>" --reason "<why>"');
    const reason = reasonOf(a);
    await c.db.batch([setSettingStmt(c.db, 'clubName', name, c.now), audit(c, 'settings.club-name', 'club.name', reason, { name })]);
    return ok(`The site's header now shows "${name}".`, { clubName: name });
  }
  if (cmd === 'club-url') return addressSetting(c, a, { command: 'club-url', key: 'clubUrl', stored: 'club.url', what: "club's website", check: urlProblem });
  if (cmd === 'source-url')
    return addressSetting(c, a, { command: 'source-url', key: 'sourceUrl', stored: 'site.sourceUrl', what: 'source address', check: urlProblem });
  if (cmd === 'invite')
    return addressSetting(c, a, {
      command: 'invite',
      key: 'clubInvite',
      stored: 'club.invite',
      what: 'invitation contact',
      check: (v) => (parseInvite(v) ? null : `${v} isn't an email address or an http(s) address.`),
    });
  // 041: visit counting with Cloudflare Web Analytics; off until a site token is set.
  if (cmd === 'analytics')
    return addressSetting(c, a, {
      command: 'analytics',
      key: 'analyticsToken',
      stored: 'analytics.token',
      what: 'Web Analytics site token',
      check: (v) => (isAnalyticsToken(v) ? null : `${v} isn't a Web Analytics site token: it is 32 letters (a to f) and digits.`),
    });
  // 030 research R6: when a member counts as gone quiet on the Activity page.
  if (cmd === 'quiet-days') {
    const given = a.positional[0];
    if (given === undefined)
      return ok(`Members count as gone quiet after ${await loadQuietDays(c.db)} days without an upload.`, { quietDays: await loadQuietDays(c.db) });
    const days = parseQuietDays(Number(given));
    if (days === null || !/^\d+$/.test(given)) throw new UsageError(`usage: settings quiet-days <${QUIET_MIN}–${QUIET_MAX}> --reason "<why>"`);
    const reason = reasonOf(a);
    await c.db.batch(setQuietDaysStmts(c.db, days, { actor: `organiser:${c.actor}`, reason, now: c.now }));
    return ok(`Members now count as gone quiet after ${days} days without an upload.`, { quietDays: days });
  }
  if (cmd === 'logo') {
    const [sub, ...rest] = a.positional;
    return logoCommand(c, sub, { ...a, positional: rest });
  }
  if (cmd === 'notice') {
    const [sub, ...rest] = a.positional;
    return noticeCommand(c, sub, { ...a, positional: rest });
  }
  throw new UsageError(SETTINGS_USAGE);
}

/** Runs one command. Usage errors give code 2; refusals give code 1. */
export async function runCommand(c: CommandContext, argv: readonly string[]): Promise<CommandResult> {
  try {
    const [group, cmd, ...rest] = argv;
    const a = parseArgs(rest);
    switch (group) {
      case 'entrants':
        return await entrants(c, cmd, a);
      case 'recovery':
        return await recovery(c, cmd, a);
      case 'aliases':
        return await aliases(c, cmd, a);
      case 'avatars':
        return await avatars(c, cmd, a);
      case 'entries':
        return await entries(c, cmd, a);
      case 'registration':
        return await registration(c, cmd, a);
      case 'allowlist':
        return await allowlist(c, cmd, a);
      case 'settings':
        return await settings(c, cmd, a);
      default:
        throw new UsageError(
          'usage: npm run entrants -- <entrants | recovery | aliases | avatars | entries | registration | allowlist | settings> <command> [options]   (see specs/004-entrants-and-entry/contracts/cli.md)',
        );
    }
  } catch (e) {
    if (e instanceof UsageError) return { code: 2, text: e.message, json: { error: e.message } };
    if (e instanceof HttpError) return refused(e.message, { error: e.message, code: e.code });
    throw e;
  }
}
