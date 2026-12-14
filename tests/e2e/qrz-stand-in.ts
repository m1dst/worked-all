/**
 * 032 T016: a stand-in for the QRZ Logbook API, for end-to-end tests only. The e2e server starts it
 * next to `wrangler dev` and points the Worker at it with QRZ_API_URL, which the Worker honours only
 * for requests to this machine (apps/worker/src/qrz/endpoint.ts).
 *
 * It answers ACTION=FETCH with the option grammar the kit builds (MAX, AFTERLOGID, MODSINCE, BETWEEN,
 * TYPE:LOGIDS) and replies as QRZ does: `RESULT=OK&COUNT=n&ADIF=…`, entity-encoded. The logbook is
 * made from the key, so each test owns its own:
 *   E2E-<CALLSIGN>-<COUNT>   a synthetic log of COUNT contacts logged by CALLSIGN (scripts/make-test-log.ts)
 *   BAD-…                    refused (RESULT=AUTH)
 *   DOWN-…                   an HTTP 503
 * Logs are synthetic; no real contacts and no real keys.
 */
import { createServer, type Server } from 'node:http';
import { makeTestRecords } from '../../scripts/make-test-log.js';

/** Log ids start here, so a test can tell them from row ids. */
export const FIRST_LOGID = 7001;
/** Every stand-in record was last changed on this day. */
const MODIFIED = '2027-11-30';

type Rec = Record<string, string>;

function logbook(key: string): { logid: number; rec: Rec }[] | null {
  const m = /^E2E-([A-Z0-9]+)-(\d{1,5})$/.exec(key);
  if (!m) return null;
  const call = m[1]!;
  let seed = 7;
  for (const ch of call) seed = (seed * 31 + ch.charCodeAt(0)) % 1_000_003;
  return makeTestRecords({ count: Number(m[2]), seed, call }).map((rec, i) => ({ logid: FIRST_LOGID + i, rec: { ...rec } }));
}

const field = (k: string, v: string) => `<${k.toLowerCase()}:${v.length}>${v}`;
const entities = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const isoDay = (adifDate: string) => `${adifDate.slice(0, 4)}-${adifDate.slice(4, 6)}-${adifDate.slice(6, 8)}`;

/** One reply body for one FETCH, as QRZ would send it. */
export function answer(form: URLSearchParams): { status: number; body: string } {
  const key = (form.get('KEY') ?? '').trim().toUpperCase();
  if (key.startsWith('DOWN-')) return { status: 503, body: 'Service Unavailable' };
  if (form.get('ACTION') !== 'FETCH') return { status: 200, body: 'RESULT=FAIL&REASON=unsupported action' };
  const book = key.startsWith('BAD-') ? null : logbook(key);
  if (!book) return { status: 200, body: 'RESULT=AUTH&REASON=invalid api key' };

  let max = 250;
  let after = 0;
  let modSince: string | null = null;
  let between: [string, string] | null = null;
  let logidsOnly = false;
  for (const part of (form.get('OPTION') ?? '').split(',').filter(Boolean)) {
    const [name, value = ''] = part.split(':');
    if (name === 'MAX') max = Number(value);
    else if (name === 'AFTERLOGID') after = Number(value);
    else if (name === 'MODSINCE') modSince = value;
    else if (name === 'BETWEEN') between = value.split('+') as [string, string];
    else if (name === 'TYPE' && value === 'LOGIDS') logidsOnly = true;
    else return { status: 200, body: `RESULT=FAIL&REASON=bad option` };
  }
  const page = book
    .filter((r) => r.logid >= after)
    .filter(() => modSince === null || modSince <= MODIFIED)
    .filter((r) => !between || (isoDay(r.rec.QSO_DATE!) >= between[0] && isoDay(r.rec.QSO_DATE!) <= between[1]))
    .slice(0, max);
  if (page.length === 0) return { status: 200, body: 'RESULT=FAIL&REASON=no log entries found&COUNT=0' };
  if (logidsOnly) return { status: 200, body: `RESULT=OK&COUNT=${page.length}&LOGIDS=${page.map((r) => r.logid).join(',')}` };
  const adif = page
    .map(
      (r) =>
        Object.entries(r.rec)
          .map(([k, v]) => field(k, v))
          .join('') +
        field('APP_QRZLOG_LOGID', String(r.logid)) +
        '<eor>',
    )
    .join('\n');
  return { status: 200, body: `RESULT=OK&COUNT=${page.length}&ADIF=${entities(adif)}` };
}

/** Starts the stand-in on 127.0.0.1:port; its API address is `http://127.0.0.1:<port>/api`. */
export function startQrzStandIn(port: number): Promise<Server> {
  const server = createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/api') {
      res.writeHead(404).end();
      return;
    }
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => {
      body += chunk;
      if (body.length > 8192) req.destroy();
    });
    req.on('end', () => {
      const r = answer(new URLSearchParams(body));
      res.writeHead(r.status, { 'content-type': 'text/plain; charset=utf-8' }).end(r.body);
    });
  });
  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => ok(server));
  });
}
