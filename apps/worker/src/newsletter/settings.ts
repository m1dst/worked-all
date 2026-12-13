/**
 * 031 (research R2, data-model.md): the newsletter's settings. Organiser-only, so they live here, not
 * in the site-wide `Settings` the public pages read (which ignores these keys). The list address is
 * never written to the audit log or a log line (FR-001).
 */
import { normaliseEmail, type EmailStatus } from '../organisers/email.js';
import { setRawSettingStmt } from '../settings.js';

export const NEWSLETTER_KEYS = {
  to: 'newsletter.to',
  quiet: 'newsletter.quiet',
  origin: 'newsletter.origin',
  note: 'newsletter.note',
  /** The last test send's outcome: 'ok', 'unverified' or 'failed' (cleared with a new address). */
  status: 'newsletter.status',
} as const;

export type QuietWeeks = 'skip' | 'short';
export const NOTE_MAX = 1000;

export interface NewsletterSettings {
  /** The list address, or null when none is set (nothing is prepared or sent). */
  to: string | null;
  quiet: QuietWeeks;
  /** The site's address (`https://host`), for the email's links and pictures; null until an address is set. */
  origin: string | null;
  /** The organiser's note for the issue of `week`, or null. */
  note: { week: string; text: string } | null;
  /** The last test send's outcome for this address, or null before one. */
  status: EmailStatus | null;
}

/** An `https://` (or, for local tests, `http://localhost`) origin with no path, or null. */
export function parseOrigin(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const u = new URL(value);
    const local = u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
    if (u.protocol !== 'https:' && !local) return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** A note: trimmed, 1–1,000 characters; null for empty (clears it); undefined when too long. */
export function parseNote(value: unknown): string | null | undefined {
  if (typeof value !== 'string') return undefined;
  const t = value.replace(/\r\n?/g, '\n').trim();
  if (!t) return null;
  return t.length <= NOTE_MAX ? t : undefined;
}

export function newsletterSettingsOf(rows: readonly { key: string; value_json: string }[]): NewsletterSettings {
  const v: NewsletterSettings = { to: null, quiet: 'skip', origin: null, note: null, status: null };
  for (const r of rows) {
    let p: unknown;
    try {
      p = JSON.parse(r.value_json);
    } catch {
      continue;
    }
    if (r.key === NEWSLETTER_KEYS.to && typeof p === 'string') v.to = normaliseEmail(p);
    if (r.key === NEWSLETTER_KEYS.quiet && (p === 'skip' || p === 'short')) v.quiet = p;
    if (r.key === NEWSLETTER_KEYS.origin) v.origin = parseOrigin(p);
    if (r.key === NEWSLETTER_KEYS.status && (p === 'ok' || p === 'unverified' || p === 'failed')) v.status = p;
    if (r.key === NEWSLETTER_KEYS.note && p && typeof p === 'object') {
      const { week, text } = p as { week?: unknown; text?: unknown };
      const t = parseNote(text);
      if (typeof week === 'string' && /^\d{4}-W\d{2}$/.test(week) && t) v.note = { week, text: t };
    }
  }
  return v;
}

/** One statement for a read batch. */
export const newsletterSettingsStmt = (db: D1Database) => db.prepare("SELECT key, value_json FROM settings WHERE key LIKE 'newsletter.%'");

export async function loadNewsletterSettings(db: D1Database): Promise<NewsletterSettings> {
  return newsletterSettingsOf((await newsletterSettingsStmt(db).all<{ key: string; value_json: string }>()).results);
}

const auditStmt = (db: D1Database, now: number, actor: string, action: string, target: string, reason: string | null, detail?: object) =>
  db
    .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(now, actor, action, target, reason, detail ? JSON.stringify(detail) : null);

interface Who {
  actor: string;
  reason: string;
  now: number;
}

/** Sets the list address (already normalised) and the site's origin; audited without the address. */
export function setAddressStmts(db: D1Database, address: string, origin: string, w: Who): D1PreparedStatement[] {
  return [
    setRawSettingStmt(db, NEWSLETTER_KEYS.to, address, w.now),
    setRawSettingStmt(db, NEWSLETTER_KEYS.origin, origin, w.now),
    db.prepare('DELETE FROM settings WHERE key = ?1').bind(NEWSLETTER_KEYS.status),
    auditStmt(db, w.now, w.actor, 'newsletter.address', 'site', w.reason, { set: true }),
  ];
}

export function removeAddressStmts(db: D1Database, w: Who): D1PreparedStatement[] {
  return [
    db.prepare('DELETE FROM settings WHERE key IN (?1, ?2)').bind(NEWSLETTER_KEYS.to, NEWSLETTER_KEYS.status),
    auditStmt(db, w.now, w.actor, 'newsletter.address', 'site', w.reason, { set: false }),
  ];
}

/** The last test send's outcome. */
export const setStatusStmt = (db: D1Database, status: EmailStatus, now: number) => setRawSettingStmt(db, NEWSLETTER_KEYS.status, status, now);

/** Refreshes the site's origin (a test send from the Organiser page). */
export const setOriginStmt = (db: D1Database, origin: string, now: number) => setRawSettingStmt(db, NEWSLETTER_KEYS.origin, origin, now);

export function setQuietStmts(db: D1Database, quiet: QuietWeeks, w: Who): D1PreparedStatement[] {
  return [setRawSettingStmt(db, NEWSLETTER_KEYS.quiet, quiet, w.now), auditStmt(db, w.now, w.actor, 'newsletter.settings', 'site', w.reason, { quiet })];
}

/** Sets (or, with null, clears) the note for the issue of `week`. The audit row holds its length, not its text. */
export function setNoteStmts(db: D1Database, note: string | null, week: string, w: Who): D1PreparedStatement[] {
  return [
    note === null
      ? db.prepare('DELETE FROM settings WHERE key = ?1').bind(NEWSLETTER_KEYS.note)
      : setRawSettingStmt(db, NEWSLETTER_KEYS.note, { week, text: note }, w.now),
    auditStmt(db, w.now, w.actor, 'newsletter.note', week, w.reason, { length: note?.length ?? 0 }),
  ];
}

/** Clears the note once its issue is sent (FR-005d). */
export const clearNoteStmt = (db: D1Database) => db.prepare('DELETE FROM settings WHERE key = ?1').bind(NEWSLETTER_KEYS.note);

export { auditStmt as newsletterAuditStmt };
