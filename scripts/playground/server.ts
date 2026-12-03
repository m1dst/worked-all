/**
 * The local playground's server (010 US5; research R9; contracts/http.md, local routes): the built
 * site and the few reads the playground needs, from this computer only. It needs no Cloudflare
 * account, sign-in or network. Drafts are read and written only under `data/private/contests/`,
 * and only when git ignores that folder (008 FR-023).
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileCountryTable, parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { SHIPPED_LISTS } from '@worked-all/refdata';
import { UsageError } from '../admin/args.js';
import { isPrivatePath } from '../admin/files.js';

export const DRAFTS = join('data', 'private', 'contests');
const DRAFT_NAME = /^[a-z0-9-]{1,64}\.json$/;
const MAX_BODY = 256 * 1024;
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' };

export interface Country {
  version: string;
  synthetic: boolean;
  /** `{"version":…,"table":…}` as the site's endpoint sends it. */
  body: string;
}

/** The country table, compiled once: `.cache/cty.dat` when present, else the synthetic test file. */
export function loadCountry(root: string, synthetic: URL | string): Country {
  const real = join(root, '.cache', 'cty.dat');
  const isReal = existsSync(real);
  const text = readFileSync(isReal ? real : synthetic, 'utf8');
  const parsed = parseCountryFile(text, { source: isReal ? 'cty.dat' : 'cty-test.dat' });
  const version = isReal ? (parsed.version?.id ?? parsed.version?.date ?? 'local') : 'SYNTHETIC';
  return { version, synthetic: !isReal, body: JSON.stringify({ version, table: compileCountryTable(parsed) }) };
}

export interface Request {
  method: string;
  url: string;
  headers: Record<string, string | undefined>;
  body: string;
}
export interface Response {
  status: number;
  headers: Record<string, string>;
  body: string | Buffer;
}
export type Handler = (r: Request) => Promise<Response>;

const out = (status: number, body: unknown): Response => ({
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', ...SECURITY },
  body: JSON.stringify(body),
});
const fail = (status: number, code: string, message: string) => out(status, { error: { code, message } });

