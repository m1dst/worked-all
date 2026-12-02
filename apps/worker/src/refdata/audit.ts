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
