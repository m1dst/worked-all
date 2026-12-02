/** 003 T057: the shipped lists, their versions and the presets that use them (FR-020–FR-023, US4). */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { shippedEntries, shippedSnapshot, SHIPPED_LISTS, validateShippedList, valuesHash } from '../../src/shipped.js';
import type { ShippedList } from '../../src/types.js';

const REPO = new URL('../../../../', import.meta.url);
const presets = readdirSync(new URL('contests/presets/', REPO))
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(new URL(`contests/presets/${f}`, REPO), 'utf8')) as object);

describe('shipped lists', () => {
  it('ship the four lists with their counts, a version and a source (US4 scenario 1)', () => {
    const counts = Object.fromEntries(Object.values(SHIPPED_LISTS).map((l) => [l.name, l.entries.length]));
    expect(counts).toEqual({ 'parishes-2023': 20, 'uk-counties-2015': 88, 'uk-ei-squares': 49, 'uk-postcode-areas': 121 });
    for (const l of Object.values(SHIPPED_LISTS)) {
      expect(l.version, l.name).toBeGreaterThanOrEqual(1);
      expect(l.source, l.name).not.toBe('');
      expect(l.sourceUrl, l.name).toMatch(/^https?:\/\//);
    }
  });

  it('group the counties by nation as the 2015 form does', () => {
    const by: Record<string, number> = {};
    for (const e of SHIPPED_LISTS['uk-counties-2015']!.entries) by[e.group!] = (by[e.group!] ?? 0) + 1;
    expect(by).toEqual({ SCOTLAND: 16, 'NORTHERN-IRELAND': 6, WALES: 22, ENGLAND: 44 });
  });

  it('every file validates, including its file name', async () => {
    for (const f of readdirSync(new URL('contests/lists/', REPO))) {
      expect(await validateShippedList(JSON.parse(readFileSync(new URL(`contests/lists/${f}`, REPO), 'utf8')), f), f).toEqual([]);
    }
  });

  it('every list a preset names is shipped, or a runtime list (members, invited)', () => {
    const named = new Set<string>();
    const walk = (v: unknown, k: string | null) => {
      if (typeof v === 'string' && (k === 'list' || k === 'inList')) named.add(v);
      else if (Array.isArray(v)) v.forEach((x) => walk(x, null));
      else if (v && typeof v === 'object') Object.entries(v).forEach(([kk, x]) => walk(x, kk));
    };
    presets.forEach((p) => walk(p, null));
    for (const n of named) expect(SHIPPED_LISTS[n] !== undefined || n === 'members' || n === 'invited', n).toBe(true);
    expect([...named].filter((n) => SHIPPED_LISTS[n]).sort()).toEqual(['parishes-2023', 'uk-counties-2015', 'uk-ei-squares', 'uk-postcode-areas']);
  });

  it('give the engine a snapshot versioned <name>@<version>', () => {
    const s = shippedSnapshot('uk-ei-squares');
    expect(s.version).toBe('uk-ei-squares@1');
    expect(s.entries).toHaveLength(49);
    expect(s.entries[0]).toEqual({ value: 'IN89' });
    expect(shippedSnapshot('uk-counties-2015').entries.find((e) => e.value === 'ANGLESEY')).toEqual({ value: 'ANGLESEY', group: 'WALES' });
    expect(() => shippedSnapshot('nonesuch')).toThrow(expect.objectContaining({ code: 'REFDATA_LIST_NOT_FOUND' }));
  });
});

describe('earlier versions (FR-023)', () => {
  const v1 = [
    { value: 'AAA', label: 'Aaa' },
    { value: 'BBB', label: 'Bbb' },
  ];
  async function twoVersions(): Promise<ShippedList> {
    return {
      schema: 'worked-all/list@1',
      name: 'test-list',
      version: 2,
      title: 't',
      source: 's',
      sourceUrl: 'https://example.test/',
      retrieved: '2027-01-01',
      licence: 'l',
      entries: [
        { value: 'AAA', label: 'Aaa' },
        { value: 'CCC', label: 'Ccc' },
      ],
      history: [
        {
          version: 1,
          retrieved: '2026-12-01',
          sha256: await valuesHash(v1),
          added: [{ value: 'CCC', label: 'Ccc' }],
          removed: [{ value: 'BBB', label: 'Bbb' }],
        },
      ],
    };
  }

  it('rebuilds version 1 exactly from version 2 and its history', async () => {
    const l = await twoVersions();
    expect(shippedEntries(l, 1).map((e) => e.value)).toEqual(['AAA', 'BBB']);
    expect(await valuesHash(shippedEntries(l, 1))).toBe(l.history[0]!.sha256);
    expect(shippedEntries(l).map((e) => e.value)).toEqual(['AAA', 'CCC']);
    expect(() => shippedEntries(l, 3)).toThrow(expect.objectContaining({ code: 'REFDATA_VERSION_MISSING' }));
    expect(await validateShippedList(l, 'test-list.json')).toEqual([]);
  });

  it('refuses an edited history record, and history out of order', async () => {
    const l = await twoVersions();
    expect(await validateShippedList({ ...l, history: [{ ...l.history[0]!, removed: [] }] })).toEqual([expect.objectContaining({ path: '/history/0/sha256' })]);
    expect(await validateShippedList({ ...l, version: 3 })).toEqual([expect.objectContaining({ path: '/history' })]);
  });
});

describe('validateShippedList', () => {
  const base = {
    schema: 'worked-all/list@1',
    name: 'x',
    version: 1,
    title: 't',
    source: 's',
    sourceUrl: 'https://e.test/',
    retrieved: '2026-12-01',
    licence: 'l',
    history: [],
  };
  it('refuses duplicates, lower-case values and a name that differs from the file', async () => {
    expect(
      await validateShippedList({
        ...base,
        entries: [
          { value: 'A', label: 'a' },
          { value: 'A', label: 'a' },
        ],
      }),
    ).toEqual([expect.objectContaining({ path: '/entries/1/value', message: expect.stringContaining('twice') })]);
    expect(await validateShippedList({ ...base, entries: [{ value: 'a', label: 'a' }] })).toEqual([expect.objectContaining({ path: '/entries/0/value' })]);
    expect(await validateShippedList({ ...base, entries: [{ value: 'A', label: 'a' }] }, 'contests/lists/y.json')).toEqual([
      expect.objectContaining({ path: '/name' }),
    ]);
  });
});
