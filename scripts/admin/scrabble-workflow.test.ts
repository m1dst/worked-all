/**
 * 023 T051 (SC-003, quickstart §2): a new Scrabble year from the template, as an organiser runs it:
 * contest new, bonuses draw, check the secrets, the rules page (secret, then as revealed), a preview
 * that scores the bonuses, and the draft registered with its secrets.
 */
import { env } from 'cloudflare:test';
import { checkSecrets, type Contest, type SecretsFile } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { T0 } from '../../apps/worker/test/client.js';
import { setupWae } from '../../apps/worker/test/scoring-helpers.js';
import { runAdminCommand } from './commands.js';
import { adminContext, memFiles, type MemFiles } from './test-helpers.js';

const deps = { backups: () => [] };
const FILE = 'data/private/contests/scrabble-test.json';
const SECRETS = 'data/private/contests/scrabble-test.secrets.json';
let files: MemFiles;
const admin = (group: string, command: string, ...argv: string[]) => runAdminCommand(adminContext(T0, { files }), group, command, argv, deps);

beforeEach(async () => {
  await setupWae(['G0TST']);
  files = memFiles();
});

describe('a new Scrabble year from the template', () => {
  it('new → draw → check → rules → preview → draft, without writing a bonus rule by hand', async () => {
    const made = await admin('contest', 'new', '--from', 'scrabble-template', '--id', 'scrabble-test', '--year', '2027', '--title', 'Scrabble test');
    expect(made.code, made.text).toBe(0);

    const drawn = await admin('contest', 'bonuses', 'draw', FILE, '--spec', '3x1,2x1', '--seed', 'demo');
    expect(drawn.code, drawn.text).toBe(0);
    const contest = JSON.parse(files.store.get(FILE)!) as Contest;
    const secrets = JSON.parse(files.store.get(SECRETS)!) as SecretsFile;
    // Months keep their ids when the contest moves year, so the commitments match.
    expect(contest.secretBonuses!.commitments.map((c) => c.scope)).toEqual(contest.period.segments!.map((s) => s.id));
    expect((await checkSecrets(contest, secrets)).filter((p) => p.severity === 'error')).toEqual([]);

    const plain = await admin('contest', 'rules', FILE);
    expect(plain.text).toContain('This contest has secret bonuses.');
    for (const r of secrets.scopes.flatMap((s) => s.rules)) expect(plain.text).not.toContain(r.description);
    const revealed = await admin('contest', 'rules', FILE, '--secrets', SECRETS, '--as-revealed');
    const one = secrets.scopes[0]!.rules[0]!;
    expect(revealed.text).toContain(`| ${one.label} | ${one.description.charAt(0).toUpperCase()}${one.description.slice(1)} | ×${one.times} |`);

    // A log with a contact in January's ×3 window: the preview scores it with the secrets file.
    const jan = secrets.scopes.find((s) => s.scope === 'jan')!.rules.find((r) => r.times === 3)!;
    const minute = firstMinute(jan.when, Date.UTC(2027, 0, 1) / 1000, Date.UTC(2027, 1, 1) / 1000);
    const d = new Date(minute * 1000).toISOString();
    const f = (k: string, v: string) => `<${k}:${v.length}>${v}`;
    const record = [
      f('STATION_CALLSIGN', 'G0TST'),
      f('CALL', 'K1ABC'),
      f('QSO_DATE', d.slice(0, 10).replaceAll('-', '')),
      f('TIME_ON', d.slice(11, 16).replace(':', '')),
      f('BAND', bandFor(jan.when)),
      f('MODE', modeFor(jan.when)),
    ];
    files.store.set('data/private/logs/g0tst.adi', `<EOH>\n${record.join(' ')} <EOR>\n`);
    const preview = await admin('contest', 'preview', FILE, '--logs', 'data/private/logs', '--secrets', SECRETS);
    expect(preview.code, preview.text).toBe(0);
    expect(preview.text).toContain('Secret bonuses: applied, from the secrets file given.');
    const janBoard = (preview.json as { boards: { id: string; rows: { total: number }[] }[] }).boards.find((b) => b.id === 'jan')!;
    expect(janBoard.rows[0]!.total).toBe(39);

    const draft = await admin('contest', 'draft', FILE, '--secrets', SECRETS, '--reason', 'next year');
    expect(draft.code, draft.text).toBe(0);
    expect((await env.DB.prepare("SELECT count(*) AS n FROM contest_secrets WHERE contest_id = 'scrabble-test'").first<{ n: number }>())!.n).toBe(11);
  });
});

/** The first minute in [start, end) a drawn rule matches (band and mode rules match any minute). */
function firstMinute(when: unknown, start: number, end: number): number {
  const w = JSON.stringify(when);
  if (w.includes('"band"') || w.includes('"modeGroup"')) return start + 12 * 3600;
  for (let t = start; t < end; t += 60) if (matches(when as Record<string, Record<string, unknown>>, new Date(t * 1000))) return t;
  throw new Error(`no minute matches ${w}`);
}
function matches(when: Record<string, Record<string, unknown>>, d: Date): boolean {
  const v: Record<string, number | string> = {
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    weekday: ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][d.getUTCDay()]!,
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    nthWeekdayOfMonth: Math.ceil(d.getUTCDate() / 7),
    dayFromMonthEnd: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate() - d.getUTCDate() + 1,
  };
  return Object.entries(when).every(([f, cond]) =>
    Object.entries(cond).every(([op, x]) =>
      op === 'eq'
        ? v[f] === x
        : op === 'in'
          ? (x as unknown[]).includes(v[f])
          : op === 'mod'
            ? Number(v[f]) % (x as number[])[0]! === (x as number[])[1]
            : false,
    ),
  );
}
const bandFor = (when: unknown) => (when as { band?: { eq?: string } }).band?.eq ?? '20m';
const modeFor = (when: unknown) => ((when as { modeGroup?: { eq?: string } }).modeGroup?.eq === 'DATA' ? 'FT8' : 'CW');
