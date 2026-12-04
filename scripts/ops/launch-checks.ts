/**
 * `npm run launch-check -- [--contest <id>] [--local] [--json] [--at <ISO>]` (013 US1; research R1;
 * contracts/cli.md). Read only: is an installation ready for the first day of a season? It reuses
 * doctor's account and site checks and admin status's reads, and adds the season's own conditions.
 * Each line is ✓, ! (warning), ✗ or ? (can't check); any blocking ✗ gives exit 1.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { WranglerRunner } from '@sdarc/radio-kit/ops';
import { parseArgs } from '../admin/args.js';
import { readOnlyDb } from '../admin/read-only.js';
import { clubSettings, listCounts, statusReport, type BackupSeen } from '../admin/status.js';
import { UsageError, type OpsContext } from './common.js';
import { accountChecks, type Check } from './doctor-checks.js';
import { readManifest, type Manifest } from './installation.js';

export type LaunchStatus = 'ok' | 'warn' | 'fail' | 'unknown';
export type LaunchSection = 'Site' | 'Cloudflare' | 'Season' | 'Safety' | 'GitHub';
export interface LaunchCondition {
  section: LaunchSection;
  name: string;
  status: LaunchStatus;
  blocking: boolean;
  detail: string;
  fix?: string;
}
export interface LaunchResult {
  target: string;
  contest: string;
  now: string;
  conditions: LaunchCondition[];
  blocking: number;
}

/** Read-only access to the repository's GitHub settings: names only, never values. */
export interface GhRunner {
  /** True when the folder has a GitHub `origin` remote. */
  hasRemote(): boolean;
  /** Actions secret names, or null when they can't be read (no gh, not signed in). */
  secretNames(): Promise<string[] | null>;
  /** Actions variable names, or null when they can't be read. */
  variableNames(): Promise<string[] | null>;
  /** 015: an Actions variable's value (variables aren't secret); null when unset, undefined when unreadable. */
  variableValue?(name: string): Promise<string | null | undefined>;
}

export interface LaunchDeps {
  gh?: GhRunner;
  /** Backup manifests in the backups folder. */
  backups(): BackupSeen[] | Promise<BackupSeen[]>;
}

export const DEFAULT_CONTEST = 'wae-2027';
export const BACKUP_RECENT_DAYS = 7;
export const COUNTRY_RECENT_DAYS = 30;
export const EXPECTED_SECRETS = ['RADIO_KIT_TOKEN', 'CLOUDFLARE_API_TOKEN'];
/** CLOUDFLARE_ACCOUNT_ID may be a variable or a secret (docs/CI.md). */
export const EXPECTED_VARIABLES = ['CLOUDFLARE_ACCOUNT_ID', 'WA_INSTALLATION_ID'];
const LOCAL_CONFIG = 'wrangler.dev.generated.jsonc';
const MARK: Record<LaunchStatus, string> = { ok: '✓', warn: '!', fail: '✗', unknown: '?' };
const SECTIONS: LaunchSection[] = ['Site', 'Cloudflare', 'Season', 'Safety', 'GitHub'];
const BOOLEANS = ['local', 'json'] as const;

/** Wrangler subcommands the launch check may run: all of them only read. */
const READ_COMMANDS = [['whoami'], ['d1', 'list'], ['d1', 'info'], ['d1', 'migrations', 'list'], ['secret', 'list']];

/** FR-002: a runner that refuses anything but the read subcommands, before running it. */
export function readOnlyRunner(run: WranglerRunner): WranglerRunner {
  return (args, opts) => {
    if (!READ_COMMANDS.some((cmd) => cmd.every((part, i) => args[i] === part)))
      throw new Error(`launch check: refused write command ${args.slice(0, 3).join(' ')}`);
    return run(args, opts);
  };
}

/** A database that throws on anything but a read. */
function guarded(db: D1Database): D1Database {
  return readOnlyDb(db).db;
}

interface ContestRow {
  id: string;
  status: string;
  starts_at: number;
  ends_at: number;
  uploads_close_at: number;
}

const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const when = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

