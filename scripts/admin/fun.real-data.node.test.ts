/**
 * 026 T034 (SC-001, SC-002): the fun awards for Scrabble 2026, worked out from the 21 members' real
 * logs imported into a fresh local D1, against the reference figures computed from the club's QSO
 * export (data/private/scrabble-2026/fun-reference.json).
 *
 * The data is private and never committed; the test is skipped unless it exists locally, with the
 * real AD1C country file in .cache/cty.dat. It prints only the public award winners and counts.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openD1, wranglerRunner } from '@sdarc/radio-kit/ops';
import { afterAll, describe, expect, it } from 'vitest';
import { runAllStages } from '../../apps/worker/src/refdata/country-stages.js';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { addOverride } from '../../apps/worker/src/refdata/lists.js';
import { funPreview } from '../../apps/worker/src/results/fun.js';
import { readSource } from '../../apps/worker/src/rerun/source.js';
import { runImport } from '../../apps/worker/src/rerun/run.js';
import { runCommand } from '../refdata/commands.js';

const DIR = 'data/private/scrabble-2026';
const CTY = '.cache/cty.dat';
const REF = join(DIR, 'fun-reference.json');
const available = existsSync(join(DIR, 'entrants.json')) && existsSync(REF) && existsSync(CTY);

const CONFIG = 'apps/worker/wrangler.test.jsonc';
const DB = 'worked-all-test';
const at = (iso: string) => Date.parse(iso) / 1000;
const SETUP_AT = at('2025-12-01T12:00:00Z');
const RERUN_NOW = at('2026-12-11T12:00:00Z');

interface Reference {
  kind: string;
  winners: string[];
  measure: number;
}

describe.skipIf(!available)('real data: the fun awards for Scrabble 2026', () => {
  const root = mkdtempSync(join(tmpdir(), 'wa-fun-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  // Measured 2026-12-11: 16 kinds given and 12 of 17 winners match. Each difference comes from the
  // logs (no IOTA or CQZ fields, one log without MY_GRIDSQUARE, a junk mode); see research.md
  // "Differences from the reference". SC-002's 15 waits on the owner's decision.
  it('gives 16 kinds (no IOTA in the logs), and at least 12 winners match the reference', async () => {
    const migrated = await wranglerRunner(['d1', 'migrations', 'apply', DB, '--local', '--persist-to', root, '-c', CONFIG]);
    expect(migrated.code, migrated.stderr).toBe(0);
    const { db, dispose } = await openD1({ configPath: CONFIG, binding: 'DB', remote: false, persistTo: join(root, 'v3') });
    try {
      const store = createD1RefStore(db);
      const offline = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
      const stages = await runAllStages({
        store,
        now: SETUP_AT - 40 * 86_400,
        fetch: offline,
        cursor: null,
        text: readFileSync(CTY, 'utf8'),
        sourceUrl: 'import:cty.dat',
      });
      expect(stages.at(-1)?.outcome).toBe('applied');
      const members = JSON.parse(readFileSync(join(DIR, 'lists/members.json'), 'utf8')) as { entries: { value: string; group?: string }[] };
      for (const m of members.entries)
        await addOverride(store, {
          list: 'members',
          call: m.value,
          ...(m.group ? { group: m.group } : {}),
          from: SETUP_AT - 86_400,
          reason: 'test',
          author: 'test',
          now: SETUP_AT,
        });
      const rules = readFileSync('contests/presets/scrabble-2026.json', 'utf8');
      const reg = await runCommand({ store, now: SETUP_AT, actor: 'test', fetch: offline, readFile: async () => rules }, [
        'contest',
        'register',
        'contest.json',
        '--status',
        'open',
        '--reason',
        'test',
      ]);
      expect(reg.code, reg.text).toBe(0);
      await db.prepare("UPDATE contests SET status = 'judging' WHERE id = 'scrabble-2026'").run();

      const logs = Object.fromEntries(
        readdirSync(DIR)
          .filter((f) => /^log-.+\.adi$/i.test(f))
          .map((f) => [f, readFileSync(join(DIR, f), 'utf8')]),
      );
      const imported = await runImport(db, store, {
        contestId: 'scrabble-2026',
        source: await readSource({ entrants: readFileSync(join(DIR, 'entrants.json'), 'utf8'), logs }),
        now: RERUN_NOW,
        organiser: 'test',
        reason: 'test',
        budget: 10_000_000,
      });
      expect(imported.done).toBe(true);

      const p = (await funPreview(db, store, 'scrabble-2026', RERUN_NOW + 3600))!;
      const ref = JSON.parse(readFileSync(REF, 'utf8')) as Reference[];
      let matched = 0;
      const lines: string[] = [];
      for (const r of ref) {
        const k = p.kinds.find((x) => x.kind === r.kind)!;
        const site = k.given ? k.winners.map((w) => w.callsign) : [];
        const measure = k.given ? k.winners[0]!.measure : null;
        const same = site.join(',') === r.winners.join(',');
        if (same) matched++;
        lines.push(
          `${same ? '=' : '≠'} ${k.label}: site ${site.join(', ') || '—'} (${measure ?? (k.given ? '' : k.reason)}); reference ${r.winners.join(', ')} (${r.measure})`,
        );
      }
      console.log(
        `Scrabble 2026 fun awards: ${p.kinds.filter((k) => k.given).length} of 17 given; ${matched} of ${ref.length} winners match the reference.\n${lines.join('\n')}`,
      );
      expect(p.entrants).toBe(21);
      expect(p.kinds.filter((k) => !k.given).map((k) => k.kind)).toEqual(['island-hopper']);
      expect(matched).toBeGreaterThanOrEqual(12);
    } finally {
      await dispose();
    }
  }, 900_000);
});
