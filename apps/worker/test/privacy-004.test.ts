/**
 * 004 T078 (SC-003; FR-031, FR-032; constitution VII): after a scripted season, no access key,
 * recovery code, session token, plain client address, name or email is in any table, log line or
 * export. Only `sha256:` verifiers and 32-hex client-address hashes may appear.
 */
import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import wae2027 from '../../../contests/presets/wae-2027.json';
import { runCommand } from '../../../scripts/entrants/commands.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { syncFromText } from '../src/refdata/sync-job.js';
import { client, DAY, registerContest, T0 } from './client.js';

const SHEET = [
  'Name,Callsign,Email,Phone',
  'Alice Liddell,M1DST,alice@wonder.example.test,07700 900123',
  'Bob Fairweather,G4OED,bob.f@mail.example.test,01632 960001',
  'Carol Singer,M0ABC,carol@example.test,',
].join('\n');
const PERSONAL = [
  'Alice Liddell',
  'alice@wonder.example.test',
  '07700 900123',
  'Bob Fairweather',
  'bob.f@mail.example.test',
  'Carol Singer',
  'carol@example.test',
];

let logs: string[] = [];
beforeEach(() => {
  logs = [];
  for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const)
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(' ')));
});
afterEach(() => vi.restoreAllMocks());

async function everyStoredValue(): Promise<string> {
  const tables = (
    await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'",
    ).all<{ name: string }>()
  ).results;
  return (await Promise.all(tables.map(async (t) => JSON.stringify((await env.DB.prepare(`SELECT * FROM "${t.name}"`).all()).results)))).join('\n');
}
const raw = (k: string) => k.replace(/^WA-/, '').replaceAll('-', '');

describe('privacy after a season (SC-003)', () => {
  it('stores and logs no secrets, client addresses or personal data', async () => {
    await syncFromText(createD1RefStore(env.DB), { list: 'members', source: 'members-csv' }, { text: SHEET, column: 'Callsign', now: T0 - DAY });
    await registerContest(wae2027, 'open');
    const secrets: string[] = [];
    const ips = ['203.0.113.77', '2001:db8::42', '198.51.100.9'];

    const a = client({ ip: ips[0]! });
    const reg = await a.post('/auth/register', { callsign: 'M1DST' });
    secrets.push(raw(reg.json.accessKey), a.cookie.split('=')[1]!);
    await a.post('/contests/wae-2027/entry', {});
    await a.post('/me/aliases', { callsign: 'M7DST' });
    const rot = await a.post('/auth/rotate-key');
    secrets.push(raw(rot.json.accessKey));
    const b = client({ ip: ips[1]! });
    await b.post('/auth/login', { callsign: 'M1DST', accessKey: rot.json.accessKey });
    secrets.push(b.cookie.split('=')[1]!);
    await b.post('/auth/login', { callsign: 'M1DST', accessKey: 'WA-0000-0000-0000-0000-0000-0000-00' });

    const g = client({ ip: ips[2]! });
    const gReg = await g.post('/auth/register', { callsign: 'G4OED' });
    secrets.push(raw(gReg.json.accessKey));
    const issued = await runCommand({ db: env.DB, now: T0, actor: 'org' }, ['recovery', 'issue', 'G4OED', '--reason', 'lost']);
    const code = (issued.json as { code: string }).code;
    secrets.push(raw(code));
    const rec = await client({ ip: ips[2]! }).post('/auth/recover', { callsign: 'G4OED', recoveryCode: code });
    secrets.push(raw(rec.json.accessKey));
    const exportText = JSON.stringify((await a.get('/me/export')).json);
    await g.post('/me/delete', { confirmCallsign: 'G4OED' });

    const stored = await everyStoredValue();
    const everything = [stored, logs.join('\n'), exportText, issued.text.replace(code, '')].join('\n');
    for (const s of secrets) expect(everything, `secret ${s.slice(0, 6)}… leaked`).not.toContain(s);
    for (const ip of ips) expect(everything, `address ${ip} leaked`).not.toContain(ip);
    for (const p of PERSONAL) expect(everything, `"${p}" leaked`).not.toContain(p);
    // What may appear: verifiers and short address hashes.
    expect(stored).toMatch(/sha256:[0-9a-f]{64}/);
    expect(
      (await env.DB.prepare("SELECT bucket FROM rate_limits WHERE bucket LIKE 'register-ip:%'").all<{ bucket: string }>()).results.every((r) =>
        /^register-ip:[0-9a-f]{32}$/.test(r.bucket),
      ),
    ).toBe(true);
    // Players hold a callsign and status, nothing else personal.
    expect(Object.keys((await env.DB.prepare('SELECT * FROM players LIMIT 1').first())!)).toEqual([
      'id',
      'callsign',
      'status',
      'created_at',
      'updated_at',
      'wrapped_choice',
    ]);
  });
});
