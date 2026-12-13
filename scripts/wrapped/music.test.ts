/** 033 T018 (contracts/cli.md): `admin wrapped music set | show | clear`. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from '../../apps/worker/test/helpers.js';
import { MUSIC_KEY, parseMusic } from '../../apps/worker/src/settings.js';
import { recordWritesStmt } from '../../apps/worker/src/scoring/usage.js';
import { UPLOAD_ROWS_PER_DAY } from '../../apps/worker/src/scoring/limits.js';
import type { AdminContext } from '../admin/context.js';
import { runAdminCommand } from '../admin/commands.js';
import { writes } from '../admin/dispatch.js';

const NOW = Date.UTC(2027, 11, 3, 12) / 1000;
const files = new Map<string, Uint8Array>();
let now = NOW;
const ctx = (): AdminContext => ({
  db: env.DB,
  now,
  actor: 'organiser:owner',
  environment: 'local',
  database: 'test',
  readFile: async () => '',
  readBytes: async (p: string) => {
    const f = files.get(p);
    if (!f) throw Object.assign(new Error(`ENOENT: no such file, open '${p}'`), { code: 'ENOENT' });
    return f;
  },
});
const run = (...argv: string[]) => runAdminCommand(ctx(), 'wrapped', null, ['music', ...argv], { backups: () => [] });
const CREDIT = ['--title', 'Test Tune', '--artist', 'Test Band', '--licence', 'Test Licence'];

/** A WAV file of `size` bytes: a RIFF/WAVE header, then silence. */
function wav(size: number): Uint8Array {
  const b = new Uint8Array(size);
  b.set(
    [...'RIFF'].map((c) => c.charCodeAt(0)),
    0,
  );
  b.set(
    [...'WAVE'].map((c) => c.charCodeAt(0)),
    8,
  );
  return b.map((v, i) => (i >= 12 ? (i * 13) % 256 : v));
}
const head = (s: string, size = 100) => {
  const b = new Uint8Array(size);
  b.set([...s].map((c) => c.charCodeAt(0)));
  return b;
};
const chunks = async () =>
  (await env.DB.prepare('SELECT seq, length(bytes) AS n FROM soundtrack_chunks ORDER BY seq').all<{ seq: number; n: number }>()).results;
const setting = async () => {
  const r = await env.DB.prepare('SELECT value_json FROM settings WHERE key = ?1').bind(MUSIC_KEY).first<{ value_json: string }>();
  return r ? (JSON.parse(r.value_json) as Record<string, unknown>) : null;
};
const audits = async () =>
  (
    await env.DB.prepare("SELECT action, target, reason, detail_json FROM audit_log WHERE action LIKE 'wrapped.music%' ORDER BY id").all<{
      action: string;
      target: string;
      reason: string;
      detail_json: string;
    }>()
  ).results;

