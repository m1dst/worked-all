/** Component-test helper: a fake `/api/v1` behind `fetch`, answering by method and path. */
import { vi } from 'vitest';

export type Route = (body: unknown, url: URL) => { status?: number; json?: unknown; headers?: Record<string, string> } | undefined;

export function fakeApi(routes: Record<string, Route>) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'https://wa.test');
    const method = init?.method ?? 'GET';
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });
    const handler = routes[`${method} ${path}`];
    const r = handler?.(body, url);
    if (!r) return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: `No fake for ${method} ${path}` }, requestId: 't' }), { status: 404 });
    return new Response(JSON.stringify(r.json ?? {}), { status: r.status ?? 200, headers: { 'Content-Type': 'application/json', ...r.headers } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

export const apiError = (status: number, code: string, message: string, details?: Record<string, unknown>, headers?: Record<string, string>) => ({
  status,
  json: { error: { code, message, ...(details ? { details } : {}) }, requestId: 't' },
  ...(headers ? { headers } : {}),
});

export const PRINCIPAL = { callsign: 'G4OED', aliases: [], status: 'active', sessionExpiresAt: '2027-02-09T12:00:00Z' };
export const CONFIG = { clubName: 'Test Club', registrationMode: 'lists' };
export const KEY = 'WA-0123-4567-89AB-CDEF-GHJK-MNPQ-RS';
