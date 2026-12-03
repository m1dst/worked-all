/**
 * The organiser's reference-data commands (contracts/cli.md; FR-040–FR-042). Runtime-neutral:
 * everything runs over the D1 store, and file reads and network fetches are injected, so the same
 * code runs in the CLI (Node, via radio-kit's `openD1`), in the Worker tests (Miniflare D1) and,
 * later, in feature 008's admin tool. Every write records an audit entry.
 */
import { diffCountryFiles, type CompiledCountryTable, type CountryFileDiff } from '@sdarc/radio-kit/dxcc';
import { RefdataError, SHIPPED_LISTS, shippedSnapshot, snapshotAt, uploadsCloseAt } from '@worked-all/refdata';
import { rulesHash, validateContest } from '@worked-all/rules-engine';
import { getContest, putContestStmt, refdataStatus, type ContestStatus } from '../../apps/worker/src/contests/store.js';
import { seedStatement } from '../../apps/worker/src/contests/seed.js';
import { registerContest } from '../../apps/worker/src/refdata/contest-policy.js';
import { auditStmt } from '../../apps/worker/src/refdata/audit.js';
import { listMembersAt, listSizes } from '../../apps/worker/src/refdata/contest-policy.js';
import { runAllStages, DEFAULT_COUNTRY_FILE_URL } from '../../apps/worker/src/refdata/country-stages.js';
import type { RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { importList } from '../../apps/worker/src/refdata/invited.js';
import { addOverride, removeOverride, withdrawOverride } from '../../apps/worker/src/refdata/lists.js';
import { confirmSync, syncFromText, syncFromUrl } from '../../apps/worker/src/refdata/sync-job.js';
import { countryWhy, membersWhy } from './why.js';

export interface CommandContext {
  store: RefStore;
  now: number;
  /** Organiser identity recorded in the audit trail. */
  actor: string;
  fetch: typeof fetch;
  readFile: (path: string) => Promise<string>;
  /** Membership sheet settings for `members sync` (the Worker's secrets aren't readable from here). */
  membersCsvUrl?: string;
  membersCsvColumn?: string;
  countryFileUrl?: string;
}

export interface CommandResult {
  /** 0 success, 1 refused or failed, 2 usage error. */
  code: 0 | 1 | 2;
  text: string;
  json: unknown;
}

export class UsageError extends Error {}

interface Args {
  positional: string[];
  flags: Map<string, string[]>;
}

/** Splits `--name value` flags (repeatable) from positional arguments; `--json` and `--yes` take no value. */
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
    const boolean = name === 'json' || name === 'yes';
    const value = boolean ? 'true' : argv[++i];
    if (value === undefined) throw new UsageError(`--${name} needs a value`);
    flags.set(name, [...(flags.get(name) ?? []), value]);
  }
  return { positional, flags };
}

const flag = (a: Args, name: string) => a.flags.get(name)?.at(-1);

