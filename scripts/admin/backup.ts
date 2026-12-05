/**
 * `admin backup` and `admin restore` (008 research R7; FR-016–FR-020): radio-kit's product-neutral
 * backup and restore with Worked All's settings. Backups hold personal data, so they're written
 * only where git can't commit them (data/private/backups/ by default; constitution VII), and an
 * unencrypted backup of the live database says so. Node only.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createBackup,
  manifestPathFor,
  openD1,
  restoreBackup,
  RestoreRefused,
  validatePassphrase,
  type BackupManifest,
  type BackupProduct,
  type RestoreReport,
  type WranglerRunner,
} from '@sdarc/radio-kit/ops';
import { auditStmt } from '../../apps/worker/src/refdata/audit.js';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { dayOf } from '../../apps/worker/src/scoring/usage.js';
import { ok, parseArgs, refused, UsageError, type CommandResult } from './args.js';
import { notPrivate, type AdminFiles } from './context.js';
import { DAILY_WRITES } from './status.js';

export const BACKUP_DIR = 'data/private/backups';
export const MIGRATIONS_DIR = 'migrations';

const version = (JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }).version;

export const PRODUCT: BackupProduct = {
  name: 'worked-all',
  format: 'worked-all-backup/1',
  version,
  fileStem: 'worked-all',
  keyTables: ['players', 'contests', 'contacts'],
  magic: 'WABAK1',
  encryptedExtension: 'wabak',
};

export const UNENCRYPTED_WARNING =
  'Warning: this backup is not encrypted. It holds personal data (callsigns, contacts, sessions and key hashes) and any secret bonus rules not yet revealed. Keep it off shared drives and out of chat and email, or take it again with --encrypt.';

/** The warning an unencrypted backup of the live database carries (constitution VII), or null. */
export const warningFor = (environment: 'local' | 'remote', encrypted: boolean): string | null =>
  environment === 'remote' && !encrypted ? UNENCRYPTED_WARNING : null;

export interface BackupContext {
  now: number;
  environment: 'local' | 'remote';
  database: string;
  configPath: string;
  persistTo: string | undefined;
  files: AdminFiles;
  yes: boolean;
  askSecret?: ((question: string) => Promise<string>) | undefined;
  ask?: (question: string) => Promise<string>;
  confirm?: (question: string) => Promise<boolean>;
  progress?: (line: string) => void;
  wrangler?: WranglerRunner;
  actor?: string;
  /** Where restore's pre-restore backups go (default data/private/backups/). */
  backupDir?: string;
}

const where = (c: BackupContext) => ({
  configPath: c.configPath,
  binding: 'DB',
  remote: c.environment === 'remote',
  ...(c.persistTo ? { persistTo: c.persistTo } : {}),
});

async function newPassphrase(c: BackupContext): Promise<string | CommandResult> {
  if (!c.askSecret) return refused('--encrypt needs a passphrase typed at the prompt; run it in a terminal.');
  const first = await c.askSecret('Backup passphrase (12 characters or more; keep it in the club’s password manager):');
  try {
    validatePassphrase(first);
  } catch (e) {
    return refused((e as Error).message);
  }
  if ((await c.askSecret('The passphrase again:')) !== first) return refused('The passphrases didn’t match; nothing was written.');
  return first;
}

