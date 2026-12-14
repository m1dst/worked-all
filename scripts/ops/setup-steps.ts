/**
 * `npm run setup` (009 US1; research R4; contracts/cli.md): twelve idempotent steps that install a
 * club's Worked All in its own Cloudflare account. Every step reads before it writes, so a re-run
 * keeps everything and an interrupted run continues. Nothing is ever deleted or replaced
 * (constitution II). Secret values come from the environment or a hidden prompt, are sent on stdin
 * or in a temporary file, and are never printed (constitution VII).
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  applyMigrations,
  CloudflareLimitError,
  databaseOwner,
  deployWorker,
  ensureD1,
  isValidCustomDomain,
  listD1,
  putSecret,
  runSmoke,
  secretNames,
  waitForHealthy,
  whoami,
  type D1Info,
} from '@sdarc/radio-kit/ops';
import { checkLogoBytes, isValidClubUrl, logoDataUri, type ClubLogoType } from '@sdarc/radio-kit/branding';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { LOGO_KEY, setRawSettingStmt } from '../../apps/worker/src/settings.js';
import { parseArgs, type Args } from '../admin/args.js';
import type { AdminContext } from '../admin/context.js';
import { contestDraft } from '../admin/contest.js';
import { contestNew, DEFAULT_DIR } from '../admin/contest-new.js';
import { runCommand as refdataCommand } from '../refdata/commands.js';
import { accountEnv, KIT_MISSING, nodeVersionOk, siteChecks, StepFailed, stepLine, UsageError, type OpsContext } from './common.js';
import {
  installationIdFrom,
  isValidInstallationId,
  readManifest,
  REGISTRATION_MODES,
  writeManifest,
  type Manifest,
  type RegistrationMode,
} from './installation.js';
import { databaseNameFor, FIRST_MIGRATION, PRODUCTION_CONFIG, renderConfig, workerNameFor } from './product.js';

export const SETUP_BOOLEANS = ['yes', 'update-settings', 'skip-deploy', 'members-csv-url', 'invited-csv-urls'] as const;
const TOTAL = 12;
/** The Free plan's D1 database limit per account. */
export const FREE_D1_LIMIT = 10;
/** Cloudflare's refusal of a custom-domain route whose zone isn't on the account. */
const DOMAIN_NOT_ON_ACCOUNT = /could not find zone|zone (?:was )?not found|no zone|isn't a zone|not a zone you own|custom domain/i;
const SYNTHETIC_COUNTRY_FILE = /(?:^|[\\/])(?:__fixtures__|fixtures)[\\/]/;

interface Answers {
  accountId: string | undefined;
  installationId: string;
  clubName: string;
  registrationMode: RegistrationMode;
  customDomain: string | undefined;
  turnstileSiteKey: string | undefined;
  /** 021: the club's logo (checked bytes) and website, set whenever given. */
  clubLogo: { type: ClubLogoType; bytes: Uint8Array; file: string } | undefined;
  clubUrl: string | undefined;
  /** Secret values to upload, by name (only the ones newly given). */
  secrets: Record<string, string>;
  membersColumn: string | undefined;
  firstContest: boolean | undefined;
  countryFile: string | undefined;
  updateSettings: boolean;
  skipDeploy: boolean;
  yes: boolean;
}

/** Contest year for "Worked All Europe for the coming year": next year from October on. */
export function comingYear(now: Date): number {
  return Math.max(2027, now.getUTCFullYear() + (now.getUTCMonth() >= 9 ? 1 : 0));
}