describe('admin wrapped music', () => {
  beforeEach(async () => {
    await resetDb();
    files.clear();
    now = NOW;
  });

  it('set and clear write only with --reason; show only reads', () => {
    expect(writes('wrapped', null, ['music', 'set', 'f.wav', ...CREDIT])).toBe(false);
    expect(writes('wrapped', null, ['music', 'set', 'f.wav', ...CREDIT, '--reason', 'x'])).toBe(true);
    expect(writes('wrapped', null, ['music', 'clear', '--reason', 'x'])).toBe(true);
    expect(writes('wrapped', null, ['music', 'show'])).toBe(false);
  });

  it('refuses a missing file, one too big, one of another kind, and a missing or long credit', async () => {
    files.set('big.wav', wav(2_000_001));
    files.set('pic.png', head('\x89PNG\r\n\x1a\n'));
    files.set('ok.wav', wav(1000));
    files.set('empty.wav', new Uint8Array(0));
    const cases: [string[], RegExp][] = [
      [['set', 'nope.wav', ...CREDIT], /can't read|no such file/i],
      [['set', 'big.wav', ...CREDIT], /2,000,000 bytes/],
      [['set', 'empty.wav', ...CREDIT], /empty/i],
      [['set', 'pic.png', ...CREDIT], /MP3, Ogg, WAV or M4A/],
      [['set', 'ok.wav', '--artist', 'B', '--licence', 'L'], /--title/],
      [['set', 'ok.wav', '--title', ' ', '--artist', 'B', '--licence', 'L'], /--title/],
      [['set', 'ok.wav', '--title', 'T', '--artist', 'x'.repeat(121), '--licence', 'L'], /--artist.*120/],
      [['set'], /usage/i],
      [['play'], /usage/i],
    ];
    for (const [argv, msg] of cases) {
      const r = await run(...argv);
      expect(r.code, argv.join(' ')).toBe(2);
      expect(r.text, argv.join(' ')).toMatch(msg);
    }
    expect(await chunks()).toEqual([]);
  });

  it('knows MP3, Ogg, WAV and M4A by their first bytes', async () => {
    const kinds: [Uint8Array, string][] = [
      [head('ID3\x04'), 'audio/mpeg'],
      [Uint8Array.from([0xff, 0xfb, 0x90, 0x64, ...new Uint8Array(96)]), 'audio/mpeg'],
      [head('OggS'), 'audio/ogg'],
      [wav(100), 'audio/wav'],
      [head('\0\0\0\x20ftypM4A '), 'audio/mp4'],
    ];
    for (const [bytes, type] of kinds) {
      files.set('t', bytes);
      const r = await run('set', 't', ...CREDIT);
      expect(r.code, type).toBe(0);
      expect(r.text, type).toContain(type);
    }
  });

  it('previews without --reason and writes nothing', async () => {
    files.set('tune.wav', wav(250_000));
    const r = await run('set', 'tune.wav', ...CREDIT);
    expect(r.code).toBe(0);
    expect(r.text).toContain('Would set the Year on the Air music: "Test Tune" by Test Band (Test Licence)');
    expect(r.text).toContain('audio/wav, 250,000 bytes, 3 chunks');
    expect(r.text).toMatch(/Writes \d+ rows/);
    expect(r.text).toContain('Add --reason');
    expect(await chunks()).toEqual([]);
    expect(await setting()).toBeNull();
  });

  it('with --reason: the chunks, the setting and the audit, in one go', async () => {
    const file = wav(250_000);
    files.set('tune.wav', file);
    const r = await run('set', 'tune.wav', ...CREDIT, '--reason', 'the stories need music');
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/Set\. Stories now play "Test Tune"/);
    expect(await chunks()).toEqual([
      { seq: 0, n: 98_304 },
      { seq: 1, n: 98_304 },
      { seq: 2, n: 250_000 - 2 * 98_304 },
    ]);
    const s = await setting();
    expect(parseMusic(s)).not.toBeNull();
    expect(s).toMatchObject({ version: NOW, type: 'audio/wav', size: 250_000, chunks: 3, title: 'Test Tune', artist: 'Test Band', licence: 'Test Licence' });
    const digest = Buffer.from(await crypto.subtle.digest('SHA-256', file)).toString('hex');
    expect(s!.sha256).toBe(digest);
    const [a] = await audits();
    expect(a).toMatchObject({ action: 'wrapped.music_set', target: 'Test Tune by Test Band', reason: 'the stories need music' });
    expect(JSON.parse(a!.detail_json)).toEqual({ size: 250_000, type: 'audio/wav', sha256: digest, chunks: 3 });
    const used = await env.DB.prepare('SELECT SUM(rows_written) AS n FROM usage_daily').first<{ n: number }>();
    expect(used!.n).toBeGreaterThan(0);
  });

  it('setting it again replaces every chunk, with a later version even in the same second', async () => {
    files.set('a.wav', wav(250_000));
    files.set('b.wav', wav(1_000));
    await run('set', 'a.wav', ...CREDIT, '--reason', 'first');
    await run('set', 'b.wav', '--title', 'Other', '--artist', 'B', '--licence', 'L', '--reason', 'second');
    expect(await chunks()).toEqual([{ seq: 0, n: 1_000 }]);
    expect((await setting())!.version).toBe(NOW + 1);
    expect((await setting())!.title).toBe('Other');
  });

  it('show: the details and a check of the stored bytes', async () => {
    expect((await run('show')).text).toContain('No music set');
    files.set('tune.wav', wav(250_000));
    await run('set', 'tune.wav', ...CREDIT, '--reason', 'x');
    const r = await run('show');
    expect(r.text).toContain('"Test Tune" by Test Band (Test Licence)');
    expect(r.text).toContain(`/api/v1/wrapped/music?v=${NOW}`);
    expect(r.text).toContain('Check: OK');
    await env.DB.prepare('UPDATE soundtrack_chunks SET bytes = ?1 WHERE seq = 1').bind(new Uint8Array(98_304)).run();
    const bad = await run('show');
    expect(bad.code).toBe(1);
    expect(bad.text).toMatch(/Check: the stored bytes don't match/);
  });

  it('clear: previews, then deletes the chunks and the setting with an audit', async () => {
    expect((await run('clear', '--reason', 'x')).text).toContain('No music set');
    files.set('tune.wav', wav(250_000));
    await run('set', 'tune.wav', ...CREDIT, '--reason', 'x');
    const preview = await run('clear');
    expect(preview.text).toContain('Would remove');
    expect(await chunks()).toHaveLength(3);
    const r = await run('clear', '--reason', 'season over');
    expect(r.code).toBe(0);
    expect(await chunks()).toEqual([]);
    expect(await setting()).toBeNull();
    expect((await audits()).at(-1)).toMatchObject({ action: 'wrapped.music_clear', target: 'Test Tune', reason: 'season over' });
  });

  it("stops before writing when today's write allowance wouldn't cover it", async () => {
    await recordWritesStmt(env.DB, UPLOAD_ROWS_PER_DAY - 5, NOW).run();
    files.set('tune.wav', wav(250_000));
    const r = await run('set', 'tune.wav', ...CREDIT, '--reason', 'x');
    expect(r.code).toBe(4);
    expect(r.text).toMatch(/Stopped before writing/);
    expect(await chunks()).toEqual([]);
  });
});