export async function backup(c: BackupContext, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv);
  if (a.positional.length) throw new UsageError('usage: backup [--out <dir>] [--encrypt] [--env local|remote]');
  const outDir = a.get('out') ?? BACKUP_DIR;
  if (!(await c.files.isPrivate(join(outDir, 'probe.sql')))) return refused(notPrivate(outDir));
  let passphrase: string | undefined;
  if (a.has('encrypt')) {
    const p = await newPassphrase(c);
    if (typeof p !== 'string') return p;
    passphrase = p;
  }
  c.progress?.(`Backing up ${c.database} (${c.environment})…`);
  const r = await createBackup({
    product: PRODUCT,
    ...where(c),
    outDir,
    database: c.database,
    now: new Date(c.now * 1000),
    ...(passphrase ? { passphrase } : {}),
    ...(c.wrangler ? { wrangler: c.wrangler } : {}),
  });
  // 015 (research R5): recorded in the database itself, so status (and the scheduled season watch,
  // which has no backups folder) knows when the last backup was. No path or file name.
  const { db, dispose } = await openD1(where(c));
  try {
    const store = createD1RefStore(db);
    await store.batch([
      auditStmt(store, {
        at: c.now,
        actor: c.actor ?? 'organiser',
        action: 'backup.taken',
        target: c.database,
        reason: null,
        detail: { encrypted: Boolean(passphrase) },
      }),
    ]);
  } finally {
    await dispose();
  }
  const total = Object.values(r.manifest.rowCounts).reduce((x, y) => x + y, 0);
  const lines = [
    `Backed up ${c.database} (${c.environment}): ${total.toLocaleString('en-GB')} rows in ${Object.keys(r.manifest.rowCounts).length} tables, ${r.manifest.migrations.length} migrations.`,
    `  ${r.file}${r.manifest.encrypted ? ' (encrypted)' : ''}`,
    `  ${r.manifestFile}`,
  ];
  const warning = warningFor(c.environment, Boolean(passphrase));
  if (warning) lines.push('', warning);
  return ok(lines.join('\n'), { file: r.file, manifestFile: r.manifestFile, manifest: r.manifest, warning });
}

/** Rows written today on the target, if it has the ledger (a remote restore's allowance check). */
async function writtenToday(c: BackupContext): Promise<number> {
  const { db, dispose } = await openD1(where(c));
  try {
    return (await db.prepare('SELECT rows_written FROM usage_daily WHERE day = ?1').bind(dayOf(c.now)).first<{ rows_written: number }>())?.rows_written ?? 0;
  } catch {
    return 0;
  } finally {
    await dispose();
  }
}

export function recoverCommand(c: BackupContext, file: string): string {
  return `npm run admin -- restore --file "${file}" --force-overwrite --confirm ${c.database}${c.environment === 'remote' ? ' --env remote' : ''}`;
}

function reportText(c: BackupContext, r: RestoreReport): string {
  const lines: string[] = [];
  if (r.dryRun) {
    lines.push(`Dry run: the backup (${r.manifest.createdAt}, from ${r.manifest.environment} ${r.manifest.database}) is readable and its checksum matches.`);
    lines.push(
      `${r.database} (${r.environment}) is ${
        r.targetClass === 'has-data'
          ? `not empty (${Object.entries(r.targetCounts)
              .map(([k, v]) => `${k} ${v}`)
              .join(', ')})`
          : r.targetClass
      }. Nothing was changed.`,
    );
    return lines.join('\n');
  }
  if (r.failed) {
    lines.push(
      `Restore of ${r.database} (${r.environment}) failed while ${r.failed.step === 'load' ? 'loading the backup' : r.failed.step === 'migrate' ? 'applying migrations' : r.failed.step === 'drop' ? 'clearing the database' : 'verifying'}: ${r.failed.message}`,
    );
    lines.push(r.failed.advice);
    if (r.failed.preRestoreFile) lines.push(`To put the previous data back:\n  ${recoverCommand(c, r.failed.preRestoreFile)}`);
    lines.push('The platform’s point-in-time recovery is the other route: docs/OPERATIONS.md, "Restoring".');
    return lines.join('\n');
  }
  lines.push(
    r.ok
      ? `Restored ${r.database} (${r.environment}) from ${r.manifest.file} and verified it.`
      : `Restored ${r.database} (${r.environment}), but verification found differences:`,
  );
  if (r.preRestoreFile) lines.push(`What it held before is in ${r.preRestoreFile}.`);
  for (const x of r.rowCounts) if (!x.ok || !r.ok) lines.push(`  ${x.ok ? '✓' : '✗'} ${x.table.padEnd(28)} expected ${x.expected}, found ${x.actual}`);
  lines.push(`  ${r.migrations.ok ? '✓' : '✗'} migrations: ${r.migrations.actual.length} applied`);
  return lines.join('\n');
}

