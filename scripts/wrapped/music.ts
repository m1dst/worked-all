/**
 * 033 (contracts/cli.md; research R11, R14): `npm run admin -- wrapped music set | show | clear`.
 * The Year on the Air soundtrack is installation data: the organiser uploads it from their own
 * computer, and it is never committed (its licence doesn't allow handing the file out on its own).
 * Stored in D1 as 96 KiB chunks with its details in the `wrapped.music` setting (ADR-0032).
 */
import { UPLOAD_ROWS_PER_DAY } from '../../apps/worker/src/scoring/limits.js';
import { recordWritesStmt, rowsWrittenBy, rowsWrittenToday } from '../../apps/worker/src/scoring/usage.js';
import {
  MUSIC_CHUNK_BYTES,
  MUSIC_KEY,
  MUSIC_MAX_BYTES,
  MUSIC_TEXT_MAX,
  parseMusic,
  setRawSettingStmt,
  type MusicDetails,
  type MusicType,
} from '../../apps/worker/src/settings.js';
import { ok, parseArgs, reasonOf, UsageError, type CommandResult } from '../admin/args.js';
import type { AdminContext } from '../admin/context.js';

const USAGE =
  'usage: wrapped music set <file> --title "<title>" --artist "<artist>" --licence "<licence>" [--reason "<why>"]\n' +
  '       wrapped music show\n' +
  '       wrapped music clear [--reason "<why>"]';

const n = (x: number) => x.toLocaleString('en-GB');

/** The audio type from the file's first bytes, or null when it isn't one the site plays. */
export function sniffAudio(b: Uint8Array): MusicType | null {
  const at = (s: string, off = 0) => [...s].every((c, i) => b[off + i] === c.charCodeAt(0));
  if (at('ID3')) return 'audio/mpeg';
  if (b.length >= 2 && b[0] === 0xff && (b[1]! & 0xe0) === 0xe0) return 'audio/mpeg';
  if (at('OggS')) return 'audio/ogg';
  if (at('RIFF') && at('WAVE', 8)) return 'audio/wav';
  if (at('ftyp', 4)) return 'audio/mp4';
  return null;
}

async function sha256(b: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(b)));
  return [...d].map((x) => x.toString(16).padStart(2, '0')).join('');
}

async function current(db: D1Database): Promise<MusicDetails | null> {
  const r = await db.prepare('SELECT value_json FROM settings WHERE key = ?1').bind(MUSIC_KEY).first<{ value_json: string }>();
  if (!r) return null;
  try {
    return parseMusic(JSON.parse(r.value_json));
  } catch {
    return null;
  }
}

const credit = (m: Pick<MusicDetails, 'title' | 'artist' | 'licence'>) => `"${m.title}" by ${m.artist} (${m.licence})`;

function creditText(a: ReturnType<typeof parseArgs>, flag: 'title' | 'artist' | 'licence'): string {
  const v = (a.get(flag) ?? '').trim();
  if (!v) throw new UsageError(`--${flag} is needed: the Help page credits the music's title, artist and licence.`);
  if (v.length > MUSIC_TEXT_MAX) throw new UsageError(`--${flag} can be at most ${MUSIC_TEXT_MAX} characters.`);
  return v;
}

