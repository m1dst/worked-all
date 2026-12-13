/**
 * Installation settings (004 data-model `settings`): the registration mode, the club's name shown in
 * the header, and the public Turnstile site key; 021 adds the club's branding (logo, website,
 * invitation contact) and the public source address. One small indexed read per request (no cache,
 * so an organiser's change applies at once); changed only by the organiser CLI, audited.
 *
 * The logo is a data URI of up to 60,000 bytes, so the everyday read leaves its value out and keeps
 * only when it changed (`clubLogoVersion`); `/club/logo` reads it on its own (021 research R9).
 */
import { isValidClubUrl, isValidContactEmail, parseLogoDataUri, type LogoCheck } from '@sdarc/radio-kit/branding';

export type RegistrationMode = 'open' | 'lists' | 'allowlist' | 'closed';
export const REGISTRATION_MODES: readonly RegistrationMode[] = ['open', 'lists', 'allowlist', 'closed'];

/** Who another club can contact about running Worked All (021): an email address or a web page. */
export type ClubInvite = { kind: 'email'; value: string } | { kind: 'url'; value: string };

export interface Settings {
  registrationMode: RegistrationMode;
  clubName: string;
  turnstileSiteKey: string | null;
  clubUrl: string | null;
  clubInvite: ClubInvite | null;
  sourceUrl: string | null;
  /** When the logo last changed (unix seconds), or null when none is set. */
  clubLogoVersion: number | null;
  /** 033: the Year on the Air soundtrack's details, or null when none is set (or it fails its rules). */
  music: MusicDetails | null;
}

/** 033 (data-model.md): what the `wrapped.music` setting holds; the bytes are in `soundtrack_chunks`. */
export interface MusicDetails {
  version: number;
  type: MusicType;
  size: number;
  chunks: number;
  sha256: string;
  title: string;
  artist: string;
  licence: string;
}
export type MusicType = 'audio/mpeg' | 'audio/ogg' | 'audio/wav' | 'audio/mp4';
export const MUSIC_TYPES: readonly MusicType[] = ['audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/mp4'];
export const MUSIC_KEY = 'wrapped.music';
export const MUSIC_CHUNK_BYTES = 98_304;
export const MUSIC_MAX_BYTES = 2_000_000;
export const MUSIC_TEXT_MAX = 120;

const text = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length >= 1 && t.length <= MUSIC_TEXT_MAX ? t : null;
};

/** The stored details if every field keeps its rule (data-model.md), else null. */
export function parseMusic(value: unknown): MusicDetails | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const { version, type, size, chunks, sha256 } = v;
  if (!Number.isSafeInteger(version) || (version as number) < 0) return null;
  if (!MUSIC_TYPES.includes(type as MusicType)) return null;
  if (!Number.isSafeInteger(size) || (size as number) < 1 || (size as number) > MUSIC_MAX_BYTES) return null;
  if (chunks !== Math.ceil((size as number) / MUSIC_CHUNK_BYTES)) return null;
  if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) return null;
  const title = text(v.title);
  const artist = text(v.artist);
  const licence = text(v.licence);
  if (!title || !artist || !licence) return null;
  return { version: version as number, type: type as MusicType, size: size as number, chunks: chunks as number, sha256, title, artist, licence };
}

export const DEFAULT_SETTINGS: Settings = {
  registrationMode: 'lists',
  clubName: 'Our club',
  turnstileSiteKey: null,
  clubUrl: null,
  clubInvite: null,
  sourceUrl: null,
  clubLogoVersion: null,
  music: null,
};

const KEYS = {
  registrationMode: 'registration.mode',
  clubName: 'club.name',
  turnstileSiteKey: 'turnstile.siteKey',
  clubUrl: 'club.url',
  clubInvite: 'club.invite',
  sourceUrl: 'site.sourceUrl',
} as const;
export const LOGO_KEY = 'club.logo';

/** The stored invitation contact as shown (an email address or an http(s) page), or null when invalid. */
export function parseInvite(value: unknown): ClubInvite | null {
  if (isValidContactEmail(value)) return { kind: 'email', value };
  if (isValidClubUrl(value)) return { kind: 'url', value };
  return null;
}

export async function loadSettings(db: D1Database): Promise<Settings> {
  const rows = await db
    .prepare(`SELECT key, CASE WHEN key = '${LOGO_KEY}' THEN NULL ELSE value_json END AS value_json, updated_at FROM settings`)
    .all<{ key: string; value_json: string | null; updated_at: number }>();
  const v: Settings = { ...DEFAULT_SETTINGS };
  for (const r of rows.results) {
    if (r.key === LOGO_KEY) {
      v.clubLogoVersion = r.updated_at;
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(r.value_json ?? '');
    } catch {
      continue;
    }
    if (r.key === KEYS.registrationMode && REGISTRATION_MODES.includes(parsed as RegistrationMode)) v.registrationMode = parsed as RegistrationMode;
    if (r.key === KEYS.clubName && typeof parsed === 'string' && parsed.trim()) v.clubName = parsed.trim().slice(0, 80);
    if (r.key === KEYS.turnstileSiteKey && typeof parsed === 'string' && parsed) v.turnstileSiteKey = parsed;
    if (r.key === KEYS.clubUrl && isValidClubUrl(parsed)) v.clubUrl = parsed;
    if (r.key === KEYS.sourceUrl && isValidClubUrl(parsed)) v.sourceUrl = parsed;
    if (r.key === KEYS.clubInvite) v.clubInvite = parseInvite(parsed);
    if (r.key === MUSIC_KEY) {
      v.music = parseMusic(parsed);
      if (!v.music) console.log(JSON.stringify({ event: 'wrapped.music_invalid' }));
    }
  }
  return v;
}

/** The stored logo, checked again on the way out; null when none is set or it no longer passes (FR-021). */
export async function loadClubLogo(db: D1Database): Promise<{ check: LogoCheck & { ok: true }; version: number } | null> {
  const row = await db.prepare('SELECT value_json, updated_at FROM settings WHERE key = ?1').bind(LOGO_KEY).first<{ value_json: string; updated_at: number }>();
  if (!row) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.value_json);
  } catch {
    return null;
  }
  const check = parseLogoDataUri(parsed);
  return check.ok ? { check, version: row.updated_at } : null;
}

type Storable = Omit<Settings, 'clubLogoVersion' | 'clubInvite' | 'music'> & { clubInvite: string };

export function setSettingStmt<K extends keyof Storable>(db: D1Database, key: K, value: Storable[K], now: number): D1PreparedStatement {
  return setRawSettingStmt(db, KEYS[key], value, now);
}

export function setRawSettingStmt(db: D1Database, key: string, value: unknown, now: number): D1PreparedStatement {
  return db
    .prepare('INSERT INTO settings (key, value_json, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value_json = ?2, updated_at = ?3')
    .bind(key, JSON.stringify(value), now);
}

export function clearSettingStmt(db: D1Database, key: keyof typeof KEYS | typeof LOGO_KEY): D1PreparedStatement {
  return db.prepare('DELETE FROM settings WHERE key = ?1').bind(key === LOGO_KEY ? LOGO_KEY : KEYS[key]);
}