export async function setup(c: OpsContext, argv: readonly string[]): Promise<number> {
  let a: Args;
  try {
    a = parseArgs(argv, SETUP_BOOLEANS);
    if (a.positional.length)
      throw new UsageError(
        `Unexpected argument "${a.positional[0]}". Secret values are never given on the command line: setup reads them from the environment or asks.`,
      );
  } catch (e) {
    if (e instanceof UsageError) {
      c.out(`✗ ${e.message}`);
      return 2;
    }
    throw e;
  }
  try {
    return await runSetup(c, a);
  } catch (e) {
    if (e instanceof UsageError) {
      c.out(`✗ ${e.message}`);
      return 2;
    }
    if (e instanceof StepFailed || e instanceof CloudflareLimitError) {
      c.out(`✗ ${e.message}`);
      c.out('Nothing was deleted. Fix the problem and run `npm run setup` again: it continues from what exists.');
      return 1;
    }
    throw e;
  }
}

async function runSetup(c: OpsContext, a: Args): Promise<number> {
  const yes = a.has('yes');
  const ask = yes ? undefined : c.prompts;
  const step = (n: number, title: string, mark: '✓' | '!' | '✗', detail: string) => c.out(stepLine(n, TOTAL, title, mark, detail));

  // 1. Prerequisites (no Cloudflare call before the kit is known to be there).
  if (!c.kitPresent()) throw new StepFailed(`[1/${TOTAL}] Prerequisites: ${KIT_MISSING}`);
  if (!nodeVersionOk(c.nodeVersion)) throw new StepFailed(`[1/${TOTAL}] Prerequisites: Node ${c.nodeVersion} is too old; install Node 22.12 or newer.`);
  step(
    1,
    'Prerequisites',
    c.gitPresent() ? '✓' : '!',
    `Node ${c.nodeVersion}, Wrangler and radio-kit${c.gitPresent() ? ', git' : '; git not found (needed for updates, not for setup)'}`,
  );

  // 2. Sign-in and account.
  let who = await whoami(c.run, {});
  if (!who.loggedIn && c.login && !yes) {
    await c.login();
    who = await whoami(c.run, {});
  }
  if (!who.loggedIn)
    throw new StepFailed(
      `[2/${TOTAL}] Cloudflare sign-in: not signed in${who.error ? ` (${who.error.split('\n').at(-1)})` : ''}. Run \`npx wrangler login\`, or set CLOUDFLARE_API_TOKEN, then run setup again.`,
    );
  const manifest = readManifest(c.root);
  const accountId = await chooseAccount(a, who.accounts, manifest, ask);
  const env = accountEnv(accountId);
  step(2, 'Cloudflare sign-in', '✓', `account ${who.accounts.find((x) => x.id === accountId)?.name ?? accountId ?? '(default)'}`);

  // 3. Answers.
  const ans = await answers(c, a, manifest, accountId, ask);
  const workerName = workerNameFor(ans.installationId);
  const databaseName = databaseNameFor(ans.installationId);
  step(
    3,
    'Installation',
    '✓',
    `${ans.installationId} (Worker ${workerName}, database ${databaseName}), club "${ans.clubName}", registration ${ans.registrationMode}`,
  );

  // 4. Free-plan room and conflicts.
  const configPath = join(c.root, PRODUCTION_CONFIG);
  const { version, build } = c.version();
  const render = (db: D1Info) =>
    writeFileSync(
      configPath,
      renderConfig({
        environment: 'production',
        workerName,
        installationId: ans.installationId,
        databaseId: db.uuid,
        appVersion: version,
        buildId: build,
        ...(accountId ? { accountId } : {}),
        ...(ans.customDomain ? { customDomain: ans.customDomain } : {}),
        ...(ans.membersColumn ? { membersColumn: ans.membersColumn } : {}),
      }),
    );
  const all = await listD1(c.run, env);
  const existing = all.find((d) => d.name === databaseName) ?? null;
  if (existing) {
    render(existing);
    const kind = await databaseKind(c, configPath);
    if (kind === 'other')
      throw new StepFailed(
        `[4/${TOTAL}] Database ${databaseName} exists but isn't a Worked All database (its migrations don't start with ${FIRST_MIGRATION}). Setup never adopts or changes another product's database: choose another --installation-id.`,
      );
    step(4, 'Free plan and conflicts', '✓', `found ${databaseName} (${kind === 'empty' ? 'empty' : 'Worked All'}); adopting it`);
  } else {
    if (all.length >= FREE_D1_LIMIT)
      throw new StepFailed(
        `[4/${TOTAL}] The account already has ${all.length} D1 databases, the Free plan's limit (${FREE_D1_LIMIT}). Nothing was created. Remove a database you no longer use, or use another account.`,
      );
    step(4, 'Free plan and conflicts', '✓', `room for a new database (${all.length} of ${FREE_D1_LIMIT} used)`);
  }

  // 5. Database.
  const { db, created } = await ensureD1(databaseName, c.run, env);
  step(5, 'Database', '✓', created ? `created ${databaseName}` : `kept ${databaseName}`);

  // 6. Config.
  render(db);
  const now = c.now();
  let m: Manifest = {
    ...(manifest ?? {}),
    schemaVersion: 1,
    installationId: ans.installationId,
    workerName,
    databaseName,
    databaseId: db.uuid,
    ...(accountId ? { accountId } : {}),
    ...(ans.customDomain ? { customDomain: ans.customDomain } : {}),
    settings: {
      clubName: ans.clubName,
      registrationMode: ans.registrationMode,
      turnstile: Boolean(ans.turnstileSiteKey) || (manifest?.settings.turnstile ?? false),
      membersSheet: 'MEMBERS_CSV_URL' in ans.secrets || (manifest?.settings.membersSheet ?? false),
    },
    createdAt: manifest?.createdAt ?? now.toISOString(),
    updatedAt: now.toISOString(),
  };
  if (!ans.customDomain) delete m.customDomain;
  m = writeManifest(c.root, m, now);
  step(6, 'Configuration', '✓', `${PRODUCTION_CONFIG} rendered (git-ignored), version ${version}; manifest .wa/installation.json written`);

  // 7. Migrations.
  const applied = await applyMigrations(databaseName, configPath, c.run, env).catch((e: unknown) => {
    throw new StepFailed(`[7/${TOTAL}] Migrations: ${e instanceof Error ? e.message : String(e)}`);
  });
  step(7, 'Migrations', '✓', /No migrations to apply/i.test(applied) ? 'up to date' : 'applied');

  // 8–10 run over the database.
  const { db: d1, dispose } = await c.openDb(configPath);
  let firstContestId: string | null;
  try {
    step(8, 'Club settings', '✓', await storeSettings(d1, ans, Math.floor(now.getTime() / 1000)));
    step(9, 'Country file', ...(await countryFile(c, d1, ans, Math.floor(now.getTime() / 1000))));
    const r = await firstContest(c, d1, ans, databaseName, now);
    firstContestId = r.id;
    step(10, 'First contest', r.mark, r.detail);
  } finally {
    await dispose();
  }

  if (ans.skipDeploy) {
    step(11, 'Build and deploy', '!', 'skipped (--skip-deploy); run `npm run deploy` when ready');
    step(12, 'Smoke checks', '!', 'skipped');
    return finish(c, m, null, firstContestId);
  }

  // 11. Build and deploy.
  await c.build();
  const names = (await secretNames(configPath, c.run, env)) ?? [];
  const withDeploy: Record<string, string> = {};
  if (!names.includes('IP_HASH_SALT')) withDeploy.IP_HASH_SALT = c.randomHex(32);
  // 032: lets members keep a QRZ logbook key on the site (sealed with it); never printed.
  if (!names.includes('QRZ_KEY_SECRET')) withDeploy.QRZ_KEY_SECRET = c.randomHex(32);
  let deployed: { url: string | null };
  try {
    deployed = await deployWorker({ config: configPath, secrets: withDeploy, message: `setup ${version}`, env, run: c.run });
  } catch (e) {
    // A custom domain whose DNS isn't on this account: explain, and use the workers.dev address.
    if (!ans.customDomain || !DOMAIN_NOT_ON_ACCOUNT.test(e instanceof Error ? e.message : '')) throw e;
    step(
      11,
      'Build and deploy',
      '!',
      `${ans.customDomain} isn't a zone on this Cloudflare account, so the site uses its workers.dev address. Move the domain's DNS to this account, then run setup with --custom-domain again.`,
    );
    ans.customDomain = undefined;
    delete m.customDomain;
    render(db);
    deployed = await deployWorker({ config: configPath, secrets: withDeploy, message: `setup ${version}`, env, run: c.run });
  }
  const uploaded: string[] = Object.keys(withDeploy);
  for (const [name, value] of Object.entries(ans.secrets)) {
    await putSecret(configPath, name, value, c.run, env);
    uploaded.push(name);
  }
  const workerUrl = deployed.url ?? m.workerUrl;
  m = writeManifest(c.root, { ...m, ...(workerUrl ? { workerUrl } : {}) }, c.now());
  step(11, 'Build and deploy', '✓', `published ${version}${uploaded.length ? `; secrets set: ${uploaded.join(', ')}` : '; secrets unchanged'}`);

  // 12. Smoke checks.
  const base = ans.customDomain ? `https://${ans.customDomain}` : workerUrl;
  if (!base) throw new StepFailed(`[12/${TOTAL}] Smoke checks: Wrangler didn't report the site's address. Run \`npm run doctor\`.`);
  if (!(await waitForHealthy(base, { ...c.wait, fetchImpl: c.fetch })))
    throw new StepFailed(`[12/${TOTAL}] Smoke checks: ${base} didn't answer its health check. Run \`npm run doctor\` in a minute.`);
  const results = await runSmoke(base, siteChecks({ version, clubName: ans.clubName }, c.wait), { fetchImpl: c.fetch });
  const failed = results.filter((r) => !r.ok);
  step(12, 'Smoke checks', failed.length ? '✗' : '✓', results.map((r) => `${r.name} ${r.ok ? 'ok' : `failed (${r.detail})`}`).join('; '));
  if (failed.length) throw new StepFailed('A smoke check failed. Run `npm run doctor` for details, then `npm run deploy` once fixed.');
  m = writeManifest(c.root, { ...m, lastDeploy: { at: c.now().toISOString(), version, build, url: base } }, c.now());
  return finish(c, m, base, firstContestId);
}