export function createHandler(o: { root: string; port: number; country: Country }): Handler {
  const dist = resolve(o.root, 'apps', 'web', 'dist');
  const drafts = resolve(o.root, DRAFTS);
  const hosts = new Set([`127.0.0.1:${o.port}`, `localhost:${o.port}`]);
  const origins = new Set([...hosts].map((h) => `http://${h}`));

  return async (r) => {
    if (!hosts.has(r.headers.host ?? '')) return fail(421, 'WRONG_HOST', 'This server only answers on this computer.');
    const url = new URL(r.url, `http://${r.headers.host}`);
    const path = decodeURIComponent(url.pathname);

    if (path === '/api/v1/playground' && r.method === 'GET')
      return out(200, {
        local: true,
        synthetic: o.country.synthetic,
        country: { version: o.country.version },
        lists: Object.entries(SHIPPED_LISTS).map(([name, l]) => ({ name, version: `${name}@${l.version}` })),
        contests: [],
      });
    const country = /^\/api\/v1\/refdata\/country\/([^/]+)$/.exec(path);
    if (country && r.method === 'GET')
      return country[1] === o.country.version
        ? { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', ...SECURITY }, body: o.country.body }
        : fail(404, 'NOT_FOUND', 'No such country file version.');
    if (path === '/api/v1/playground/drafts' && r.method === 'GET') {
      const list = existsSync(drafts)
        ? readdirSync(drafts)
            .filter((f) => DRAFT_NAME.test(f))
            .map((name) => {
              let title: string | undefined;
              try {
                const t = (JSON.parse(readFileSync(join(drafts, name), 'utf8')) as { title?: unknown }).title;
                if (typeof t === 'string') title = t;
              } catch {
                /* not JSON: listed without a title */
              }
              return { name, ...(title ? { title } : {}), modifiedAt: statSync(join(drafts, name)).mtime.toISOString() };
            })
            .sort((a, b) => a.name.localeCompare(b.name))
        : [];
      return out(200, { drafts: list });
    }
    const draft = /^\/api\/v1\/playground\/drafts\/(.+)$/.exec(path);
    if (draft) {
      const name = draft[1]!;
      if (!DRAFT_NAME.test(name)) return fail(400, 'BAD_NAME', 'Draft names are lower-case letters, digits and hyphens, ending .json.');
      const file = join(drafts, name);
      if (r.method === 'GET')
        return existsSync(file)
          ? { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8', ...SECURITY }, body: readFileSync(file) }
          : fail(404, 'NOT_FOUND', 'No such draft.');
      if (r.method === 'PUT') {
        if (!origins.has(r.headers.origin ?? '')) return fail(403, 'CSRF_REJECTED', 'Drafts are saved only from this computer’s playground page.');
        if (Buffer.byteLength(r.body) > MAX_BODY) return fail(413, 'PAYLOAD_TOO_LARGE', 'A rules document can be at most 256 KB.');
        if (!(await isPrivatePath(file)))
          return fail(409, 'NOT_PRIVATE', `${DRAFTS} isn’t ignored by git, so a draft there could be committed. Add data/private/ to .gitignore.`);
        writeFileSync(file, r.body);
        return out(200, { saved: name });
      }
      return fail(405, 'METHOD_NOT_ALLOWED', 'GET or PUT only.');
    }
    if (path.startsWith('/api/')) return fail(404, 'NOT_FOUND', 'The local playground answers only the playground’s requests.');

    // The built site: a file, or index.html for the app's routes. Never outside dist.
    const target = resolve(dist, `.${path}`);
    const inside = target === dist || target.startsWith(dist + sep);
    const file = inside && existsSync(target) && statSync(target).isFile() ? target : join(dist, 'index.html');
    if (!existsSync(file)) return fail(500, 'NOT_BUILT', 'The site isn’t built: run npm run playground -- --rebuild.');
    return { status: 200, headers: { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', ...SECURITY }, body: readFileSync(file) };
  };
}

export interface MainDeps {
  log?: (line: string) => void;
  root?: string;
  /** Builds the site when it is missing or older than its sources. */
  build?: (force: boolean) => Promise<void>;
  open?: (url: string) => void;
}

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SYNTHETIC = fileURLToPath(new URL('../../contests/presets/__fixtures__/_shared/cty-test.dat', import.meta.url));

function listen(server: Server, port: number): Promise<number> {
  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', fail);
      ok((server.address() as { port: number }).port);
    });
  });
}

export async function main(argv: string[], deps: MainDeps = {}): Promise<Server> {
  let port = 8790;
  let open = true;
  let rebuild = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--no-open') open = false;
    else if (a === '--rebuild') rebuild = true;
    else if (a === '--port') {
      port = Number(argv[++i]);
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new UsageError('--port needs a port number.');
    } else throw new UsageError(`Unknown option ${a}. Usage: npm run playground -- [--port <n>] [--no-open] [--rebuild]`);
  }
  const log = deps.log ?? console.log;
  const root = deps.root ?? ROOT;
  await (deps.build ?? (async () => undefined))(rebuild);
  const country = loadCountry(root, SYNTHETIC);
  let handler: Handler = async () => fail(503, 'STARTING', 'Starting.');
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size <= MAX_BODY + 1) chunks.push(c);
    });
    req.on('end', () => {
      void handler({
        method: req.method ?? 'GET',
        url: req.url ?? '/',
        headers: req.headers as Record<string, string>,
        body: Buffer.concat(chunks).toString('utf8'),
      }).then((r) => {
        res.writeHead(r.status, r.headers);
        res.end(r.body);
      });
    });
  });
  let bound = -1;
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      bound = await listen(server, port === 0 ? 0 : port + attempt);
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE' || port === 0) throw e;
    }
  }
  if (bound < 0) throw new Error(`No free port from ${port}.`);
  handler = createHandler({ root, port: bound, country });
  const url = `http://127.0.0.1:${bound}/playground`;
  log(`Rules playground: ${url}`);
  log(
    country.synthetic
      ? 'Country data: synthetic test data: results are not real. Put the real cty.dat in .cache/ for real scoring.'
      : `Country data: cty.dat ${country.version} from .cache/cty.dat`,
  );
  log(`Drafts: ${DRAFTS}${sep} (git-ignored). Ctrl+C stops the playground.`);
  if (open) deps.open?.(url);
  return server;
}
