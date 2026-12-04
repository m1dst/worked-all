/** 008 T009 (US2 AS1, AS5; FR-006): next year's contest from a preset or a registered contest. */
import { validateContest } from '@worked-all/rules-engine';
import { describe, expect, it } from 'vitest';
import { registerContest, T0 } from '../../apps/worker/test/client.js';
import { wae2027 } from '../../apps/worker/test/scoring-helpers.js';
import { contestNew, moveDate } from './contest-new.js';
import { adminContext, memFiles } from './test-helpers.js';

type Doc = { id: string; title: string; period: { start: string; end: string; uploadsCloseAt: string; segments: Record<string, string>[] } };
const read = (files: ReturnType<typeof memFiles>, p: string) => JSON.parse(files.store.get(p) as string) as Doc;

describe('contest new', () => {
  it('moves WAE 2027 to 2028: id, title and every date, and the file validates', async () => {
    const files = memFiles();
    const r = await contestNew(adminContext(T0, { files }), ['--from', 'wae-2027', '--id', 'wae-2028', '--out', 'tmp/wae-2028.json']);
    expect(r.code).toBe(0);
    const doc = read(files, 'tmp/wae-2028.json');
    expect(doc.id).toBe('wae-2028');
    expect(doc.title).toBe('Worked All Europe 2028');
    expect(doc.period).toEqual({ start: '2028-01-01T00:00:00Z', end: '2028-12-01T00:00:00Z', uploadsCloseAt: '2028-12-05T00:00:00Z' });
    expect(validateContest(doc).ok).toBe(true);
    expect(r.text).toMatch(/It is valid\./);
  });

  it('writes to data/private/contests/<id>.json by default and refuses a path git does not ignore', async () => {
    const files = memFiles();
    const r = await contestNew(adminContext(T0, { files }), ['--from', 'wae-2027', '--id', 'wae-2028']);
    expect(r.code).toBe(0);
    expect(files.exists('data/private/contests/wae-2028.json')).toBe(true);
    const bad = await contestNew(adminContext(T0, { files }), ['--from', 'wae-2027', '--id', 'wae-2029', '--out', 'public/wae-2029.json']);
    expect(bad.code).toBe(1);
    expect(bad.text).toMatch(/not ignored by git/);
    expect(files.exists('public/wae-2029.json')).toBe(false);
  });

  it('moves a registered contest (not a preset) from its stored rules', async () => {
    await registerContest({ ...wae2027, id: 'club-2027', title: 'Club Challenge 2027' }, 'draft');
    const files = memFiles();
    const r = await contestNew(adminContext(T0, { files }), ['--from', 'club-2027', '--id', 'club-2028']);
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/registered contest club-2027/);
    expect(read(files, 'data/private/contests/club-2028.json')).toMatchObject({
      id: 'club-2028',
      title: 'Club Challenge 2028',
      period: { start: '2028-01-01T00:00:00Z' },
    });
  });

  it('--year moves several years', async () => {
    const files = memFiles();
    await contestNew(adminContext(T0, { files }), ['--from', 'wae-2027', '--id', 'wae-2030', '--year', '2030']);
    expect(read(files, 'data/private/contests/wae-2030.json').period.end).toBe('2030-12-01T00:00:00Z');
  });

  it('moves every segment date and deadline', async () => {
    const files = memFiles();
    const r = await contestNew(adminContext(T0, { files }), ['--from', 'ukei-2018', '--id', 'ukei-2019', '--title', 'Worked All UK/EI 2019']);
    expect(r.code).toBe(0);
    const doc = read(files, 'data/private/contests/ukei-2019.json');
    expect(doc.title).toBe('Worked All UK/EI 2019');
    expect(doc.period.segments.map((s: Record<string, string>) => [s.start, s.end, s.uploadsCloseAt])).toEqual([
      ['2019-02-01T00:00:00Z', '2019-05-01T00:00:00Z', '2019-05-07T00:00:00Z'],
      ['2019-05-01T00:00:00Z', '2019-09-01T00:00:00Z', '2019-09-07T00:00:00Z'],
      ['2019-09-01T00:00:00Z', '2019-12-01T00:00:00Z', '2019-12-05T00:00:00Z'],
    ]);
    expect(validateContest(doc).ok).toBe(true);
    expect(r.text).toMatch(/mentions 2018; review it/);
  });

  it('29 February moves to 28 February, with a note', async () => {
    expect(moveDate('2028-02-29T00:00:00Z', 1)).toEqual({ text: '2029-02-28T00:00:00Z', clamped: true });
    expect(moveDate('2028-02-29T00:00:00Z', 4)).toEqual({ text: '2032-02-29T00:00:00Z', clamped: false });
    expect(moveDate('not a date 2028', 1).text).toBe('not a date 2028');
    const leapDoc = {
      ...wae2027,
      id: 'leap-2028',
      title: 'Leap 2028',
      period: { start: '2028-02-29T00:00:00Z', end: '2028-12-01T00:00:00Z', uploadsCloseAt: '2028-12-05T00:00:00Z' },
    };
    await registerContest(leapDoc, 'draft');
    const files = memFiles();
    const r = await contestNew(adminContext(T0, { files }), ['--from', 'leap-2028', '--id', 'leap-2029']);
    expect(r.text).toMatch(/\/period\/start: 29 February doesn't exist in 2029; moved to 28 February/);
    expect(read(files, 'data/private/contests/leap-2029.json').period.start).toBe('2029-02-28T00:00:00Z');
  });

  it('refuses an existing id or file without --force, an unknown source and a bad id', async () => {
    const files = memFiles({ 'data/private/contests/wae-2028.json': '{}' });
    const ctx = adminContext(T0, { files });
    expect((await contestNew(ctx, ['--from', 'wae-2027', '--id', 'wae-2028'])).text).toMatch(/already exists/);
    expect((await contestNew(ctx, ['--from', 'wae-2027', '--id', 'wae-2028', '--force'])).code).toBe(0);
    expect((await contestNew(ctx, ['--from', 'wae-2027', '--id', 'ukei-2018'])).text).toMatch(/A preset with id ukei-2018/);
    await registerContest({ ...wae2027, id: 'taken-2028' }, 'draft');
    expect((await contestNew(ctx, ['--from', 'wae-2027', '--id', 'taken-2028'])).text).toMatch(/already registered/);
    expect((await contestNew(ctx, ['--from', 'nope-2027', '--id', 'x-2028'])).text).toMatch(/no preset or registered contest "nope-2027"/);
    await expect(contestNew(ctx, ['--from', 'wae-2027', '--id', 'WAE 2028'])).rejects.toThrow(/--id must be/);
    await expect(contestNew(ctx, ['--from', 'wae-2027'])).rejects.toThrow(/usage: contest new/);
  });
});