async function set(c: AdminContext, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv);
  const [file, ...extra] = a.positional;
  if (!file || extra.length) throw new UsageError(USAGE);
  if (!c.readBytes) throw new UsageError('This command can only run from the admin tool.');
  let bytes: Uint8Array;
  try {
    bytes = await c.readBytes(file);
  } catch (e) {
    throw new UsageError(`Can't read ${file}: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (bytes.length === 0) throw new UsageError(`${file} is empty.`);
  if (bytes.length > MUSIC_MAX_BYTES) throw new UsageError(`${file} is ${n(bytes.length)} bytes; the music can be at most ${n(MUSIC_MAX_BYTES)} bytes.`);
  const type = sniffAudio(bytes);
  if (!type) throw new UsageError(`${file} isn't an MP3, Ogg, WAV or M4A file.`);
  const title = creditText(a, 'title');
  const artist = creditText(a, 'artist');
  const licence = creditText(a, 'licence');
  const reason = a.has('reason') ? reasonOf(a) : null;

  const chunks = Math.ceil(bytes.length / MUSIC_CHUNK_BYTES);
  const digest = await sha256(bytes);
  // Each chunk and the setting is a row and its index entry; plus the deletes and the audit.
  const estimate = 2 * (chunks + 1) + 2 * 21 + 2;
  const what = `${credit({ title, artist, licence })}\n${type}, ${n(bytes.length)} bytes, ${chunks} chunks, sha256 ${digest.slice(0, 12)}…`;
  if (reason === null)
    return ok(
      `Would set the Year on the Air music: ${what}\nWrites ${chunks + 2} rows (${chunks} chunks, the setting, the audit). Add --reason "…" to write.`,
      { type, size: bytes.length, chunks, sha256: digest },
    );

  const used = await rowsWrittenToday(c.db, c.now);
  if (used + estimate > UPLOAD_ROWS_PER_DAY)
    return {
      code: 4,
      text: `Stopped before writing: about ${estimate} rows are needed and ${n(used)} of today's write budget of ${n(UPLOAD_ROWS_PER_DAY)} rows is used. Run it again after 00:00 UTC.`,
      json: { stoppedForBudget: true },
    };

  const before = await current(c.db);
  const version = Math.max(c.now, (before?.version ?? 0) + 1);
  const details: MusicDetails = { version, type, size: bytes.length, chunks, sha256: digest, title, artist, licence };
  const stmts = [c.db.prepare('DELETE FROM soundtrack_chunks')];
  for (let seq = 0; seq < chunks; seq++)
    stmts.push(
      c.db.prepare('INSERT INTO soundtrack_chunks (seq, bytes) VALUES (?1, ?2)').bind(seq, bytes.slice(seq * MUSIC_CHUNK_BYTES, (seq + 1) * MUSIC_CHUNK_BYTES)),
    );
  stmts.push(
    setRawSettingStmt(c.db, MUSIC_KEY, details, c.now),
    c.db
      .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(c.now, c.actor, 'wrapped.music_set', `${title} by ${artist}`, reason, JSON.stringify({ size: bytes.length, type, sha256: digest, chunks })),
  );
  // One batch: a half-written track is never served.
  const written = rowsWrittenBy(await c.db.batch(stmts));
  await recordWritesStmt(c.db, written, c.now).run();
  return ok(`Set. Stories now play "${title}" (version ${version}).`, { ...details, written });
}

async function show(c: AdminContext): Promise<CommandResult> {
  const m = await current(c.db);
  if (!m) return ok('No music set: stories play silently, with no sound button.', { music: null });
  const rows = (await c.db.prepare('SELECT seq, bytes FROM soundtrack_chunks ORDER BY seq').all<{ seq: number; bytes: ArrayBuffer | number[] }>()).results;
  const parts = rows.map((r) => (r.bytes instanceof ArrayBuffer ? new Uint8Array(r.bytes) : Uint8Array.from(r.bytes)));
  const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  parts.reduce((at, p) => (all.set(p, at), at + p.length), 0);
  const whole = rows.length === m.chunks && rows.every((r, i) => r.seq === i) && all.length === m.size;
  const good = whole && (await sha256(all)) === m.sha256;
  const lines = [
    `Year on the Air music: ${credit(m)}`,
    `${m.type}, ${n(m.size)} bytes, ${m.chunks} chunks, sha256 ${m.sha256}`,
    `Set ${new Date(m.version * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC; served at /api/v1/wrapped/music?v=${m.version}`,
    good
      ? 'Check: OK'
      : `Check: the stored bytes don't match the details (${rows.length} of ${m.chunks} chunks, ${n(all.length)} of ${n(m.size)} bytes). Set the music again.`,
  ];
  return { code: good ? 0 : 1, text: lines.join('\n'), json: { music: m, check: good } };
}

async function clear(c: AdminContext, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv);
  if (a.positional.length) throw new UsageError(USAGE);
  const m = await current(c.db);
  const any = await c.db.prepare('SELECT COUNT(*) AS k FROM soundtrack_chunks').first<{ k: number }>();
  if (!m && !any?.k) return ok('No music set: nothing to clear.');
  if (!a.has('reason')) return ok(`Would remove the Year on the Air music${m ? `: ${credit(m)}` : ''}. Add --reason "…" to remove it.`);
  const reason = reasonOf(a);
  const results = await c.db.batch([
    c.db.prepare('DELETE FROM soundtrack_chunks'),
    c.db.prepare('DELETE FROM settings WHERE key = ?1').bind(MUSIC_KEY),
    c.db
      .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(c.now, c.actor, 'wrapped.music_clear', m?.title ?? '(damaged)', reason, JSON.stringify({})),
  ]);
  await recordWritesStmt(c.db, rowsWrittenBy(results), c.now).run();
  return ok('Removed. Stories now play silently, with no sound button.');
}

export async function musicCommand(c: AdminContext, argv: readonly string[]): Promise<CommandResult> {
  const [sub, ...rest] = argv;
  if (sub === 'set') return await set(c, rest);
  if (sub === 'show') return await show(c);
  if (sub === 'clear') return await clear(c, rest);
  throw new UsageError(USAGE);
}
