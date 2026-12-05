/** 023 T049: `contest bonuses pool | draw | redraw | seal | show` (ADR-0025, contracts/http-ui-cli.md). */
import { checkSecrets, type Contest, type SecretsFile } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { registerContest, T0 } from '../../apps/worker/test/client.js';
import { resetDb } from '../../apps/worker/test/helpers.js';
import { secretContest, secretsFile } from '../../apps/worker/test/secrets-helpers.js';
import { runAdminCommand } from './commands.js';
import { adminContext, memFiles, type MemFiles } from './test-helpers.js';

const deps = { backups: () => [] };
const FILE = 'data/private/contests/secret-test.json';
const SECRETS = 'data/private/contests/secret-test.secrets.json';
const RULE_TEXT = /Friday at five|Fridays from|Nine o/;

let files: MemFiles;
const run = (...argv: string[]) => runAdminCommand(adminContext(T0, { files }), 'contest', 'bonuses', argv, deps);
const read = <T>(path: string) => JSON.parse(files.store.get(path)!) as T;

beforeEach(async () => {
  await resetDb();
  files = memFiles({ [FILE]: JSON.stringify(secretContest([])) });
});

describe('contest bonuses', () => {
  it('pool lists every kind of rule with an example and its typical coverage', async () => {
    const r = await run('pool');
    expect(r.code).toBe(0);
    expect((r.json as { kind: string }[]).map((x) => x.kind)).toHaveLength(12);
    expect(r.text).toContain('for example "00:00 UTC, every day": 0.069% of the period');
    expect(r.text).toContain('depends on activity');
  });

  it('draw writes the rules to a private file and their fingerprints into the contest; the same seed draws the same rules', async () => {
    const r = await run('draw', FILE, '--spec', '3x1,2x1', '--seed', 'demo');
    expect(r.code, r.text).toBe(0);
    expect(r.text).not.toMatch(/: [a-z].*UTC/); // no descriptions without --show
    const secrets = read<SecretsFile>(SECRETS);
    const contest = read<Contest>(FILE);
    expect(secrets.scopes.map((s) => s.scope)).toEqual(['jan', 'feb']);
    expect(secrets.draw).toMatchObject({ poolVersion: 1, seed: 'demo' });
    expect(contest.secretBonuses!.commitments.map((c) => c.scope)).toEqual(['jan', 'feb']);
    expect((await checkSecrets(contest, secrets)).filter((p) => p.severity === 'error')).toEqual([]);

    const again = await run('draw', FILE, '--spec', '3x1,2x1', '--seed', 'demo', '--force');
    expect(again.code, again.text).toBe(0);
    const second = read<SecretsFile>(SECRETS);
    expect(second.scopes.map((s) => s.rules)).toEqual(secrets.scopes.map((s) => s.rules));
    expect(second.scopes.map((s) => s.salt)).not.toEqual(secrets.scopes.map((s) => s.salt)); // fresh salts every time
  });

  it('refuses a path git would commit, an existing file without --force, and writes nothing on --dry-run', async () => {
    expect((await run('draw', FILE, '--spec', '3x1', '--secrets', 'public/x.json')).code).not.toBe(0);
    const dry = await run('draw', FILE, '--spec', '3x1', '--seed', 'demo', '--dry-run');
    expect(dry.text).toContain('Nothing was written (--dry-run).');
    expect(files.store.has(SECRETS)).toBe(false);
    await run('draw', FILE, '--spec', '3x1', '--seed', 'demo');
    expect((await run('draw', FILE, '--spec', '3x1', '--seed', 'other')).text).toContain('already exists');
  });

  it('redraw changes one period only, with a new salt', async () => {
    await run('draw', FILE, '--spec', '3x1,2x1', '--seed', 'demo');
    const before = read<SecretsFile>(SECRETS);
    const r = await run('redraw', FILE, '--secrets', SECRETS, '--scope', 'feb', '--seed', 'again');
    expect(r.code, r.text).toBe(0);
    const after = read<SecretsFile>(SECRETS);
    expect(after.scopes[0]).toEqual(before.scopes[0]);
    expect(after.scopes[1]!.salt).not.toBe(before.scopes[1]!.salt);
    expect((await checkSecrets(read<Contest>(FILE), after)).filter((p) => p.severity === 'error')).toEqual([]);
  });

  it('seal brings the fingerprints in line with hand-edited rules, and show prints them', async () => {
    files.store.set(SECRETS, JSON.stringify(secretsFile()));
    const r = await run('seal', FILE, '--secrets', SECRETS);
    expect(r.code, r.text).toBe(0);
    expect((await checkSecrets(read<Contest>(FILE), read<SecretsFile>(SECRETS))).filter((p) => p.severity === 'error')).toEqual([]);
    expect(r.text).not.toMatch(RULE_TEXT);
    const shown = await run('show', FILE, '--secrets', SECRETS);
    expect(shown.text).toContain('Friday at five: Fridays from 17:00 to 17:59 UTC');
  });

  it('refuses to draw for a contest already published (amend it instead)', async () => {
    files.store.set(SECRETS, JSON.stringify(secretsFile()));
    await run('seal', FILE, '--secrets', SECRETS);
    await registerContest(read<Contest>(FILE), 'draft', undefined, secretsFile());
    await registerContest(read<Contest>(FILE), 'published');
    const r = await run('redraw', FILE, '--secrets', SECRETS, '--scope', 'jan');
    expect(r.code).not.toBe(0);
    expect(r.text).toContain('contest amend');
  });
});