/** The season's conditions, read from the installation's database. */
export async function seasonConditions(
  db: D1Database,
  now: number,
  contestId: string,
  backups: readonly BackupSeen[],
  environment: 'local' | 'remote',
): Promise<{ conditions: LaunchCondition[]; startsAt: number | null }> {
  const out: LaunchCondition[] = [];
  const add = (x: LaunchCondition) => void out.push(x);
  const env = environment === 'remote' ? ' --env remote' : '';
  const report = await statusReport(db, now, backups, environment);
  const lists = await listCounts(db, now);
  const club = await clubSettings(db);
  const contest = await db.prepare('SELECT id, status, starts_at, ends_at, uploads_close_at FROM contests WHERE id = ?1').bind(contestId).first<ContestRow>();

  // Country file.
  const cf = report.countryFile;
  if (!cf.version)
    add({
      section: 'Season',
      name: 'Country file',
      status: 'fail',
      blocking: true,
      detail: 'none imported',
      fix: `npm run refdata -- country check${env} (or country import <cty.dat>)`,
    });
  else if ((cf.ageDays ?? 0) > COUNTRY_RECENT_DAYS)
    add({
      section: 'Season',
      name: 'Country file',
      status: 'warn',
      blocking: false,
      detail: `${cf.appliedAt!.slice(0, 10)} (${cf.ageDays} days old; recent means ${COUNTRY_RECENT_DAYS})`,
      fix: `npm run refdata -- country check${env}`,
    });
  else add({ section: 'Season', name: 'Country file', status: 'ok', blocking: false, detail: `${cf.appliedAt!.slice(0, 10)} (${cf.ageDays} days old)` });

  // Lists.
  const needsMembers = club.registrationMode === 'lists';
  add(
    lists.members
      ? { section: 'Season', name: 'Members list', status: 'ok', blocking: false, detail: `${lists.members} entries` }
      : {
          section: 'Season',
          name: 'Members list',
          status: needsMembers ? 'fail' : 'warn',
          blocking: needsMembers,
          detail: `empty${needsMembers ? ' (registration is "lists")' : ''}`,
          fix: `npm run refdata -- members sync --file <members.csv>${env}`,
        },
  );
  add(
    lists.invited
      ? {
          section: 'Season',
          name: 'Invited list',
          status: 'ok',
          blocking: false,
          detail: `${lists.invited} entries${lists.invitedGroups.length ? ` (${lists.invitedGroups.join(', ')})` : ''}`,
        }
      : {
          section: 'Season',
          name: 'Invited list',
          status: 'warn',
          blocking: false,
          detail: '0 entries',
          fix: `npm run refdata -- list import invited --group <club> <file> --reason "…"${env}`,
        },
  );

  // Club settings.
  add(
    club.clubName
      ? { section: 'Season', name: 'Club name', status: 'ok', blocking: false, detail: club.clubName }
      : {
          section: 'Season',
          name: 'Club name',
          status: 'fail',
          blocking: true,
          detail: 'not set',
          fix: `npm run entrants -- settings club-name "<name>"${env}`,
        },
  );
  add(
    club.registrationMode && club.registrationMode !== 'closed'
      ? { section: 'Season', name: 'Registration', status: 'ok', blocking: false, detail: `"${club.registrationMode}"` }
      : {
          section: 'Season',
          name: 'Registration',
          status: 'warn',
          blocking: false,
          detail: club.registrationMode ? 'closed: nobody can register' : 'not set',
          fix: `npm run entrants -- registration mode lists${env}`,
        },
  );

  // The contest (FR-003).
  if (!contest)
    add({
      section: 'Season',
      name: contestId,
      status: 'fail',
      blocking: true,
      detail: 'not registered',
      fix: `npm run admin -- contest draft contests/presets/${contestId}.json --reason "…"${env}, then contest publish ${contestId}`,
    });
  else {
    const started = now >= contest.starts_at;
    const ready = started ? contest.status !== 'draft' && contest.status !== 'published' : contest.status === 'published' || contest.status === 'open';
    const fix =
      contest.status === 'draft'
        ? `npm run admin -- contest publish ${contestId} --reason "…"${env}`
        : `npm run results -- advance ${contestId} --reason "…"${env}`;
    add(
      ready
        ? {
            section: 'Season',
            name: contestId,
            status: 'ok',
            blocking: false,
            detail: `${contest.status}${started ? '' : ` (starts ${when(contest.starts_at)})`}`,
          }
        : {
            section: 'Season',
            name: contestId,
            status: 'fail',
            blocking: true,
            detail: `${contest.status}${started ? `, but it should be open since ${when(contest.starts_at)}` : ', not published'}`,
            fix,
          },
    );
    add({
      section: 'Season',
      name: 'Dates',
      status: 'ok',
      blocking: false,
      detail: `${day(contest.starts_at)} → ${day(contest.ends_at - 1)}, uploads close ${day(contest.uploads_close_at)} (confirm against the decided dates)`,
    });
  }

  // Backup.
  const b = report.lastBackup;
  const backupFix = `npm run admin -- backup${env}`;
  add(
    !b
      ? { section: 'Safety', name: 'Backup', status: 'fail', blocking: true, detail: 'none found', fix: backupFix }
      : b.ageDays > BACKUP_RECENT_DAYS
        ? {
            section: 'Safety',
            name: 'Backup',
            status: 'fail',
            blocking: true,
            detail: `newest is ${b.ageDays} days old (needs ≤ ${BACKUP_RECENT_DAYS})`,
            fix: backupFix,
          }
        : { section: 'Safety', name: 'Backup', status: 'ok', blocking: false, detail: `${b.createdAt.slice(0, 10)} (${b.ageDays} days old)` },
  );
  return { conditions: out, startsAt: contest?.starts_at ?? null };
}

