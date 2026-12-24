/**
 * Worked All's product identity and sign-in policy (004 research R2–R4, ADR-0011). The identity's
 * values are fixed by 001 contracts/product-identity.md; changing one after deployment locks
 * entrants out.
 */
import { createAuth, defineProductIdentity, type AuditFact, type AuthPolicy, type Principal } from '@sdarc/radio-kit/auth';
import { mayRegister, validateEntrantCallsign } from './entrants/registration.js';
import type { WorkerEnv } from './env.js';
import { SAVES_PER_DAY } from './avatars/limits.js';

export const IDENTITY = defineProductIdentity({
  productId: 'worked-all',
  displayName: 'Worked All',
  keyPrefix: 'WA',
  cryptoDomain: 'worked-all',
  sessionCookie: '__Host-wa_session',
  ipHashFallbackSaltRoot: 'worked-all',
  manifestDir: '.wa',
  backup: { extension: '.wabak', cryptoDomain: 'worked-all/backup/v1', magic: 'WABAK1\n' },
  webStoragePrefix: 'wa:',
});

export const TEST_CLOCK_HEADER = 'X-WA-Test-Now';

/** Fixed-window limits (research R4; SC-008, ADR-0026: wrong keys per callsign are capped, the right key always works). */
export const LIMITS = {
  register: { name: 'register-ip', max: 5, windowSeconds: 3600 },
  loginFailPerCallsign: { name: 'login-fail-call', max: 20, windowSeconds: 3600 },
  loginFailPerClient: { name: 'login-fail-ip', max: 30, windowSeconds: 3600 },
  recover: { name: 'recover-ip', max: 10, windowSeconds: 3600 },
  recoverFailPerCallsign: { name: 'recover-fail-call', max: 20, windowSeconds: 3600 },
  entrantWrite: { name: 'entrant-write', max: 120, windowSeconds: 3600 },
  importBatch: { name: 'import-player', max: 1000, windowSeconds: 3600 },
  // 024 (research R11): an organiser's writes in the site
  organiserWrite: { name: 'organiser-write', max: 300, windowSeconds: 3600 },
  // 027 (research R9): saving an avatar photo, per entrant
  avatar: { name: 'avatar', max: SAVES_PER_DAY, windowSeconds: 86400 },
  // 031: newsletter test sends and copies, five a day each (contracts/http.md)
  newsletterTest: { name: 'newsletter-test', max: 5, windowSeconds: 86400 },
  // 032: QRZ logbook links, per member (contracts/http.md)
  qrzRelay: { name: 'qrz-relay', max: 120, windowSeconds: 3600 },
  qrzLink: { name: 'qrz-link', max: 20, windowSeconds: 86400 },
  qrzPullNow: { name: 'qrz-pull-now', max: 6, windowSeconds: 3600 },
  // 035 FR-016: started contact downloads, per entrant (research R6)
  contactDownload: { name: 'contact-download', max: 3, windowSeconds: 3600 },
} as const;

const AUDIT_ACTION: Record<AuditFact['action'], string | null> = {
  register: 'entrant.register',
  'rotate-key': 'entrant.rotate-key',
  recover: 'entrant.recover',
  'logout-all': null,
};

/** Audit rows in 003's `audit_log` columns; the actor is `entrant:<id>`. */
function audit(db: D1Database, f: AuditFact): D1PreparedStatement | null {
  const action = AUDIT_ACTION[f.action];
  if (!action) return null;
  return f.playerId === null
    ? db
        .prepare("INSERT INTO audit_log (at, actor, action, target) SELECT ?1, 'entrant:' || id, ?2, ?3 FROM players WHERE callsign = ?3")
        .bind(f.at, action, f.callsign)
    : db.prepare('INSERT INTO audit_log (at, actor, action, target) VALUES (?1, ?2, ?3, ?4)').bind(f.at, `entrant:${f.playerId}`, action, f.callsign);
}

/** The principal as the API shows it: no internal id. */
export function publicPrincipal(p: Principal) {
  return { callsign: p.callsign, aliases: p.aliases, status: p.status, sessionExpiresAt: p.sessionExpiresAt };
}

export function authPolicy(fetchImpl?: typeof fetch): AuthPolicy<WorkerEnv> {
  return {
    limits: LIMITS,
    validateCallsign: validateEntrantCallsign,
    mayRegister: (c, callsign) => mayRegister(c.env.DB, callsign),
    turnstileOn: ['register', 'recover'],
    // 040 (FR-010): any approved callsign signs in with the account's one key; the principal is the primary.
    signInWithAliases: true,
    audit,
    publicPrincipal,
    messages: { callsignTaken: (c) => `${c} is already registered. If it's yours and you've lost your key, ask the organiser for a recovery code.` },
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
  };
}

export const auth = createAuth<WorkerEnv>(IDENTITY, authPolicy());
