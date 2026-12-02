/**
 * Reference data for the browser preview (005 US1). Versions never change, so responses are
 * cached immutably: the country table publicly (it's public data, credited to AD1C), lists
 * privately and only for signed-in entrants (003 FR-019).
 */
import { API_SECURITY_HEADERS, jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import type { WorkerEnv } from '../../env.js';
import { auth } from '../../identity.js';
import { listSnapshot, listVersionExists } from '../../refdata/contest-policy.js';
import { createD1RefStore } from '../../refdata/d1-store.js';
import { codes } from '../errors.js';

const IMMUTABLE = 'max-age=31536000, immutable';

async function country(c: RequestContext<WorkerEnv>): Promise<Response> {
  const id = c.params.version!;
  if (!/^[\w.-]{1,40}$/.test(id)) throw codes.fail('NOT_FOUND', 'No such country file version.');
  const v = await createD1RefStore(c.env.DB).getVersion(id, { compiled: true });
  if (!v?.compiledJson) throw codes.fail('NOT_FOUND', 'No such country file version.');
  const source = { name: 'AD1C country files', url: 'https://www.country-files.com/', version: v.marker };
  // The compiled table is spliced in as text: parsing ≈266 KB only to serialise it again would cost CPU.
  const body = `{"version":${JSON.stringify(v.id)},"source":${JSON.stringify(source)},"table":${v.compiledJson}}`;
  return new Response(body, {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, ${IMMUTABLE}`, ...API_SECURITY_HEADERS },
  });
}

async function list(c: RequestContext<WorkerEnv>): Promise<Response> {
  await auth.requireSession(c);
  const { name, revision } = c.params as { name: string; revision: string };
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(name) || !/^[\w.-]{1,40}$/.test(revision)) throw codes.fail('NOT_FOUND', 'No such list version.');
  const store = createD1RefStore(c.env.DB);
  const version = `${name}@${revision}`;
  if (!(await listVersionExists(store, version))) throw codes.fail('NOT_FOUND', 'No such list version.');
  return jsonResponse(await listSnapshot(store, version), { cache: `private, ${IMMUTABLE}` });
}

export function registerRefdataRoutes(router: Router<WorkerEnv>): void {
  router.get('/refdata/country/:version', country);
  router.get('/refdata/lists/:name/:revision', list);
}
