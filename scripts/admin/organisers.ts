/**
 * `admin organisers list|add|remove` (024 contracts/cli.md): the first organiser is made here, and
 * the command line can always add or remove one, the last included with `--force` (recovery from
 * a compromised key). Same service as the site (apps/worker/src/organisers/role.ts). The list says
 * whether each organiser gave an email address, never the address.
 */
import { HttpError } from '@sdarc/radio-kit/http';
import { addOrganiser, listOrganisers, removeOrganiser } from '../../apps/worker/src/organisers/role.js';
import { ok, parseArgs, reasonOf, UsageError, type CommandResult } from './args.js';
import type { AdminContext } from './context.js';

const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ');

export async function organisersCommand(c: AdminContext, command: string | null, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv);
  try {
    switch (command) {
      case 'list': {
        const rows = await listOrganisers(c.db);
        if (!rows.length) return ok('No organisers yet. Make the first: npm run admin -- organisers add <CALL> --reason "…"', { organisers: [] });
        const lines = rows.map(
          (r) => `  ${r.callsign.padEnd(10)} since ${iso(r.grantedAt)} by ${r.grantedBy}${r.email ? ` (email ${r.emailStatus ?? 'set'})` : ''}`,
        );
        return ok(['Organisers:', ...lines].join('\n'), {
          organisers: rows.map((r) => ({
            callsign: r.callsign,
            grantedAt: r.grantedAt,
            grantedBy: r.grantedBy,
            email: r.email !== null,
            emailStatus: r.emailStatus,
          })),
        });
      }
      case 'add':
      case 'remove': {
        const call = a.positional[0];
        if (!call) throw new UsageError(`usage: organisers ${command} <CALL> --reason "<why>"${command === 'remove' ? ' [--force]' : ''}`);
        const reason = reasonOf(a);
        const input = { callsign: call, actor: c.actor, reason, now: c.now };
        const r = command === 'add' ? await addOrganiser(c.db, input) : await removeOrganiser(c.db, { ...input, force: a.has('force') });
        return ok(`${r.text} Every organiser sees a notice in the site.`, { callsign: r.callsign });
      }
      default:
        throw new UsageError('organisers commands: list, add <CALL>, remove <CALL> [--force]');
    }
  } catch (e) {
    if (e instanceof HttpError)
      return { code: 1, text: e.message, json: { error: (e.details as { reason?: string } | undefined)?.reason ?? e.code, message: e.message } };
    throw e;
  }
}