/** `YYYY-MM-DD` (UTC midnight) or an ISO time, to Unix seconds. */
export function parseDate(s: string): number {
  const t = /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00Z`) : Date.parse(s);
  if (!Number.isFinite(t)) throw new UsageError(`Not a date: "${s}" (use YYYY-MM-DD or an ISO time)`);
  return Math.floor(t / 1000);
}

export const fmtDate = (t: number) => (t <= 0 ? 'start of history' : new Date(t * 1000).toISOString().slice(0, 10));
export const fmtTime = (t: number) => new Date(t * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

function reasonOf(a: Args): string {
  const r = flag(a, 'reason')?.trim();
  if (!r) throw new UsageError('This command needs --reason "<why>" (it is recorded in the audit trail).');
  return r;
}

/** A plain text table (en-GB output; contracts/cli.md). */
export function table(head: string[], rows: (string | number)[][]): string {
  const cells = [head, ...rows.map((r) => r.map(String))];
  const widths = head.map((_, i) => Math.max(...cells.map((r) => (r[i] ?? '').length)));
  const line = (r: string[]) =>
    r
      .map((c, i) => c.padEnd(widths[i]!))
      .join('  ')
      .trimEnd();
  return [line(cells[0]!), line(widths.map((w) => '-'.repeat(w))), ...cells.slice(1).map(line)].join('\n');
}

const ok = (text: string, json: unknown): CommandResult => ({ code: 0, text, json });
const refused = (text: string, json: unknown = { error: text }): CommandResult => ({ code: 1, text, json });

function describeDiff(d: CountryFileDiff): string {
  if (d.from === null)
    return `First country file ${d.to}: ${d.entitiesAdded.length} entities, ${d.prefixesAdded.length} prefixes, ${d.exactAdded.length} exact calls.`;
  const lines = [`Country file ${d.from ?? '(none)'} → ${d.to ?? '(none)'}`];
  const list = (label: string, xs: string[]) =>
    xs.length && lines.push(`  ${label} (${xs.length}): ${xs.slice(0, 20).join(', ')}${xs.length > 20 ? ', …' : ''}`);
  list(
    'Entities added',
    d.entitiesAdded.map((e) => `${e.name} (${e.primaryPrefix})`),
  );
  list(
    'Entities removed',
    d.entitiesRemoved.map((e) => `${e.name} (${e.primaryPrefix})`),
  );
  list(
    'Entities changed',
    d.entitiesChanged.map(
      (e) =>
        `${e.name}: ${Object.entries(e.changes)
          .map(([k, v]) => `${k} ${String(v!.from)}→${String(v!.to)}`)
          .join(', ')}`,
    ),
  );
  list('Prefixes added', d.prefixesAdded);
  list('Prefixes removed', d.prefixesRemoved);
  list('Prefixes changed', d.prefixesChanged);
  list('Exact calls added', d.exactAdded);
  list('Exact calls removed', d.exactRemoved);
  list('Exact calls changed', d.exactChanged);
  list(
    'Continent changes',
    d.continentMoves.map((m) => `${m.match} ${m.fromContinent ?? '—'}→${m.toContinent ?? '—'}`),
  );
  if (lines.length === 1) lines.push('  No changes.');
  return lines.join('\n');
}

// ── status ───────────────────────────────────────────────────────────────────────────────────

async function status(c: CommandContext): Promise<CommandResult> {
  const s = c.store;
  const latest = await s.latestVersion();
  const staging = await s.getStaging();
  const jobs = await s.jobStates();
  const check = jobs.get('country-check');
  const refusals = await s.listRefusals(5);
  const sizes = await listSizes(s);
  const lists = await Promise.all(
    (await s.listLists()).map(async (l) => {
      const run = (await s.syncRuns(l.name, 1))[0];
      return {
        name: l.name,
        kind: l.kind,
        revision: l.revision,
        size: sizes[l.name] ?? 0,
        lastSync: run ? { at: run.startedAt, status: run.status, added: run.added, removed: run.removed, rejected: run.rejected } : null,
      };
    }),
  );
  const shipped = Object.values(SHIPPED_LISTS).map((l) => ({ name: l.name, version: l.version, entries: l.entries.length, source: l.source }));
  const pending = (await s.rescoreRequests({ pendingOnly: true })).length;
  const json = {
    country: {
      version: latest?.id ?? null,
      retrievedAt: latest?.retrievedAt ?? null,
      staging: staging?.stage ?? null,
      lastCheck: check?.lastRunAt ?? null,
      lastCheckStatus: check?.lastStatus ?? null,
      refusals,
    },
    lists,
    shipped,
    pendingRescoreRequests: pending,
  };
  const text = [
    `Country file: ${latest ? `${latest.id} (retrieved ${fmtTime(latest.retrievedAt)})` : 'none yet'}${staging ? `; update in progress (${staging.marker}, stage ${staging.stage})` : ''}`,
    `Last check: ${check?.lastRunAt ? `${fmtTime(check.lastRunAt)}, ${check.lastStatus}` : 'never'}`,
    refusals.length
      ? `Recent refusals:\n${table(
          ['When', 'Reason', 'Version seen', 'Detail'],
          refusals.map((r) => [fmtTime(r.at), r.reason, r.seenMarker ?? '', r.detail]),
        )}`
      : 'Recent refusals: none',
    '',
    table(
      ['List', 'Kind', 'Revision', 'Size', 'Last sync'],
      lists.map((l) => [
        l.name,
        l.kind,
        `${l.name}@${l.revision}`,
        l.size,
        l.lastSync ? `${fmtTime(l.lastSync.at)} ${l.lastSync.status} (+${l.lastSync.added} −${l.lastSync.removed}, ${l.lastSync.rejected} rejected)` : 'never',
      ]),
    ),
    '',
    table(
      ['Shipped list', 'Version', 'Entries', 'Source'],
      shipped.map((l) => [l.name, `${l.name}@${l.version}`, l.entries, l.source]),
    ),
    '',
    `Rescore requests waiting: ${pending}`,
  ].join('\n');
  return ok(text, json);
}

// ── country ──────────────────────────────────────────────────────────────────────────────────

async function countryRun(
  c: CommandContext,
  input: { text?: string; sourceUrl?: string; action: 'country.check' | 'country.import'; target: string },
): Promise<CommandResult> {
  const steps = await runAllStages({
    store: c.store,
    now: c.now,
    fetch: c.fetch,
    cursor: null,
    ...(c.countryFileUrl ? { url: c.countryFileUrl } : {}),
    ...(input.text !== undefined ? { text: input.text, sourceUrl: input.sourceUrl! } : {}),
  });
  const outcome = steps.at(-1)!.outcome;
  await c.store.batch([auditStmt(c.store, { at: c.now, actor: c.actor, action: input.action, target: input.target, detail: { outcome } })]);
  const latest = await c.store.latestVersion();
  if (outcome === 'applied') {
    const summary = latest?.summaryJson ? (JSON.parse(latest.summaryJson) as CountryFileDiff) : null;
    return ok(`Accepted country file ${latest!.id}.\n${summary ? describeDiff(summary) : ''}`.trim(), { outcome, version: latest!.id, summary });
  }
  if (outcome === 'not-modified') return ok('The published file hasn’t changed since the last check.', { outcome });
  const [r] = await c.store.listRefusals(1);
  return refused(`Refused: ${r?.reason ?? outcome}${r?.detail ? ` (${r.detail})` : ''}. The version in force is still ${latest?.id ?? 'none'}.`, {
    outcome,
    refusal: r ?? null,
  });
}

async function country(c: CommandContext, cmd: string | undefined, a: Args): Promise<CommandResult> {
  const s = c.store;
  switch (cmd) {
    case 'check':
      return countryRun(c, { action: 'country.check', target: c.countryFileUrl ? 'country' : DEFAULT_COUNTRY_FILE_URL });
    case 'import': {
      const file = a.positional[0];
      if (!file) throw new UsageError('usage: country import <file>');
      const name = file.replace(/^.*[\\/]/, '');
      return countryRun(c, { text: await c.readFile(file), sourceUrl: `import:${name}`, action: 'country.import', target: `import:${name}` });
    }
    case 'versions': {
      const versions = await s.listVersions();
      const used = new Map<string, string[]>();
      for (const p of await s.policies()) {
        const ids = new Set([
          ...(await s.applied(p.contestId)).filter((x) => x.kind === 'country').map((x) => x.version),
          ...(p.pinnedVersion ? [p.pinnedVersion] : []),
        ]);
        for (const id of ids) used.set(id, [...(used.get(id) ?? []), p.contestId]);
      }
      const rows = versions.map((v) => ({
        id: v.id,
        retrieved: v.retrievedAt,
        source: v.sourceUrl,
        entities: v.entityCount,
        prefixes: v.prefixCount,
        exactCalls: v.exactCount,
        usedBy: used.get(v.id) ?? [],
      }));
      return ok(
        table(
          ['Version', 'Retrieved', 'Entities', 'Prefixes', 'Exact calls', 'Used by'],
          rows.map((r) => [r.id, fmtTime(r.retrieved), r.entities, r.prefixes, r.exactCalls, r.usedBy.join(', ') || '—']),
        ),
        rows,
      );
    }
    case 'diff': {
      const [x, y] = a.positional;
      if (!x || !y) throw new UsageError('usage: country diff <version> <version>');
      const [va, vb] = await Promise.all([s.getVersion(x, { compiled: true }), s.getVersion(y, { compiled: true })]);
      if (!va || !vb) return refused(`No stored country file ${!va ? x : y}. See: country versions`);
      const d =
        vb.previousId === va.id && vb.summaryJson
          ? (JSON.parse(vb.summaryJson) as CountryFileDiff)
          : diffCountryFiles(JSON.parse(va.compiledJson!) as CompiledCountryTable, JSON.parse(vb.compiledJson!) as CompiledCountryTable);
      return ok(describeDiff(d), d);
    }
    case 'why': {
      const call = a.positional[0];
      if (!call) throw new UsageError('usage: country why <call> [--version <v>] [--version <v>]');
      const r = await countryWhy(s, call, a.flags.get('version') ?? []);
      return r.ok ? ok(r.text, r.json) : refused(r.text, r.json);
    }
    default:
      throw new UsageError('country commands: check, import <file>, versions, diff <a> <b>, why <call>');
  }
}

// ── members ──────────────────────────────────────────────────────────────────────────────────

async function members(c: CommandContext, cmd: string | undefined, a: Args): Promise<CommandResult> {
  switch (cmd) {
    case 'sync': {
      const file = flag(a, 'file');
      const column = flag(a, 'column') ?? c.membersCsvColumn ?? 'Callsign';
      const url = flag(a, 'url') ?? c.membersCsvUrl;
      if (!file && !url)
        throw new UsageError('members sync needs the sheet: --file <downloaded.csv>, or --url <published CSV> (or MEMBERS_CSV_URL in the environment).');
      const r = file
        ? await syncFromText(c.store, { list: 'members', source: 'members-csv' }, { text: await c.readFile(file), column, now: c.now })
        : await syncFromUrl(c.store, { list: 'members', source: 'members-csv' }, { url: url!, column, now: c.now, fetch: c.fetch });
      const run = (await c.store.getSyncRun(r.runId))!;
      const report = run.reportJson
        ? (JSON.parse(run.reportJson) as {
            rejected: { row: number; value: string; reason: string }[];
            normalised: { row: number; from: string; to: string }[];
          })
        : null;
      const lines = [
        `Sync run ${run.id}: ${run.status}${run.reason ? ` (${run.reason})` : ''}. Rows read ${run.rowsRead}; added ${run.added}, removed ${run.removed}, unchanged ${run.unchanged}, rejected ${run.rejected}, normalised ${run.normalised}.`,
      ];
      for (const x of report?.rejected.filter((x) => x.reason !== 'empty') ?? []) lines.push(`  row ${x.row}: "${x.value}" is not a valid callsign`);
      for (const x of report?.normalised ?? []) lines.push(`  row ${x.row}: ${x.from} stored as ${x.to}`);
      if (run.status === 'held') lines.push(`Nothing was changed. If this is right, run: members confirm ${run.id} --reason "<why>"`);
      return { code: run.status === 'failed' ? 1 : 0, text: lines.join('\n'), json: { run, report } };
    }
    case 'confirm': {
      const id = Number(a.positional[0]);
      if (!Number.isInteger(id)) throw new UsageError('usage: members confirm <run> --reason "<why>"');
      const rev = await confirmSync(c.store, { runId: id, actor: c.actor, reason: reasonOf(a), now: c.now });
      return ok(`Applied held sync run ${id}${rev !== null ? `: members@${rev}` : ' (no changes)'}.`, { runId: id, revision: rev });
    }
    case 'why': {
      const call = a.positional[0];
      if (!call) throw new UsageError('usage: members why <call> [--at <date>]');
      const r = await membersWhy(c.store, call, flag(a, 'at') ? parseDate(flag(a, 'at')!) : c.now, flag(a, 'list') ?? 'members');
      return r.ok ? ok(r.text, r.json) : refused(r.text, r.json);
    }
    default:
      throw new UsageError('members commands: sync, confirm <run>, why <call>');
  }
}

// ── list ─────────────────────────────────────────────────────────────────────────────────────

async function list(c: CommandContext, cmd: string | undefined, a: Args): Promise<CommandResult> {
  const name = a.positional[0];
  const need = (usage: string) => {
    if (!name) throw new UsageError(`usage: list ${usage}`);
    return name;
  };
  switch (cmd) {
    case 'show': {
      const l = need('show <name> [--at <date>]');
      const at = flag(a, 'at') ? parseDate(flag(a, 'at')!) : c.now;
      const entries = await listMembersAt(c.store, l, at);
      return ok(
        `${l} at ${fmtDate(at)}: ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}\n${table(
          ['Value', 'Group'],
          entries.map((e) => [e.value, e.group ?? '']),
        )}`,
        entries,
      );
    }
    case 'add':
    case 'remove': {
      const l = need(`${cmd} <name> <call> [--group G] [--from <date>] --reason "<why>"`);
      const call = a.positional[1];
      if (!call) throw new UsageError(`usage: list ${cmd} <name> <call> --reason "<why>"`);
      const input = {
        list: l,
        call,
        reason: reasonOf(a),
        author: c.actor,
        now: c.now,
        ...(flag(a, 'group') ? { group: flag(a, 'group')! } : {}),
        ...(flag(a, 'from') ? { from: parseDate(flag(a, 'from')!) } : {}),
      };
      const r = cmd === 'add' ? await addOverride(c.store, input) : await removeOverride(c.store, input);
      return ok(
        `${cmd === 'add' ? 'Added' : 'Removed'} ${r.value} ${cmd === 'add' ? 'to' : 'from'} ${l} (override ${r.id})${r.revision !== null ? `: ${l}@${r.revision}` : '; no change to membership'}. It stays in force across syncs until withdrawn.`,
        r,
      );
    }
    case 'withdraw': {
      const id = Number(a.positional[0]);
      if (!Number.isInteger(id)) throw new UsageError('usage: list withdraw <override-id> --reason "<why>"');
      await withdrawOverride(c.store, { id, reason: reasonOf(a), author: c.actor, now: c.now });
      return ok(`Withdrew override ${id}. The next sync (or import) decides that callsign's membership.`, { id });
    }
    case 'overrides': {
      const l = need('overrides <name>');
      const rows = await c.store.overrides(l);
      return ok(
        table(
          ['Id', 'Callsign', 'Group', 'Action', 'From', 'Reason', 'By', 'Withdrawn'],
          rows.map((o) => [o.id, o.value, o.grp, o.action, fmtDate(o.effectiveFrom), o.reason, o.author, o.withdrawnAt ? fmtTime(o.withdrawnAt) : '']),
        ),
        rows,
      );
    }
    case 'import': {
      const l = need('import <name> --group G <file> --reason "<why>"');
      const file = a.positional[1];
      const group = flag(a, 'group');
      if (!file || !group) throw new UsageError('usage: list import <name> --group G <file> --reason "<why>"');
      const r = await importList(c.store, {
        list: l,
        group,
        text: await c.readFile(file),
        reason: reasonOf(a),
        author: c.actor,
        now: c.now,
        ...(flag(a, 'column') ? { column: flag(a, 'column')! } : {}),
      });
      const run = (await c.store.getSyncRun(r.runId))!;
      const text = `Import run ${run.id} for ${group.toUpperCase()}: ${run.status}${run.reason ? ` (${run.reason})` : ''}; added ${run.added}, removed ${run.removed}, rejected ${run.rejected}.${run.status === 'held' ? ` Nothing was changed; to apply it: members confirm ${run.id} --reason "<why>"` : ''}`;
      return { code: run.status === 'failed' ? 1 : 0, text, json: run };
    }
    case 'diff': {
      const l = need('diff <name> <revA> <revB>');
      const [ra, rb] = [Number(a.positional[1]), Number(a.positional[2])];
      if (!Number.isInteger(ra) || !Number.isInteger(rb)) throw new UsageError('usage: list diff <name> <revA> <revB>');
      const snap = async (rev: number) => (SHIPPED_LISTS[l] ? shippedSnapshot(l, rev) : snapshotAt(l, await c.store.periods(l), rev));
      const current = (s: Awaited<ReturnType<typeof snap>>) =>
        new Set(s.entries.filter((e) => e.validTo === undefined).map((e) => (e.group ? `${e.value} (${e.group})` : e.value)));
      const [sa, sb] = [current(await snap(ra)), current(await snap(rb))];
      const added = [...sb].filter((x) => !sa.has(x)).sort();
      const removed = [...sa].filter((x) => !sb.has(x)).sort();
      return ok(
        `${l}@${ra} → ${l}@${rb}: ${added.length} added, ${removed.length} removed${added.length ? `\n  added: ${added.join(', ')}` : ''}${removed.length ? `\n  removed: ${removed.join(', ')}` : ''}`,
        { added, removed },
      );
    }
    default:
      throw new UsageError('list commands: show, add, remove, withdraw, overrides, import, diff');
  }
}

