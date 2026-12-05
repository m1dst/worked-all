/** 008 T010 (US2 AS2–AS5; FR-007, FR-008): check, rules, draft and publish. */
import { env } from 'cloudflare:test';
import { compileContest, renderRules, rulesViewToMarkdown, validateContest } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { refDataFor, currentVersionsFor } from '../../apps/worker/src/refdata/contest-policy.js';
import { T0 } from '../../apps/worker/test/client.js';
import { setupWae, wae2027 } from '../../apps/worker/test/scoring-helpers.js';
import { contestCheck, contestDraft, contestPublish, contestRules } from './contest.js';
import { adminContext, memFiles } from './test-helpers.js';

const next = {
  ...wae2027,
  id: 'wae-2028',
  title: 'Worked All Europe 2028',
  period: { start: '2028-01-01T00:00:00Z', end: '2028-12-01T00:00:00Z', uploadsCloseAt: '2028-12-05T00:00:00Z' },
};
const broken = { ...next, id: 'broken-2028', period: { start: '2028-12-01T00:00:00Z', end: '2028-01-01T00:00:00Z', uploadsCloseAt: '2028-12-05T00:00:00Z' } };

const files = () =>
  memFiles({
    'data/private/contests/wae-2028.json': JSON.stringify(next),
    'data/private/contests/broken-2028.json': JSON.stringify(broken),
    'data/private/contests/not-json.json': '{',
  });

const status = async (id: string) => (await env.DB.prepare('SELECT status FROM contests WHERE id = ?1').bind(id).first<{ status: string }>())?.status;

describe('contest check, rules, draft and publish', () => {
  beforeEach(() => setupWae(['G4OED']));

  it('check prints "valid" or every issue with its JSON pointer; exit 1 on errors', async () => {
    const ctx = adminContext(T0, { files: files() });
    const good = await contestCheck(ctx, ['data/private/contests/wae-2028.json']);
    expect(good.code).toBe(0);
    expect(good.text).toMatch(/✓ data\/private\/contests\/wae-2028.json: valid/);
    const bad = await contestCheck(ctx, [
      'data/private/contests/wae-2028.json',
      'data/private/contests/broken-2028.json',
      'data/private/contests/not-json.json',
    ]);
    expect(bad.code).toBe(1);
    expect(bad.text).toMatch(/✗ data\/private\/contests\/broken-2028.json\n {4}error {3}\/period/);
    expect(bad.text).toMatch(/not readable as JSON/);
    expect((bad.json as { valid: boolean }[]).map((x) => x.valid)).toEqual([true, false, false]);
  });

  it('023: notes secret bonuses still to be drawn, without making the file invalid', async () => {
    const undrawn = { ...next, id: 'undrawn-2028', secretBonuses: { multipliers: [2, 3], commitments: [] } };
    const ctx = adminContext(T0, { files: memFiles({ 'data/private/contests/undrawn-2028.json': JSON.stringify(undrawn) }) });
    const r = await contestCheck(ctx, ['data/private/contests/undrawn-2028.json']);
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/✓ data\/private\/contests\/undrawn-2028.json: valid\n {4}notice {2}\/secretBonuses\/commitments: SECRETS_NOT_DRAWN/);
    expect((r.json as { notices?: { code: string }[] }[])[0]!.notices).toEqual([{ code: 'SECRETS_NOT_DRAWN', path: '/secretBonuses/commitments' }]);
  });

  it("rules <file> equals the engine's rules text for the file, with this database's reference data", async () => {
    const ctx = adminContext(T0, { files: files() });
    const r = await contestRules(ctx, ['data/private/contests/wae-2028.json']);
    expect(r.code).toBe(0);
    const contest = validateContest(next);
    if (!contest.ok) throw new Error('fixture invalid');
    const store = createD1RefStore(env.DB);
    const cc = compileContest(contest.contest, await refDataFor(store, 'wae-2028', T0, await currentVersionsFor(store, contest.contest, T0)));
    expect(r.text).toBe(rulesViewToMarkdown(renderRules(cc)));
    expect(r.text).toContain('Worked All Europe 2028');
  });

  it('rules <contest id> shows a registered contest', async () => {
    const r = await contestRules(adminContext(T0), ['wae-2027']);
    expect(r.code).toBe(0);
    expect(r.text).toContain('Worked All Europe 2027');
  });

  it('draft registers the file as a draft, audited; it refuses a file with errors or a non-draft id', async () => {
    const ctx = adminContext(T0, { files: files() });
    const r = await contestDraft(ctx, ['data/private/contests/wae-2028.json', '--reason', 'next season']);
    expect(r.code, r.text).toBe(0);
    expect(await status('wae-2028')).toBe('draft');
    expect(await env.DB.prepare("SELECT actor, reason FROM audit_log WHERE action = 'contest.register' AND target = 'wae-2028'").first()).toEqual({
      actor: 'organiser:test',
      reason: 'next season',
    });
    expect((await contestDraft(ctx, ['data/private/contests/broken-2028.json', '--reason', 'x'])).text).toMatch(/has errors/);
    const open = memFiles({ 'x.json': JSON.stringify(wae2027) });
    expect((await contestDraft(adminContext(T0, { files: open }), ['x.json', '--reason', 'x'])).text).toMatch(/already open/);
    await expect(contestDraft(ctx, ['data/private/contests/wae-2028.json'])).rejects.toThrow(/--reason/);
  });

  it('publish asks first (nothing changes without an answer), then publishes with --yes or a yes, audited', async () => {
    const ctx = adminContext(T0, { files: files() });
    await contestDraft(ctx, ['data/private/contests/wae-2028.json', '--reason', 'next season']);
    const silent = await contestPublish(ctx, ['wae-2028', '--reason', 'ready']);
    expect(silent).toMatchObject({ code: 1, text: 'Nothing was changed.' });
    const questions: string[] = [];
    const no = await contestPublish(adminContext(T0, { confirm: async (q) => (questions.push(q), false) }), ['wae-2028', '--reason', 'ready']);
    expect(no.code).toBe(1);
    expect(questions[0]).toMatch(/^Publish wae-2028 \(Worked All Europe 2028\) on worked-all-test\?/);
    expect(await status('wae-2028')).toBe('draft');
    const yes = await contestPublish(adminContext(T0 + 60, { confirm: async () => true }), ['wae-2028', '--reason', 'ready']);
    expect(yes.code, yes.text).toBe(0);
    expect(await status('wae-2028')).toBe('published');
    expect(
      await env.DB.prepare("SELECT reason, detail_json FROM audit_log WHERE action = 'contest.register' AND target = 'wae-2028' ORDER BY id DESC").first(),
    ).toMatchObject({
      reason: 'ready',
      detail_json: expect.stringContaining('"status":"published"'),
    });
  });

  it('publish refuses a non-draft, an unknown id and a draft whose stored rules are invalid', async () => {
    expect((await contestPublish(adminContext(T0), ['wae-2027', '--reason', 'r', '--yes'])).text).toMatch(/is open; only a draft/);
    expect((await contestPublish(adminContext(T0), ['nope', '--reason', 'r', '--yes'])).text).toMatch(/No contest nope/);
    await env.DB.prepare(
      "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('bad-2028', 'B', 'draft', ?1, 'h', 0, 1, 2, 0, 0)",
    )
      .bind(JSON.stringify(broken))
      .run();
    expect((await contestPublish(adminContext(T0), ['bad-2028', '--reason', 'r', '--yes'])).text).toMatch(/have errors/);
  });
});