function finish(c: OpsContext, m: Manifest, base: string | null, contestId: string | null): number {
  c.out('');
  c.out(base ? `Your site: ${base}` : 'The database is ready; the site isn’t published yet.');
  c.out('Next:');
  if (contestId) c.out(`  - check the draft (npm run admin -- contest preview ${contestId} --env remote), then publish it (contest publish ${contestId})`);
  c.out('  - take a backup now and then: npm run admin -- backup --env remote');
  c.out('  - after pulling updates: npm run deploy (or set up automatic deploys: docs/CI.md)');
  // 015 (FR-009): the season watch runs with automatic deploys' secrets; WA_WATCH=off switches it off.
  c.out(
    '  - the season watch (a daily GitHub notice when something needs you) is on once those GitHub secrets are set; set the WA_WATCH variable to off to switch it off (docs/OPERATIONS.md)',
  );
  c.out(`Installation ${m.installationId} is recorded in .wa/installation.json (no secrets).`);
  return 0;
}

async function chooseAccount(
  a: Args,
  accounts: { id: string; name: string }[],
  manifest: Manifest | null,
  ask: OpsContext['prompts'],
): Promise<string | undefined> {
  const given = a.get('account-id') ?? manifest?.accountId;
  if (given) {
    if (accounts.length && !accounts.some((x) => x.id === given)) throw new UsageError(`--account-id ${given} isn't one of the accounts you're signed in to.`);
    return given;
  }
  if (accounts.length <= 1) return accounts[0]?.id;
  if (!ask)
    throw new UsageError(
      `You can reach ${accounts.length} Cloudflare accounts; choose one with --account-id (${accounts.map((x) => `${x.id} ${x.name}`).join(', ')}).`,
    );
  const list = accounts.map((x, i) => `  ${i + 1}. ${x.name} (${x.id})`).join('\n');
  const pick = await ask.ask(`Which Cloudflare account?\n${list}\nNumber`, '1');
  const chosen = accounts[Number(pick) - 1];
  if (!chosen) throw new UsageError(`"${pick}" isn't one of the accounts listed.`);
  return chosen.id;
}