// ── contest ──────────────────────────────────────────────────────────────────────────────────

const REGISTER_STATUSES: readonly ContestStatus[] = ['draft', 'published', 'open', 'closed'];

/**
 * `contest register <rules.json> --status <s> --reason …` (004 research R7): validates the rules
 * document with the engine and writes the registry (`contests`) and 003's reference-data policy.
 * An open contest's rules can't change here: that is feature 007's audited amendment.
 */
async function registerFromFile(c: CommandContext, a: Args): Promise<CommandResult> {
  const [file] = a.positional;
  const status = flag(a, 'status') as ContestStatus | undefined;
  if (!file || !status) throw new UsageError('usage: contest register <rules.json> --status <draft|published|open|closed> --reason "<why>"');
  if (!REGISTER_STATUSES.includes(status)) throw new UsageError(`--status must be one of ${REGISTER_STATUSES.join(', ')} (later stages belong to feature 007).`);
  const reason = reasonOf(a);
  let doc: unknown;
  try {
    doc = JSON.parse(await c.readFile(file));
  } catch (e) {
    return refused(`Couldn't read ${file} as JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  const v = validateContest(doc);
  if (!v.ok) return refused(['The rules document has errors:', ...v.errors.map((i) => `  ${i.code} ${i.path}: ${i.message}`)].join('\n'), { errors: v.errors });
  const contest = v.contest;
  const hash = await rulesHash(contest);
  const db = c.store.db;
  const existing = await getContest(db, contest.id);
  // 007 (FR-003, FR-018): a contest in judging or final keeps its status and rules; judges use
  // `npm run results -- adjust` (or a correction once final).
  if (existing && (existing.row.status === 'judging' || existing.row.status === 'final'))
    return refused(`Contest ${contest.id} is ${existing.row.status}; it can't be registered again. Use npm run results -- adjust (or correct, once final).`);
  if (existing && existing.row.rules_hash !== hash && !['draft', 'published'].includes(existing.row.status))
    return refused(`Contest ${contest.id} is ${existing.row.status}; its rules can't be replaced here. Changing them is an audited rules amendment (feature 007).`);
  // 011 (ADR-0018): publishing a Bingo contest creates its seed and freezes the draw set, once.
  // A country-file draw set needs a country file: refuse before anything is written.
  const vs = contest.entity.validSet;
  if (status !== 'draft' && contest.bingo && vs && 'countryFile' in vs && !(await c.store.latestVersion()))
    return refused(`Contest ${contest.id}'s Bingo cards draw from the country file, and none is imported yet. Import one first: country import <file>`);
  let seed: D1PreparedStatement | null = null;
  await registerContest(c.store, { contest, status: refdataStatus(status), now: c.now });
  if (status !== 'draft' && contest.bingo)
    try {
      seed = await seedStatement(db, c.store, contest, c.now);
    } catch (e) {
      return refused(`Contest ${contest.id}'s Bingo cards can't be drawn yet: ${e instanceof Error ? e.message : String(e)}`);
    }
  await c.store.batch([
    putContestStmt(db, {
      id: contest.id,
      title: contest.title,
      status,
      rulesJson: JSON.stringify(contest),
      rulesHash: hash,
      startsAt: Date.parse(contest.period.start) / 1000,
      endsAt: Date.parse(contest.period.end) / 1000,
      uploadsCloseAt: uploadsCloseAt(contest),
      now: c.now,
    }),
    ...(seed ? [seed] : []),
    auditStmt(c.store, { at: c.now, actor: c.actor, action: 'contest.register', target: contest.id, reason, detail: { status, rulesHash: hash } }),
  ]);
  const warnings = v.warnings.map((w) => `  warning ${w.code} ${w.path}: ${w.message}`);
  return ok([`Registered ${contest.id} (${contest.title}) as ${status}.`, ...warnings].join('\n'), { id: contest.id, status, rulesHash: hash, warnings: v.warnings });
}

async function contest(c: CommandContext, cmd: string | undefined, a: Args): Promise<CommandResult> {
  if (cmd === 'register') return registerFromFile(c, a);
  if (cmd !== 'pin') throw new UsageError('contest commands: register <rules.json>, pin <id> <version>');
  const [id, version] = a.positional;
  if (!id || !version) throw new UsageError('usage: contest pin <id> <version> --reason "<why>"');
  const reason = reasonOf(a);
  const p = await c.store.getPolicy(id);
  if (!p) return refused(`No contest ${id} is registered.`);
  if (p.status !== 'draft')
    return refused(
      `Contest ${id} is ${p.status}; only a draft contest can be pinned here. Changing an open contest is an audited rules amendment (feature 007).`,
    );
  if (!(await c.store.getVersion(version))) return refused(`This installation doesn't hold country file ${version}. Import it first: country import <file>`);
  await c.store.batch([
    c.store.upsertPolicyStmt({ ...p, countryPolicy: 'pinned', pinnedVersion: version }),
    auditStmt(c.store, { at: c.now, actor: c.actor, action: 'contest.pin', target: id, reason, detail: { from: p.pinnedVersion, to: version } }),
  ]);
  return ok(`Contest ${id} is pinned to country file ${version}; later versions won't apply to it.`, { contestId: id, version });
}

/** Runs one command. Usage errors give code 2; refusals (RefdataError) give code 1. */
export async function runCommand(c: CommandContext, argv: readonly string[]): Promise<CommandResult> {
  try {
    const [group, cmd, ...rest] = argv;
    const a = parseArgs(rest);
    switch (group) {
      case 'status':
        return await status(c);
      case 'country':
        return await country(c, cmd, a);
      case 'members':
        return await members(c, cmd, a);
      case 'list':
        return await list(c, cmd, a);
      case 'contest':
        return await contest(c, cmd, a);
      default:
        throw new UsageError(
          'usage: npm run refdata -- <status | country | members | list | contest> <command> [options]   (see specs/003-reference-data/contracts/cli.md)',
        );
    }
  } catch (e) {
    if (e instanceof UsageError) return { code: 2, text: e.message, json: { error: e.message } };
    if (e instanceof RefdataError) return refused(e.message, { error: e.message, code: e.code });
    throw e;
  }
}
