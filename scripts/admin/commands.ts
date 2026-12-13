/**
 * 008's own commands, by group and command (contracts/cli.md "New commands"). Runtime-neutral:
 * the CLI (scripts/admin.ts) and the tests both call `runAdminCommand` with a context.
 */
import { parseArgs, UsageError, type CommandResult } from './args.js';
import { contestCheck, contestDraft, contestPublish, contestRules } from './contest.js';
import { contestNew } from './contest-new.js';
import { organisersCommand } from './organisers.js';
import type { AdminContext } from './context.js';
import { statusReport, statusText, type BackupSeen } from './status.js';
import { summaryReport, summaryText } from './summary.js';

export interface AdminDeps {
  /** Backup manifests in the backups folder. */
  backups(): BackupSeen[] | Promise<BackupSeen[]>;
  /** 029: makes Year on the Air's link-preview picture (Playwright, Node only). */
  wrappedPicture?: import('../wrapped/commands.js').PictureMaker;
}

export async function runAdminCommand(
  c: AdminContext,
  group: string,
  command: string | null,
  argv: readonly string[],
  deps: AdminDeps,
): Promise<CommandResult> {
  try {
    if (group === 'status') {
      parseArgs(argv);
      const r = await statusReport(c.db, c.now, await deps.backups(), c.environment);
      return { code: 0, text: statusText(r, c.database), json: r };
    }
    if (group === 'summary') {
      parseArgs(argv);
      const s = await statusReport(c.db, c.now, await deps.backups(), c.environment);
      const r = await summaryReport(c.db, c.now, s.lastBackup);
      return { code: 0, text: summaryText(r), json: r };
    }
    // 029
    if (group === 'wrapped') {
      // 033: the stories' music.
      if (argv[0] === 'music') return await (await import('../wrapped/music.js')).musicCommand(c, argv.slice(1));
      const { wrappedCommand } = await import('../wrapped/commands.js');
      return await wrappedCommand(c, argv, deps.wrappedPicture ? { picture: deps.wrappedPicture } : {});
    }
    // 030
    if (group === 'activity') return await (await import('../activity/commands.js')).activityCommand(c, command, argv);
    // 031
    if (group === 'newsletter') return await (await import('./newsletter.js')).newsletterCommand(c, command, argv);
    // 032
    if (group === 'qrz') return await (await import('./qrz.js')).qrzCommand(c, command, argv);
    // 024
    if (group === 'organisers') return await organisersCommand(c, command, argv);
    if (group === 'contest') {
      switch (command) {
        case 'new':
          return await contestNew(c, argv);
        case 'check':
          return await contestCheck(c, argv);
        case 'rules':
          return await contestRules(c, argv);
        case 'draft':
          return await contestDraft(c, argv);
        case 'publish':
          return await contestPublish(c, argv);
        case 'preview':
          return await (await import('./preview.js')).contestPreview(c, argv);
        case 'amend':
          return await (await import('./amend.js')).contestAmend(c, argv);
        case 'cards':
          return await (await import('./cards.js')).contestCards(c, argv);
        case 'secrets':
          return await (await import('./secrets.js')).contestSecrets(c, argv);
        case 'bonuses':
          return await (await import('./bonuses.js')).contestBonuses(c, argv);
        case 'rerun':
          return await (await import('./rerun.js')).contestRerun(c, argv);
      }
    }
    throw new UsageError(`admin ${group}${command ? ` ${command}` : ''} isn't a command (npm run admin -- help ${group}).`);
  } catch (e) {
    if (e instanceof UsageError) return { code: 2, text: e.message, json: { error: e.message } };
    throw e;
  }
}