async function answers(c: OpsContext, a: Args, manifest: Manifest | null, accountId: string | undefined, ask: OpsContext['prompts']): Promise<Answers> {
  const need = async (flag: string, question: string, fallback?: string): Promise<string> => {
    const v = a.get(flag) ?? fallback;
    if (v !== undefined && v !== '') return v;
    if (!ask) throw new UsageError(`--yes needs --${flag} (no default).`);
    const answer = (await ask.ask(question)).trim();
    if (!answer) throw new UsageError(`--${flag} is needed.`);
    return answer;
  };
  const optional = async (flag: string, question: string, fallback: string): Promise<string> =>
    a.get(flag) ?? (ask ? (await ask.ask(question, fallback)).trim() || fallback : fallback);

  const clubName = (await need('club-name', "The club's name (shown on the site)", manifest?.settings.clubName)).trim();
  if (clubName.length > 80) throw new UsageError('--club-name can be at most 80 characters.');
  const installationId = await optional(
    'installation-id',
    'Installation name (names the Worker and its database)',
    manifest?.installationId ?? installationIdFrom(clubName),
  );
  if (!isValidInstallationId(installationId))
    throw new UsageError(
      `--installation-id must be 3–42 lower-case letters, digits and hyphens, starting with a letter (for example sdarc-wa), not "${installationId}".`,
    );
  if (manifest && manifest.installationId !== installationId && !a.get('installation-id'))
    throw new UsageError(`This folder's manifest is for ${manifest.installationId}; pass --installation-id to set up a different installation.`);
  const mode = await optional('registration', 'How may entrants register? open, lists, allowlist or closed', manifest?.settings.registrationMode ?? 'lists');
  if (!REGISTRATION_MODES.includes(mode as RegistrationMode)) throw new UsageError(`--registration must be one of ${REGISTRATION_MODES.join(', ')}.`);
  const domain = await optional('custom-domain', 'Custom domain (its DNS must be on this Cloudflare account), or none', manifest?.customDomain ?? 'none');
  const customDomain = domain === 'none' || domain === '' ? undefined : domain.toLowerCase();
  if (customDomain && !isValidCustomDomain(customDomain))
    throw new UsageError(`--custom-domain must be a host name such as awards.example.org (not a workers.dev address), not "${domain}".`);

  const secrets: Record<string, string> = {};
  const secretFrom = async (envName: string, question: string): Promise<string> => {
    const v = c.env[envName];
    if (v) return v;
    if (!ask) throw new UsageError(`Set ${envName} in the environment (secret values are never given as arguments).`);
    const answer = await ask.secret(question);
    if (!answer) throw new UsageError(`${envName} is needed.`);
    return answer;
  };
  const turnstileSiteKey = a.get('turnstile-site-key');
  if (turnstileSiteKey) secrets.TURNSTILE_SECRET_KEY = await secretFrom('TURNSTILE_SECRET_KEY', 'Turnstile secret key (hidden)');
  if (a.has('members-csv-url')) secrets.MEMBERS_CSV_URL = await secretFrom('MEMBERS_CSV_URL', 'Published CSV address of the membership sheet (hidden)');
  if (a.has('invited-csv-urls')) {
    const v = await secretFrom('INVITED_CSV_URLS', 'Invited clubs\' sheets as JSON {"GROUP": "csv address"} (hidden)');
    try {
      JSON.parse(v);
    } catch {
      throw new UsageError('INVITED_CSV_URLS must be JSON: {"GROUP": "csv address"}.');
    }
    secrets.INVITED_CSV_URLS = v;
  }
  const logoFile = a.get('club-logo');
  let clubLogo: Answers['clubLogo'];
  if (logoFile !== undefined) {
    let bytes: Uint8Array;
    try {
      bytes = await c.readBytes(logoFile);
    } catch {
      throw new UsageError(`--club-logo: can't read ${logoFile}.`);
    }
    const check = checkLogoBytes(bytes);
    if (!check.ok) throw new UsageError(`--club-logo: ${logoFile} ${check.reason}.`);
    clubLogo = { type: check.type, bytes: check.bytes, file: logoFile };
  }
  const clubUrl = a.get('club-url');
  if (clubUrl !== undefined && !isValidClubUrl(clubUrl))
    throw new UsageError(
      `--club-url must start with http:// or https://, have a full host name, be at most 200 characters and hold no user name or password, not "${clubUrl}".`,
    );
  const fc = a.get('first-contest');
  if (fc !== undefined && fc !== 'yes' && fc !== 'no') throw new UsageError('--first-contest must be yes or no.');
  return {
    accountId,
    installationId,
    clubName,
    registrationMode: mode as RegistrationMode,
    customDomain,
    turnstileSiteKey,
    clubLogo,
    clubUrl,
    secrets,
    membersColumn: a.get('members-column'),
    firstContest: fc === undefined ? undefined : fc === 'yes',
    countryFile: a.get('country-file'),
    updateSettings: a.has('update-settings'),
    skipDeploy: a.has('skip-deploy'),
    yes: a.has('yes'),
  };
}

