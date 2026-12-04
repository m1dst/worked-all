/**
 * 014 T007 (FR-001, FR-002, SC-001): the register's three parts agree:
 * - the criteria (scripts/acceptance/criteria.ts);
 * - the human register (docs/ACCEPTANCE.md);
 * - the records of manual checks and exceptions (docs/acceptance/records.json).
 *
 * Every cited file exists, and the records hold no personal data.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CRITERIA } from './criteria.js';
import type { Records } from './status.js';

const records = JSON.parse(readFileSync('docs/acceptance/records.json', 'utf8')) as Records;
const register = existsSync('docs/ACCEPTANCE.md') ? readFileSync('docs/ACCEPTANCE.md', 'utf8') : '';
const ISO = /^\d{4}-\d{2}-\d{2}$/;

describe('the acceptance criteria', () => {
  it('are WORKED_ALL_SPEC §13’s nine, AC1 to AC9, in order', () => {
    expect(CRITERIA.map((c) => c.id)).toEqual(['AC1', 'AC2', 'AC3', 'AC4', 'AC5', 'AC6', 'AC7', 'AC8', 'AC9']);
    const spec = readFileSync('WORKED_ALL_SPEC.md', 'utf8');
    const section = spec.slice(spec.indexOf('## 13. Acceptance criteria'), spec.indexOf('## 14.'));
    expect(section.match(/^\d\. /gm)).toHaveLength(9);
  });

  it.each(CRITERIA.map((c) => [c.id, c] as const))('%s: a method, and every cited and checked file exists', (_, c) => {
    expect(c.method.length).toBeGreaterThan(0);
    if (!c.method.includes('manual')) expect(c.checks.length).toBeGreaterThan(0);
    for (const f of c.cites) expect(existsSync(f), `${c.id} cites ${f}`).toBe(true);
    for (const k of c.checks) {
      const files = k.kind === 'vitest' ? k.files : k.kind === 'playwright' ? k.specs : ['scripts/acceptance/wae-2025.ts'];
      for (const f of files) expect(existsSync(f), `${c.id} checks ${f}`).toBe(true);
    }
  });
});

describe('docs/acceptance/records.json', () => {
  it('is well formed', () => {
    for (const m of records.manual) {
      expect(CRITERIA.some((c) => c.id === m.criterion)).toBe(true);
      expect(m.date).toMatch(ISO);
      expect(['pass', 'fail']).toContain(m.result);
      expect(m.tools.trim()).not.toBe('');
    }
    for (const e of records.exceptions) {
      expect(CRITERIA.some((c) => c.id === e.criterion)).toBe(true);
      expect(e.reason.trim()).not.toBe('');
      expect(e.followUp.trim()).not.toBe('');
      expect(e.substitute.length).toBeGreaterThan(0);
      for (const s of e.substitute) expect(existsSync(s), `${e.criterion} substitute ${s}`).toBe(true);
      expect(e.acceptedBy === null, 'acceptedBy and acceptedOn are both set or both null').toBe(e.acceptedOn === null);
      if (e.acceptedOn) expect(e.acceptedOn).toMatch(ISO);
    }
  });

  it('holds no callsign or e-mail address', () => {
    const text = readFileSync('docs/acceptance/records.json', 'utf8');
    expect(text.match(/\b(?:[A-Z]{1,2}\d|\d[A-Z])[A-Z\d]{0,3}\d[A-Z]{1,4}\b/g) ?? []).toEqual([]);
    expect(text).not.toMatch(/@[\w-]+\./);
  });

  it('AC2 carries its exception (the owner accepts it; nothing here sets acceptedBy)', () => {
    expect(records.exceptions.map((e) => e.criterion)).toContain('AC2');
  });
});

describe('docs/ACCEPTANCE.md', () => {
  it('has one section per criterion, in order', () => {
    const ids = [...register.matchAll(/^## (AC\d) — /gm)].map((m) => m[1]);
    expect(ids).toEqual(CRITERIA.map((c) => c.id));
  });

  it.each(CRITERIA.map((c) => [c.id, c] as const))('%s: its section names its status, method and every cited file', (id, c) => {
    const start = register.indexOf(`## ${id} — `);
    const next = register.indexOf('\n## ', start + 1);
    const section = register.slice(start, next < 0 ? undefined : next);
    expect(section).toMatch(/\*\*Status:\*\* (met|met with a stated exception|gap)/);
    expect(section).toMatch(/\*\*Method:\*\*/);
    for (const f of c.cites) expect(section, `${id} cites ${f}`).toContain(f);
  });
});

// 019 (FR-018): AC8 runs the checklist sweep and its own certificate print check.
describe('AC8', () => {
  it('runs the 014 sweep, the 019 checklist and the certificate print check', () => {
    const ac8 = CRITERIA.find((c) => c.id === 'AC8')!;
    const specs = ac8.checks.flatMap((k) => (k.kind === 'playwright' ? k.specs : []));
    expect(specs).toEqual(['tests/acceptance/a11y-all.spec.ts', 'tests/acceptance/a11y-checklist.spec.ts', 'tests/acceptance/certificates.spec.ts']);
    expect(ac8.method).toEqual(['automated', 'manual']);
  });
});
