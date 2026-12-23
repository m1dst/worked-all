/**
 * 004 T028: a browser-like test client for the Worker's API. It calls the Worker's own `fetch`
 * handler in this isolate (so tests can override bindings such as the Turnstile secret and stub
 * `fetch`), with Origin `https://wa.test`, its own client address, a settable clock
 * (`X-WA-Test-Now`) and its own cookie jar.
 */
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import worker from '../src/index.js';
import type { WorkerEnv } from '../src/env.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { addOverride } from '../src/refdata/lists.js';

export const T0 = Date.UTC(2027, 0, 10, 12) / 1000;
export const HOUR = 3600;
export const DAY = 86_400;

export interface ApiResult {
  status: number;
  headers: Headers;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json: any;
}

let nextIp = 1;

export function client(opts: { ip?: string; now?: number; env?: Partial<WorkerEnv> } = {}) {
  let cookie = '';
  const ip = opts.ip ?? `198.18.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;
  /**
   * 039: the scoring runner's binding is left out unless a test passes it in `env`, so a write here
   * doesn't set the real runner scoring in the background (scoring-wake.test.ts passes it).
   */
  const workerEnv = (): WorkerEnv => {
    const e: WorkerEnv = { ...(env as unknown as WorkerEnv), ...c.envOverrides };
    if (!('SCORING_RUNNER' in c.envOverrides)) delete e.SCORING_RUNNER;
    return e;
  };
  const c = {
    now: opts.now ?? T0,
    ip,
    envOverrides: opts.env ?? {},
    get cookie() {
      return cookie;
    },
    set cookie(v: string) {
      cookie = v;
    },
    /** 027: a request whose response is read as bytes (pictures). */
    async raw(method: string, path: string, extra: Record<string, string> = {}): Promise<{ status: number; headers: Headers; bytes: Uint8Array }> {
      const headers: Record<string, string> = { Origin: 'https://wa.test', 'CF-Connecting-IP': ip, 'X-WA-Test-Now': String(c.now), ...extra };
      if (cookie) headers.Cookie = cookie;
      const ctx = createExecutionContext();
      const request = new Request(`https://wa.test/api/v1${path}`, { method, headers }) as Request<unknown, IncomingRequestCfProperties>;
      const res = await worker.fetch(request, workerEnv(), ctx);
      await waitOnExecutionContext(ctx);
      return { status: res.status, headers: res.headers, bytes: new Uint8Array(await res.arrayBuffer()) };
    },
    async req(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<ApiResult> {
      const headers: Record<string, string> = { Origin: 'https://wa.test', 'CF-Connecting-IP': ip, 'X-WA-Test-Now': String(c.now), ...extra };
      if (cookie) headers.Cookie = cookie;
      const init: RequestInit = { method, headers };
      if (body !== undefined) {
        headers['Content-Type'] ??= 'application/json';
        init.body = typeof body === 'string' ? body : JSON.stringify(body);
      }
      const ctx = createExecutionContext();
      const request = new Request(`https://wa.test/api/v1${path}`, init) as Request<unknown, IncomingRequestCfProperties>;
      const res = await worker.fetch(request, workerEnv(), ctx);
      await waitOnExecutionContext(ctx);
      for (const set of res.headers.getSetCookie?.() ?? []) {
        const [pair] = set.split(';');
        cookie = pair!.endsWith('=') ? '' : pair!;
      }
      const text = await res.text();
      let json: unknown;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = text;
      }
      return { status: res.status, headers: res.headers, json };
    },
    get: (path: string) => c.req('GET', path),
    post: (path: string, body: unknown = {}) => c.req('POST', path, body),
  };
  return c;
}
export type Client = ReturnType<typeof client>;

/** Registers `callsign` (registration mode `open` unless the lists hold it) and returns the signed-in client and key. */
export async function registerAs(callsign: string, opts: Parameters<typeof client>[0] = {}): Promise<{ c: Client; key: string; status: number }> {
  const c = client(opts);
  const r = await c.post('/auth/register', { callsign });
  if (r.status !== 201) throw new Error(`register ${callsign}: ${r.status} ${JSON.stringify(r.json)}`);
  return { c, key: r.json.accessKey as string, status: r.status };
}

export async function setSetting(key: 'registration.mode' | 'club.name' | 'turnstile.siteKey', value: unknown): Promise<void> {
  await env.DB.prepare('INSERT INTO settings (key, value_json, updated_at) VALUES (?1, ?2, 0) ON CONFLICT (key) DO UPDATE SET value_json = ?2')
    .bind(key, JSON.stringify(value))
    .run();
}

/** Loads the 003 lists: members as plain callsigns, invited as `{ value, group }`. */
export async function loadLists(lists: { members?: string[]; invited?: { value: string; group: string }[] }, at = T0 - 30 * DAY): Promise<void> {
  const store = createD1RefStore(env.DB);
  for (const m of lists.members ?? []) await addOverride(store, { list: 'members', call: m, from: at, reason: 'test', author: 'test', now: at });
  for (const i of lists.invited ?? [])
    await addOverride(store, { list: 'invited', call: i.value, group: i.group, from: at, reason: 'test', author: 'test', now: at });
}

/** Registers a rules document in the contest registry through the organiser command (004 T046). */
export async function registerContest(doc: object, status: 'draft' | 'published' | 'open' | 'closed', now = T0 - DAY, secrets?: object): Promise<void> {
  const r = await registerContestResult(doc, status, now, secrets);
  if (r.code !== 0) throw new Error(`contest register: ${r.text}`);
}

/** 023: as registerContest, returning the command's result (for refusals), optionally with a secrets file. */
export async function registerContestResult(doc: object, status: 'draft' | 'published' | 'open' | 'closed', now = T0 - DAY, secrets?: object) {
  const { runCommand } = await import('../../../scripts/refdata/commands.js');
  const r = await runCommand(
    {
      store: createD1RefStore(env.DB),
      now,
      actor: 'test',
      fetch: (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch,
      readFile: async (path: string) => JSON.stringify(path === 'secrets.json' ? secrets : doc),
    },
    ['contest', 'register', 'contest.json', '--status', status, ...(secrets ? ['--secrets', 'secrets.json'] : []), '--reason', 'test'],
  );
  return r;
}
