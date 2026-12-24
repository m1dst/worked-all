/**
 * The audit trail for organiser changes to reference data (FR-041): who, when, what and why.
 * Append-only: the table refuses updates and deletes, and this module offers neither.
 */
import type { RefStore } from './d1-store.js';

export const AUDIT_ACTIONS = [
  'list.add',
  'list.remove',
  'list.withdraw',
  'list.import',
  'sync.confirm',
  'country.import',
  'country.check',
  'contest.pin',
  // 004 (data-model.md)
  'contest.register',
  'entrant.register',
  'entrant.rotate-key',
  'entrant.recover',
  'entrant.delete',
  'entrant.suspend',
  'entrant.restore',
  // 040 (data-model.md): a primary callsign switch; detail has from/to and who asked, never a key
  'entrant.primary',
  'recovery.issue',
  'alias.request',
  'alias.withdraw',
  'alias.approve',
  'alias.reject',
  'alias.revoke',
  'entry.enter',
  'entry.withdraw',
  'entry.restore',
  'entry.set-group',
  'entry.set-declaration',
  'registration.mode',
  'allowlist.add',
  'allowlist.remove',
  'settings.club-name',
  // 008 (data-model.md)
  'contest.amend',
  'backup.restore',
  // 015: the last backup, for status and the season watch (no path or file name)
  'backup.taken',
  // 024 (data-model.md): organisers in the site; never an email address in detail
  'organiser.grant',
  'organiser.remove',
  'organiser.email',
  'members.reject',
  // 025 (contracts/cli.md): one row per real re-run, with the source files' hashes
  'rerun.import',
  // 026 (contracts/cli.md): switching a contest's fun awards on or off
  'results.fun',
  // 027 (data-model.md): avatar photos; detail has the photo's hash and sizes, never the picture
  'avatar.submit',
  'avatar.withdraw',
  'avatar.approve',
  'avatar.reject',
  'avatar.remove',
  // 031 (data-model.md): the weekly newsletter; target is the ISO week or 'site', never an address
  'newsletter.address',
  'newsletter.settings',
  'newsletter.note',
  'newsletter.test',
  'newsletter.hold',
  'newsletter.release',
  'newsletter.send',
  'newsletter.sent',
  'newsletter.failed',
  'newsletter.skipped',
  // 032 (data-model.md): QRZ logbook links; never the key, its tail or its hash in detail
  'qrz.link.add',
  'qrz.link.remove',
  'qrz.link.move',
  'qrz.link.storage',
  'qrz.pull',
  'qrz.check',
  'qrz.pause',
  'qrz.rotate',
  // 039 (data-model.md): the scoring runner switch; detail has the old and new value
  'scoring.runner.set',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditEntry {
  at: number;
  actor: string;
  action: AuditAction;
  target: string;
  reason?: string | null;
  detail?: unknown;
}

/** A statement to include in the same batch as the change it records. */
export function auditStmt(store: RefStore, e: AuditEntry): D1PreparedStatement {
  if (!(AUDIT_ACTIONS as readonly string[]).includes(e.action)) throw new Error(`Unknown audit action "${e.action}"`);
  if (!e.actor.trim()) throw new Error('An audit entry needs an actor');
  return store.auditStmt(e);
}

export async function recordAudit(store: RefStore, e: AuditEntry): Promise<void> {
  await store.batch([auditStmt(store, e)]);
}
