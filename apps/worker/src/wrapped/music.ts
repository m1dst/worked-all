/**
 * 033 (contracts/http.md; research R12, R13): the Year on the Air soundtrack, served from its D1
 * chunks with single byte ranges (Safari won't play media without them) and cached for good by
 * version. At most 2 statements: the setting, then only the chunks the range touches.
 */
import { MUSIC_CHUNK_BYTES, MUSIC_KEY, parseMusic } from '../settings.js';
import { codes } from '../http/errors.js';

export type Range = { kind: 'whole' } | { kind: 'part'; start: number; end: number } | { kind: 'unsatisfiable' };

/**
 * One `bytes=a-b`, `bytes=a-` or `bytes=-n` range inside a file of `size` bytes. A missing,
 * multi-range or malformed header asks for the whole file (RFC 9110 lets a server ignore it); a
 * range starting at or past the end can't be met.
 */
export function parseRange(header: string | null, size: number): Range {
  if (!header) return { kind: 'whole' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return { kind: 'whole' };
  if (m[1] === '') {
    const n = Number(m[2]);
    if (n === 0) return { kind: 'unsatisfiable' };
    return { kind: 'part', start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(m[1]);
  const end = m[2] === '' ? size - 1 : Number(m[2]);
  if (start >= size) return { kind: 'unsatisfiable' };
  if (end < start) return { kind: 'whole' };
  return { kind: 'part', start, end: Math.min(end, size - 1) };
}

/** The response for `GET`/`HEAD /wrapped/music?v=<version>`; 404 when none is set or `v` isn't current. */
export async function readMusic(db: D1Database, v: string | null, rangeHeader: string | null, method: string): Promise<Response> {
  const row = await db.prepare('SELECT value_json FROM settings WHERE key = ?1').bind(MUSIC_KEY).first<{ value_json: string }>();
  let parsed: unknown = null;
  try {
    parsed = row ? JSON.parse(row.value_json) : null;
  } catch {
    parsed = null;
  }
  const music = parseMusic(parsed);
  if (!music || v !== String(music.version)) throw codes.fail('NOT_FOUND', 'No music.');

  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Content-Type': music.type,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  });
  const range = parseRange(rangeHeader, music.size);
  if (range.kind === 'unsatisfiable') {
    headers.set('Content-Range', `bytes */${music.size}`);
    headers.delete('Content-Type');
    return new Response(null, { status: 416, headers });
  }
  const start = range.kind === 'part' ? range.start : 0;
  const end = range.kind === 'part' ? range.end : music.size - 1;
  const status = range.kind === 'part' ? 206 : 200;
  headers.set('Content-Length', String(end - start + 1));
  if (range.kind === 'part') headers.set('Content-Range', `bytes ${start}-${end}/${music.size}`);
  if (method === 'HEAD') return new Response(null, { status, headers });

  const first = Math.floor(start / MUSIC_CHUNK_BYTES);
  const last = Math.floor(end / MUSIC_CHUNK_BYTES);
  const rows = await db
    .prepare('SELECT seq, bytes FROM soundtrack_chunks WHERE seq BETWEEN ?1 AND ?2 ORDER BY seq')
    .bind(first, last)
    .all<{ seq: number; bytes: ArrayBuffer | number[] }>();
  const body = new Uint8Array(end - start + 1);
  let filled = 0;
  for (const r of rows.results) {
    const bytes = r.bytes instanceof ArrayBuffer ? new Uint8Array(r.bytes) : Uint8Array.from(r.bytes);
    const base = r.seq * MUSIC_CHUNK_BYTES;
    const from = Math.max(start, base) - base;
    const to = Math.min(end + 1, base + bytes.length) - base;
    if (to <= from) continue;
    body.set(bytes.subarray(from, to), base + from - start);
    filled += to - from;
  }
  // Chunks missing or short: the stored track is damaged, so say there's none rather than send noise.
  if (filled !== body.length) {
    console.log(JSON.stringify({ event: 'wrapped.music_incomplete', want: body.length, got: filled }));
    throw codes.fail('NOT_FOUND', 'No music.');
  }
  return new Response(body, { status, headers });
}