export async function restore(c: BackupContext, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv);
  const file = a.get('file') ?? a.positional[0];
  if (!file) throw new UsageError('usage: restore --file <backup> [--force-overwrite] [--confirm <database>] [--dry-run] [--env local|remote]');
  if (!c.files.exists(file)) return refused(`No backup file ${file}.`);
  const preDir = c.backupDir ?? BACKUP_DIR;
  if (!(await c.files.isPrivate(join(preDir, 'probe.sql')))) return refused(notPrivate(preDir));
  const manifestFile = manifestPathFor(file);
  const manifest = c.files.exists(manifestFile) ? (JSON.parse(readFileSync(manifestFile, 'utf8')) as BackupManifest) : null;

  // The write allowance: a remote restore writes every row of the backup.
  const warnings: string[] = [];
  if (manifest && c.environment === 'remote' && !a.has('dry-run')) {
    const rows = Object.values(manifest.rowCounts).reduce((x, y) => x + y, 0);
    const left = Math.max(0, DAILY_WRITES - (await writtenToday(c)));
    if (rows > left) {
      const w = `This restore writes about ${rows.toLocaleString('en-GB')} rows; the Free plan has ${left.toLocaleString('en-GB')} of today's ${DAILY_WRITES.toLocaleString('en-GB')} left, so it may stop part-way. Point-in-time recovery (docs/OPERATIONS.md) doesn't replay rows.`;
      if (!a.has('yes') && !(c.confirm && (await c.confirm(`${w} Continue?`)))) return refused(`${w}\nNothing was changed.`);
      warnings.push(w);
    }
  }

  let confirmName = a.get('confirm');
  if (a.has('force-overwrite') && confirmName === undefined && c.ask && !a.has('dry-run'))
    confirmName = (
      await c.ask(
        `Restoring replaces ALL data in ${c.database} (${c.environment}); a backup of it is taken first. Type the database name (${c.database}) to continue:`,
      )
    ).trim();

  try {
    const report = await restoreBackup({
      product: PRODUCT,
      ...where(c),
      file,
      database: c.database,
      migrationsDir: MIGRATIONS_DIR,
      preBackupDir: preDir,
      now: new Date(c.now * 1000),
      ...(a.has('force-overwrite') ? { forceOverwrite: true } : {}),
      ...(confirmName !== undefined ? { confirmName } : {}),
      ...(a.has('dry-run') ? { dryRun: true } : {}),
      ...(c.askSecret ? { passphrase: () => c.askSecret!('Backup passphrase:') } : {}),
      ...(c.wrangler ? { wrangler: c.wrangler } : {}),
    });
    if (report.ok && !report.dryRun) {
      // Recorded in the restored database itself (data-model: audit `backup.restore`).
      const { db, dispose } = await openD1(where(c));
      try {
        await createD1RefStore(db).batch([
          auditStmt(createD1RefStore(db), {
            at: c.now,
            actor: c.actor ?? 'organiser',
            action: 'backup.restore',
            target: c.database,
            reason: null,
            detail: {
              file: report.manifest.file,
              createdAt: report.manifest.createdAt,
              from: `${report.manifest.environment} ${report.manifest.database}`,
              targetClass: report.targetClass,
              preRestoreFile: report.preRestoreFile,
            },
          }),
        ]);
      } finally {
        await dispose();
      }
    }
    const text = [...warnings, reportText(c, report)].join('\n');
    return {
      code: report.ok ? 0 : 1,
      text,
      json: { ...report, ...(report.failed?.preRestoreFile ? { recoverCommand: recoverCommand(c, report.failed.preRestoreFile) } : {}) },
    };
  } catch (e) {
    if (e instanceof RestoreRefused) return refused(e.message, { error: e.message, code: e.code });
    throw e;
  }
}

export async function runBackupCommand(group: 'backup' | 'restore', c: BackupContext, argv: readonly string[]): Promise<CommandResult> {
  try {
    return group === 'backup' ? await backup(c, argv) : await restore(c, argv);
  } catch (e) {
    if (e instanceof UsageError) return { code: 2, text: e.message, json: { error: e.message } };
    throw e;
  }
}