/** empty, worked-all or other, by radio-kit's `databaseOwner` (018; the rule came from this check). */
async function databaseKind(c: OpsContext, configPath: string): Promise<'empty' | 'worked-all' | 'other'> {
  const { db, dispose } = await c.openDb(configPath);
  try {
    const o = await databaseOwner(db, FIRST_MIGRATION);
    return o.owner === 'ours' ? 'worked-all' : o.owner;
  } finally {
    await dispose();
  }
}

async function storeSettings(db: D1Database, ans: Answers, now: number): Promise<string> {
  const values: [string, unknown][] = [
    ['club.name', ans.clubName],
    ['registration.mode', ans.registrationMode],
    ...(ans.turnstileSiteKey ? ([['turnstile.siteKey', ans.turnstileSiteKey]] as [string, unknown][]) : []),
  ];
  const changed: string[] = [];
  const kept: string[] = [];
  for (const [key, value] of values) {
    const current = await db.prepare('SELECT value_json FROM settings WHERE key = ?1').bind(key).first<{ value_json: string }>();
    const json = JSON.stringify(value);
    if (current === null) {
      await db.prepare('INSERT INTO settings (key, value_json, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO NOTHING').bind(key, json, now).run();
      changed.push(key);
    } else if (current.value_json !== json && (ans.updateSettings || key === 'turnstile.siteKey')) {
      await db.prepare('UPDATE settings SET value_json = ?2, updated_at = ?3 WHERE key = ?1').bind(key, json, now).run();
      changed.push(key);
    } else if (current.value_json !== json) {
      kept.push(`${key} (kept "${JSON.parse(current.value_json) as string}"; --update-settings changes it)`);
    } else kept.push(key);
  }
  // 021: the logo and website are set whenever given (no --update-settings needed), and audited.
  const branding: [string, unknown, string, unknown][] = [
    ...(ans.clubLogo
      ? ([[LOGO_KEY, logoDataUri(ans.clubLogo.type, ans.clubLogo.bytes), 'settings.logo', { type: ans.clubLogo.type, bytes: ans.clubLogo.bytes.length }]] as [
          string,
          unknown,
          string,
          unknown,
        ][])
      : []),
    ...(ans.clubUrl ? ([['club.url', ans.clubUrl, 'settings.club-url', { value: ans.clubUrl }]] as [string, unknown, string, unknown][]) : []),
  ];
  for (const [key, value, action, detail] of branding) {
    await db.batch([
      setRawSettingStmt(db, key, value, now),
      db
        .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
        .bind(now, 'organiser:setup', action, key, 'set by setup', JSON.stringify(detail)),
    ]);
    changed.push(key === LOGO_KEY ? `club.logo (${ans.clubLogo!.type.slice(6).toUpperCase()}, ${ans.clubLogo!.bytes.length} bytes)` : key);
  }
  return [changed.length ? `stored ${changed.join(', ')}` : '', kept.length ? `kept ${kept.join(', ')}` : ''].filter(Boolean).join('; ');
}