/** The recovery bookmark and the custom domain, from the manifest. */
async function installationConditions(c: OpsContext, m: Manifest, now: number, startsAt: number | null): Promise<LaunchCondition[]> {
  const out: LaunchCondition[] = [];
  const bm = m.lastDeploy?.bookmark;
  out.push(
    bm
      ? {
          section: 'Safety',
          name: 'Recovery bookmark',
          status: 'ok',
          blocking: false,
          detail: `recorded at the last deploy (${m.lastDeploy!.at.slice(0, 10)})`,
        }
      : { section: 'Safety', name: 'Recovery bookmark', status: 'warn', blocking: false, detail: 'none recorded', fix: 'npm run deploy (it records one)' },
  );
  if (!m.customDomain)
    out.push({
      section: 'Safety',
      name: 'Custom domain',
      status: 'ok',
      blocking: false,
      detail: 'none: the workers.dev address is in use (a domain is optional, D8)',
    });
  else {
    const answers = await c.fetch(`https://${m.customDomain}/api/v1/health`).then(
      (r) => r.ok,
      () => false,
    );
    const started = startsAt !== null && now >= startsAt;
    out.push(
      answers
        ? { section: 'Safety', name: 'Custom domain', status: 'ok', blocking: false, detail: `${m.customDomain} answers` }
        : {
            section: 'Safety',
            name: 'Custom domain',
            status: started ? 'fail' : 'warn',
            blocking: started,
            detail: `${m.customDomain} doesn't answer yet`,
            fix: 'check its DNS is on the Cloudflare account, then npm run setup -- --custom-domain <domain> (docs/INSTALL.md)',
          },
    );
  }
  return out;
}

