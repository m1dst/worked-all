/**
 * Installation settings (004 data-model `settings`): the registration mode, the club's name shown in
 * the header, and the public Turnstile site key. One small indexed read per request (no cache, so an
 * organiser's change applies at once); changed only by the organiser CLI, audited.
 */
export type RegistrationMode = 'open' | 'lists' | 'allowlist' | 'closed';
export const REGISTRATION_MODES: readonly RegistrationMode[] = ['open', 'lists', 'allowlist', 'closed'];

export interface Settings {
  registrationMode: RegistrationMode;
  clubName: string;
  turnstileSiteKey: string | null;
}

export const DEFAULT_SETTINGS: Settings = { registrationMode: 'lists', clubName: 'Our club', turnstileSiteKey: null };
const KEYS = { registrationMode: 'registration.mode', clubName: 'club.name', turnstileSiteKey: 'turnstile.siteKey' } as const;
export async function loadSettings(db: D1Database): Promise<Settings> {
  const rows = await db.prepare('SELECT key, value_json FROM settings').all<{ key: string; value_json: string }>();
  const v: Settings = { ...DEFAULT_SETTINGS };
  for (const r of rows.results) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(r.value_json);
    } catch {
      continue;
    }
    if (r.key === KEYS.registrationMode && REGISTRATION_MODES.includes(parsed as RegistrationMode)) v.registrationMode = parsed as RegistrationMode;
    if (r.key === KEYS.clubName && typeof parsed === 'string' && parsed.trim()) v.clubName = parsed.trim().slice(0, 80);
    if (r.key === KEYS.turnstileSiteKey && typeof parsed === 'string' && parsed) v.turnstileSiteKey = parsed;
  }
  return v;
}

export function setSettingStmt<K extends keyof Settings>(db: D1Database, key: K, value: Settings[K], now: number): D1PreparedStatement {
  return db
    .prepare('INSERT INTO settings (key, value_json, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value_json = ?2, updated_at = ?3')
    .bind(KEYS[key], JSON.stringify(value), now);
}