async function countryFile(c: OpsContext, db: D1Database, ans: Answers, now: number): Promise<['✓' | '!', string]> {
  const store = createD1RefStore(db);
  const latest = await store.latestVersion();
  if (latest) return ['✓', `kept version ${latest.id}`];
  if (ans.countryFile && SYNTHETIC_COUNTRY_FILE.test(ans.countryFile) && !c.allowSyntheticCountryFile)
    throw new StepFailed(
      `[9/${TOTAL}] Country file: ${ans.countryFile} is a synthetic test file and is never used for a real site. Point --country-file at the published cty.dat, or leave it out to fetch it.`,
    );
  const r = await refdataCommand(
    { store, now, actor: 'organiser:setup', fetch: c.fetch, readFile: c.readFile },
    ans.countryFile ? ['country', 'import', ans.countryFile] : ['country', 'check'],
  ).catch((e: unknown) => {
    throw new StepFailed(`[9/${TOTAL}] Country file: ${e instanceof Error ? e.message : String(e)}`);
  });
  if (r.code !== 0)
    throw new StepFailed(
      `[9/${TOTAL}] Country file: ${r.text.split('\n')[0]} Run setup again later, or download cty.dat from country-files.com and pass --country-file <path>.`,
    );
  const after = await store.latestVersion();
  return ['✓', `imported version ${after?.id ?? '?'}`];
}