async function githubConditions(gh: GhRunner | undefined): Promise<LaunchCondition[]> {
  const cantCheck = (detail: string): LaunchCondition[] => [
    { section: 'GitHub', name: 'Secrets', status: 'unknown', blocking: false, detail, fix: 'see docs/CI.md#secrets-and-variables' },
    { section: 'GitHub', name: 'Season watch', status: 'unknown', blocking: false, detail, fix: 'see docs/OPERATIONS.md, "The season watch"' },
  ];
  if (!gh) return cantCheck("can't check (gh isn't available)");
  if (!gh.hasRemote()) return cantCheck("can't check (no GitHub remote yet)");
  const [secrets, variables] = await Promise.all([gh.secretNames(), gh.variableNames()]);
  if (!secrets || !variables) return cantCheck("can't check (gh couldn't read them; gh auth login?)");
  const missing = [
    ...EXPECTED_SECRETS.filter((n) => !secrets.includes(n)),
    ...EXPECTED_VARIABLES.filter((n) => !variables.includes(n) && !secrets.includes(n)),
  ];
  const secretsLine: LaunchCondition = missing.length
    ? {
        section: 'GitHub',
        name: 'Secrets',
        status: 'fail',
        blocking: true,
        detail: `missing: ${missing.join(', ')}`,
        fix: 'add them in the repository settings (docs/CI.md#secrets-and-variables; owner approval)',
      }
    : { section: 'GitHub', name: 'Secrets', status: 'ok', blocking: false, detail: [...EXPECTED_SECRETS, ...EXPECTED_VARIABLES].join(', ') };
  return [secretsLine, await watchCondition(gh)];
}

/** 015 (FR-009): whether the scheduled season watch (.github/workflows/watch.yml) will run. */
async function watchCondition(gh: GhRunner): Promise<LaunchCondition> {
  const value = gh.variableValue ? await gh.variableValue('WA_WATCH') : undefined;
  if (value === undefined)
    return {
      section: 'GitHub',
      name: 'Season watch',
      status: 'unknown',
      blocking: false,
      detail: "can't check (gh couldn't read WA_WATCH)",
      fix: 'see docs/OPERATIONS.md, "The season watch"',
    };
  return value?.trim().toLowerCase() === 'off'
    ? {
        section: 'GitHub',
        name: 'Season watch',
        status: 'warn',
        blocking: false,
        detail: 'off (WA_WATCH is off)',
        fix: 'delete the WA_WATCH variable to switch it back on (docs/OPERATIONS.md, "The season watch")',
      }
    : { section: 'GitHub', name: 'Season watch', status: 'ok', blocking: false, detail: 'on (daily check, weekly summary; WA_WATCH=off switches it off)' };
}

/** Doctor's `Check` as a launch condition: doctor's advice never blocks. */
function fromDoctor(x: Check): LaunchCondition {
  return {
    section: x.section === 'Site' ? 'Site' : 'Cloudflare',
    name: x.name,
    status: x.status === 'ok' ? 'ok' : x.status === 'fail' ? 'fail' : 'warn',
    blocking: x.status === 'fail',
    detail: x.detail,
    ...(x.fix && x.status !== 'ok' ? { fix: x.fix } : {}),
  };
}

