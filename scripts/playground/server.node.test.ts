/** 010 T026: the local playground's server (contracts/http.md, local routes), without a socket. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createHandler, loadCountry, main, type Handler } from './server.js';

const SYNTHETIC = new URL('../../contests/presets/__fixtures__/_shared/cty-test.dat', import.meta.url);
const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A throwaway "repository": git, an ignore rule for data/private/, and a built site. */
function repo(opts: { ignorePrivate?: boolean; realCty?: boolean } = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'wa-playground-'));
  dirs.push(root);
  execFileSync('git', ['init', '-q'], { cwd: root });
  if (opts.ignorePrivate !== false) writeFileSync(join(root, '.gitignore'), 'data/private/\n');
  mkdirSync(join(root, 'apps', 'web', 'dist', 'assets'), { recursive: true });
  writeFileSync(join(root, 'apps', 'web', 'dist', 'index.html'), '<!doctype html><div id="root"></div>');
  writeFileSync(join(root, 'apps', 'web', 'dist', 'assets', 'app.js'), 'console.log(1)');
  mkdirSync(join(root, 'data', 'private', 'contests'), { recursive: true });
  writeFileSync(join(root, 'data', 'private', 'contests', 'trial-2028.json'), JSON.stringify({ id: 'trial-2028', title: 'Trial 2028' }));
  writeFileSync(join(root, 'data', 'private', 'contests', 'notes.txt'), 'not a draft');
  if (opts.realCty) {
    mkdirSync(join(root, '.cache'));
    writeFileSync(join(root, '.cache', 'cty.dat'), readFileSync(SYNTHETIC, 'utf8'));
  }
  return root;
}

const PORT = 8790;
function handlerFor(root: string): Handler {
  return createHandler({ root, port: PORT, country: loadCountry(root, SYNTHETIC) });
}
const req = (h: Handler, method: string, path: string, over: { host?: string; origin?: string; body?: string } = {}) =>
  h({ method, url: path, headers: { host: over.host ?? `127.0.0.1:${PORT}`, ...(over.origin ? { origin: over.origin } : {}) }, body: over.body ?? '' });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = (r: { body: string | Buffer }) => JSON.parse(String(r.body)) as Record<string, any>;

describe('the local playground server', () => {
  it('answers only its own host (DNS rebinding)', async () => {
    const h = handlerFor(repo());
    expect((await req(h, 'GET', '/api/v1/playground', { host: 'evil.example:8790' })).status).toBe(421);
    expect((await req(h, 'GET', '/api/v1/playground', { host: `localhost:${PORT}` })).status).toBe(200);
  });

  it('GET /api/v1/playground: local, synthetic without .cache/cty.dat, shipped lists, no contests', async () => {
    const synthetic = json(await req(handlerFor(repo()), 'GET', '/api/v1/playground'));
    expect(synthetic).toMatchObject({ local: true, synthetic: true, contests: [] });
    expect(synthetic.country.version).toMatch(/\S/);
    expect((synthetic.lists as { name: string }[]).map((l) => l.name)).toContain('uk-ei-squares');
    expect(json(await req(handlerFor(repo({ realCty: true })), 'GET', '/api/v1/playground')).synthetic).toBe(false);
  });

  it('GET /api/v1/refdata/country/:version returns the compiled table', async () => {
    const h = handlerFor(repo());
    const v = json(await req(h, 'GET', '/api/v1/playground')).country.version as string;
    const r = json(await req(h, 'GET', `/api/v1/refdata/country/${encodeURIComponent(v)}`));
    expect(r.version).toBe(v);
    expect(r.table).toBeTruthy();
    expect((await req(h, 'GET', '/api/v1/refdata/country/OTHER')).status).toBe(404);
  });

  it('lists only *.json drafts directly in data/private/contests/', async () => {
    const r = json(await req(handlerFor(repo()), 'GET', '/api/v1/playground/drafts'));
    expect(r.drafts).toEqual([{ name: 'trial-2028.json', title: 'Trial 2028', modifiedAt: expect.any(String) }]);
  });

  it('reads and writes drafts there only, with checked names, sizes and origin', async () => {
    const root = repo();
    const h = handlerFor(root);
    const origin = `http://127.0.0.1:${PORT}`;
    expect(String((await req(h, 'GET', '/api/v1/playground/drafts/trial-2028.json')).body)).toContain('Trial 2028');
    for (const bad of ['..%2Fx.json', 'x.js', 'UPPER.json', '.json'])
      expect((await req(h, 'PUT', `/api/v1/playground/drafts/${bad}`, { origin, body: '{}' })).status, bad).toBe(400);
    expect((await req(h, 'PUT', '/api/v1/playground/drafts/new-one.json', { body: '{}' })).status).toBe(403);
    expect((await req(h, 'PUT', '/api/v1/playground/drafts/new-one.json', { origin: 'https://evil.example', body: '{}' })).status).toBe(403);
    expect((await req(h, 'PUT', '/api/v1/playground/drafts/big.json', { origin, body: 'x'.repeat(256 * 1024 + 1) })).status).toBe(413);
    const ok = await req(h, 'PUT', '/api/v1/playground/drafts/new-one.json', { origin, body: '{"id":"new-one"}' });
    expect(json(ok)).toEqual({ saved: 'new-one.json' });
    expect(readFileSync(join(root, 'data', 'private', 'contests', 'new-one.json'), 'utf8')).toBe('{"id":"new-one"}');
  });

  it('refuses to write when data/private/ is not ignored by git', async () => {
    const h = handlerFor(repo({ ignorePrivate: false }));
    const r = await req(h, 'PUT', '/api/v1/playground/drafts/x.json', { origin: `http://127.0.0.1:${PORT}`, body: '{}' });
    expect(r.status).toBe(409);
    expect(json(r).error.message).toMatch(/could be committed/);
  });

  it('serves the built site: files, index.html for routes, 404 JSON under /api/, no traversal', async () => {
    const h = handlerFor(repo());
    const index = await req(h, 'GET', '/playground');
    expect(index.status).toBe(200);
    expect(index.headers['content-type']).toMatch(/text\/html/);
    expect(String(index.body)).toContain('id="root"');
    expect((await req(h, 'GET', '/assets/app.js')).headers['content-type']).toMatch(/javascript/);
    const api = await req(h, 'GET', '/api/v1/home');
    expect(api.status).toBe(404);
    expect(json(api).error.code).toBe('NOT_FOUND');
    expect(String((await req(h, 'GET', '/../../package.json')).body)).not.toContain('"workspaces"');
  });
});

describe('main', () => {
  it('starts on 127.0.0.1 only and stops', async () => {
    const lines: string[] = [];
    const server = await main(['--no-open', '--port', '0'], { log: (l) => lines.push(l), root: repo(), build: async () => undefined });
    const address = server.address() as { address: string; port: number };
    expect(address.address).toBe('127.0.0.1');
    expect(lines.join('\n')).toMatch(new RegExp(`http://127\\.0\\.0\\.1:${address.port}/playground`));
    expect(lines.join('\n')).toMatch(/synthetic test data: results are not real/);
    await new Promise<void>((r) => server.close(() => r()));
  });

  it('refuses unknown options with exit 2', async () => {
    await expect(main(['--nope'], { log: () => undefined, root: repo(), build: async () => undefined })).rejects.toThrow(/--nope/);
  });
});