async function firstContest(
  c: OpsContext,
  db: D1Database,
  ans: Answers,
  database: string,
  now: Date,
): Promise<{ mark: '✓' | '!'; detail: string; id: string | null }> {
  const any = await db.prepare('SELECT id, status FROM contests ORDER BY rowid LIMIT 1').first<{ id: string; status: string }>();
  if (any) return { mark: '✓', detail: `kept: contest ${any.id} (${any.status}) already registered`, id: null };
  const year = comingYear(now);
  const wanted = ans.firstContest ?? (c.prompts && !ans.yes ? await c.prompts.confirm(`Register Worked All Europe ${year} as a draft contest?`, true) : true);
  if (!wanted) return { mark: '✓', detail: 'none asked for (008: npm run admin -- contest new)', id: null };
  const id = `wae-${year}`;
  const file = `${DEFAULT_DIR}/${id}.json`;
  const ac: AdminContext = {
    db,
    now: Math.floor(now.getTime() / 1000),
    actor: 'organiser:setup',
    environment: 'remote',
    database,
    readFile: c.readFile,
    files: c.files,
    fetch: c.fetch,
  };
  if (!c.files.exists(file)) {
    const made = await contestNew(ac, ['--from', 'wae-2027', '--id', id, '--year', String(year), '--out', file, '--force']);
    if (made.code !== 0) throw new StepFailed(`[10/${TOTAL}] First contest: ${made.text}`);
  }
  const drafted = await contestDraft(ac, [file, '--reason', 'First contest, registered by npm run setup']);
  if (drafted.code !== 0) throw new StepFailed(`[10/${TOTAL}] First contest: ${drafted.text}`);
  return { mark: '✓', detail: `registered ${id} as a draft from ${file} (git-ignored)`, id };
}