export async function launchCheck(c: OpsContext, argv: readonly string[], deps: LaunchDeps): Promise<number> {
  let contestId: string;
  let local: boolean;
  let json: boolean;
  let now: number;
  try {
    const a = parseArgs(argv, BOOLEANS);
    const known = ['contest', 'at', ...BOOLEANS];
    if (a.positional.length || [...a.flags.keys()].some((k) => !known.includes(k)))
      throw new UsageError('usage: npm run launch-check -- [--contest <id>] [--local] [--json] [--at <ISO>]');
    contestId = a.get('contest') || DEFAULT_CONTEST;
    if (!/^[a-z0-9-]+$/.test(contestId)) throw new UsageError(`--contest must be a contest id, not "${contestId}"`);
    local = a.has('local');
    json = a.has('json');
    const at = a.get('at');
    const ms = at ? Date.parse(at) : c.now().getTime();
    if (Number.isNaN(ms)) throw new UsageError(`--at must be an ISO date and time, not "${at}"`);
    now = Math.floor(ms / 1000);
  } catch (e) {
    if (e instanceof UsageError) {
      c.out(`✗ ${e.message}`);
      return 2;
    }
    throw e;
  }

  const conditions: LaunchCondition[] = [];
  const backups = await deps.backups();
  let target = 'local';
  if (local) {
    const dev = join(c.root, LOCAL_CONFIG);
    if (!existsSync(dev) || !c.openLocalDb)
      conditions.push({
        section: 'Cloudflare',
        name: 'Database',
        status: 'fail',
        blocking: true,
        detail: 'no local database',
        fix: 'npm run dev -- --setup-only',
      });
    else {
      const { db, dispose } = await c.openLocalDb(dev);
      try {
        const ro = guarded(db);
        const files = readdirSync(join(c.root, 'migrations')).filter((x) => x.endsWith('.sql'));
        const applied = (await ro.prepare("SELECT name FROM sqlite_master WHERE name = 'd1_migrations'").first())
          ? (await ro.prepare('SELECT name FROM d1_migrations').all<{ name: string }>()).results.map((r) => r.name)
          : [];
        const pending = files.filter((x) => !applied.includes(x));
        conditions.push(
          pending.length
            ? {
                section: 'Cloudflare',
                name: 'Migrations',
                status: 'fail',
                blocking: true,
                detail: `${pending.length} not applied (local): ${pending.join(', ')}`,
                fix: 'npm run dev -- --setup-only',
              }
            : { section: 'Cloudflare', name: 'Migrations', status: 'ok', blocking: false, detail: 'all applied (local)' },
        );
        if (!pending.length) conditions.push(...(await seasonConditions(ro, now, contestId, backups, 'local')).conditions);
      } finally {
        await dispose();
      }
    }
    conditions.push({
      section: 'GitHub',
      name: 'Secrets',
      status: 'unknown',
      blocking: false,
      detail: '--local: not checked',
      fix: 'see docs/CI.md#secrets-and-variables',
    });
  } else {
    const rc: OpsContext = { ...c, run: readOnlyRunner(c.run) };
    let season: { conditions: LaunchCondition[]; startsAt: number | null } | null = null;
    let manifest: Manifest | null = null;
    await accountChecks(rc, (x) => void conditions.push(fromDoctor(x)), {
      freePlan: false,
      // The domain has its own line (a warning before the start), so health uses the workers.dev address.
      siteBase: (m) => m.workerUrl ?? (m.customDomain ? `https://${m.customDomain}` : undefined),
      extra: async (config, m) => {
        manifest = m;
        const { db, dispose } = await c.openDb(config);
        try {
          season = await seasonConditions(guarded(db), now, contestId, backups, 'remote');
        } finally {
          await dispose();
        }
      },
    });
    const m = (manifest ?? readManifest(c.root)) as Manifest | null;
    if (m) target = m.installationId;
    const s = season as { conditions: LaunchCondition[]; startsAt: number | null } | null;
    if (s) conditions.push(...s.conditions);
    else
      conditions.push({
        section: 'Season',
        name: 'Season',
        status: 'unknown',
        blocking: true,
        detail: "can't read the installation's database",
        fix: 'fix the Cloudflare lines above first',
      });
    if (m) {
      conditions.push(...(await installationConditions(c, m, now, s?.startsAt ?? null)));
    }
    conditions.push(...(await githubConditions(deps.gh)));
  }

  const ordered = SECTIONS.flatMap((s) => conditions.filter((x) => x.section === s));
  const blocking = ordered.filter((x) => x.blocking && x.status !== 'ok').length;
  const result: LaunchResult = { target, contest: contestId, now: new Date(now * 1000).toISOString().replace('.000Z', 'Z'), conditions: ordered, blocking };
  if (json) c.out(JSON.stringify(result, null, 2));
  else {
    c.out(`Launch check for ${contestId} (${local ? 'local database' : `installation ${target}`}, ${result.now})`);
    let section = '';
    for (const x of ordered) {
      if (x.section !== section) c.out(`\n${(section = x.section)}`);
      c.out(`  ${MARK[x.status]} ${x.name}: ${x.detail}`);
      if (x.fix && x.status !== 'ok') c.out(`      fix: ${x.fix}`);
    }
    c.out(`\n${blocking ? `${blocking} blocking problem${blocking === 1 ? '' : 's'}. Not ready to launch.` : 'Ready to launch.'}`);
  }
  return blocking ? 1 : 0;
}