describe('011: next year from the new presets (SC-006)', () => {
  it('contest new --from bingo-2028 and --from monthly-2028 give documents that validate; the Bingo copy has no seed', async () => {
    const { env } = await import('cloudflare:test');
    for (const [from, id] of [
      ['bingo-2028', 'bingo-2029'],
      ['monthly-2028', 'monthly-2029'],
    ] as const) {
      const files = memFiles();
      const r = await contestNew(adminContext(T0, { files }), ['--from', from, '--id', id, '--out', `tmp/${id}.json`]);
      expect(r.code, r.text).toBe(0);
      const doc = read(files, `tmp/${id}.json`);
      expect(doc.period.start).toBe('2029-01-01T00:00:00Z');
      const v = validateContest(doc);
      expect(v.ok ? v.warnings : v.errors).toEqual([]);
      if (id === 'monthly-2029') expect(doc.period.segments.map((s) => s.start)[1]).toBe('2029-02-01T00:00:00Z');
    }
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM contest_seeds').first()).toEqual({ n: 0 });
  });
});

describe('012: next year from the scheme library (SC-004)', () => {
  const ids = ['parks', 'summits', 'kilometre', 'fields', 'zones', 'satellites', 'special-events', 'net-ladder', 'alphabet'];
  for (const x of ids)
    it(`contest new --from ${x}-2028 gives a 2029 document that validates with no warnings`, async () => {
      const files = memFiles();
      const r = await contestNew(adminContext(T0, { files }), ['--from', `${x}-2028`, '--id', `${x}-2029`, '--out', `tmp/${x}-2029.json`]);
      expect(r.code, r.text).toBe(0);
      const doc = read(files, `tmp/${x}-2029.json`);
      expect(doc.period.start).toBe('2029-01-01T00:00:00Z');
      const v = validateContest(doc);
      expect(v.ok ? v.warnings : v.errors).toEqual([]);
      if (x === 'net-ladder') expect(doc.period.segments.map((s) => s.start)[11]).toBe('2029-12-01T00:00:00Z');
    });
});

describe('016: next year of Parks & Peaks (SC-001)', () => {
  it('contest new --from parks-peaks-2028 gives a 2029 document that validates, with the bonus kept', async () => {
    const files = memFiles();
    const r = await contestNew(adminContext(T0, { files }), ['--from', 'parks-peaks-2028', '--id', 'parks-peaks-2029', '--out', 'tmp/parks-peaks-2029.json']);
    expect(r.code, r.text).toBe(0);
    const doc = read(files, 'tmp/parks-peaks-2029.json') as Doc & { bonuses: unknown[]; dimensions: unknown };
    expect(doc.title).toBe('Worked All Parks & Peaks 2029');
    expect(doc.period).toEqual({ start: '2029-01-01T00:00:00Z', end: '2030-01-01T00:00:00Z', uploadsCloseAt: '2030-01-05T00:00:00Z' });
    expect(doc.bonuses).toEqual([{ kind: 'eachValue', of: 'activated', points: 5, label: 'Places activated' }]);
    expect(doc.dimensions).toMatchObject({ ref: { firstOf: ['potaRef', 'wwffRef', 'sotaRef'] } });
    const v = validateContest(doc);
    expect(v.ok ? v.warnings : v.errors).toEqual([]);
  });
});
