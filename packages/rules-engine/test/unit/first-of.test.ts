/** 016 T009, T011 (US1, contracts/engine.md §1, §3, §5, §6): `firstOf` dimensions. */
import { describe, expect, it } from 'vitest';
import { enrichQso, evaluateQso, explainQso, renderRules, rulesViewToMarkdown, validateContest } from '../../src/index.js';
import { entrant, q } from '../helpers/fixtures.js';
import { COLLECTION, compiled, scoreLog } from '../helpers/parks-peaks.js';

const cc = compiled(COLLECTION);
const day = (d: number) => `2028-05-${String(d).padStart(2, '0')} 12:00`;

describe('firstOf as the entity', () => {
  it('a park, a WWFF area and a summit make 3 references', () => {
    const { score } = scoreLog(cc, [
      q('G4AND', day(1), '40m', 'SSB', { potaRef: 'GB-0001' }),
      q('M0KYB', day(2), '40m', 'SSB', { wwffRef: 'GFF-0001' }),
      q('G4XYZ', day(3), '2m', 'FM', { sotaRef: 'G/LD-001' }),
    ]);
    expect(score.entities).toBe(3);
    expect(score.total).toBe(3);
  });

  it('a repeat of the park on another band counts nothing, naming the first contact', () => {
    const first = q('G4AND', day(1), '40m', 'SSB', { potaRef: 'GB-0001' });
    const repeat = q('M0KYB', day(2), '20m', 'SSB', { potaRef: 'GB-0001' });
    const { winners, score } = scoreLog(cc, [first, repeat]);
    expect(score.total).toBe(1);
    const ex = explainQso(cc, enrichQso(cc, repeat), entrant('G0TST'), winners)[0]!;
    expect(ex.code).toBe('ALREADY_CREDITED');
    expect(ex.message).toContain('G4AND');
  });

  it('a contact with a park and a WWFF reference counts for the park', () => {
    const { winners } = scoreLog(cc, [q('G4AND', day(1), '40m', 'SSB', { potaRef: 'GB-0001', wwffRef: 'GFF-0001' })]);
    expect([...winners.values()].map((c) => c.dims.entity)).toEqual(['GB-0001']);
  });

  it('a contact with none of them is FIELD_MISSING, naming the dimension', () => {
    const r = evaluateQso(cc, enrichQso(cc, q('G4AND', day(1), '40m', 'SSB')), entrant('G0TST'))[0]!;
    expect(r).toMatchObject({ ok: false, code: 'FIELD_MISSING', field: 'ref' });
  });

  it('lower case equals upper case, and a two-fer counts its first reference', () => {
    const { score, winners } = scoreLog(cc, [
      q('G4AND', day(1), '40m', 'SSB', { potaRef: 'gb-0001,GB-0002' }),
      q('M0KYB', day(2), '40m', 'SSB', { potaRef: 'GB-0001' }),
    ]);
    expect(score.entities).toBe(1);
    expect([...winners.values()][0]!.call).toBe('G4AND');
  });
});

describe('firstOf elsewhere', () => {
  it('works in countOncePer, a condition and a breakdown', () => {
    const doc = {
      ...COLLECTION,
      entity: { of: 'call', label: 'station' },
      countOncePer: ['entity', 'ref'],
      contacts: { ...COLLECTION.contacts, where: { ref: { present: true } } },
      leaderboards: [{ id: 'overall', title: 'Overall', breakdown: ['ref'] }],
    };
    const c = compiled(doc);
    const { score } = scoreLog(c, [
      q('G4AND', day(1), '40m', 'SSB', { potaRef: 'GB-0001' }),
      q('G4AND', day(2), '40m', 'SSB', { sotaRef: 'G/LD-001' }),
      q('G4AND', day(3), '40m', 'SSB', { potaRef: 'GB-0001' }),
      q('G4AND', day(4), '40m', 'SSB'),
    ]);
    expect(score.total).toBe(2);
    expect(score.breakdown).toEqual({ 'G/LD-001': 1, 'GB-0001': 1 });
  });
});

describe('firstOf validation', () => {
  const codes = (dimensions: unknown) => {
    const r = validateContest({ ...COLLECTION, dimensions });
    return r.ok ? [] : r.errors.map((e) => ({ code: e.code, path: e.path, suggestion: e.suggestion }));
  };
  it('an unknown name, with a suggestion', () => {
    expect(codes({ ref: { firstOf: ['potaRef', 'wwfRef'] } })).toContainEqual({
      code: 'UNKNOWN_FIELD',
      path: '/dimensions/ref/firstOf/1',
      suggestion: 'wwffRef',
    });
  });
  it('a repeated name', () => {
    expect(codes({ ref: { firstOf: ['potaRef', 'potaRef'] } })).toContainEqual(
      expect.objectContaining({ code: 'INVALID_VALUE', path: '/dimensions/ref/firstOf/1' }),
    );
  });
  it('a cycle through another dimension', () => {
    const e = codes({ ref: { firstOf: ['potaRef', 'b'] }, b: { firstOf: ['sotaRef', 'ref'] } });
    expect(e).toContainEqual(expect.objectContaining({ code: 'INVALID_VALUE', path: '/dimensions/ref/firstOf' }));
  });
  it('fields of different types', () => {
    expect(codes({ ref: { firstOf: ['potaRef', 'cqZone'] } })).toContainEqual(
      expect.objectContaining({ code: 'TYPE_MISMATCH', path: '/dimensions/ref/firstOf' }),
    );
  });
});

describe('firstOf in explanations and rules text', () => {
  const said = (extra: Parameters<typeof q>[4]) => explainQso(cc, enrichQso(cc, q('G4AND', day(1), '40m', 'SSB', extra)), entrant('G0TST'))[0]!.message;
  it('names the kind of reference from the field that supplied it', () => {
    expect(said({ potaRef: 'GB-0001' })).toBe('Counts: GB-0001 (park), 1 point.');
    expect(said({ wwffRef: 'GFF-0001' })).toBe('Counts: GFF-0001 (WWFF area), 1 point.');
    expect(said({ sotaRef: 'G/LD-001' })).toBe('Counts: G/LD-001 (summit), 1 point.');
  });
  it('a contact with none names all three fields', () => {
    expect(said({})).toBe("This contact has no park reference (POTA_REF), WWFF reference (WWFF_REF) or summit reference (SOTA_REF), so it can't count.");
  });
  it('the rules page states the order and the reference-list rule', () => {
    const md = rulesViewToMarkdown(renderRules(cc));
    expect(md).toContain(
      "Each contact counts for its park reference (POTA_REF); if it has none, its WWFF reference (WWFF_REF); if none, its summit reference (SOTA_REF). Contacts with none of these don't count.",
    );
    expect(md).toContain('If a reference field lists more than one reference, the first one counts.');
  });
  it('a firstOf of other fields reads in a general form', () => {
    const md = rulesViewToMarkdown(
      renderRules(
        compiled({
          ...COLLECTION,
          contacts: { bands: 'all', modes: 'all' },
          dimensions: { place: { firstOf: ['iota', 'state'] } },
          entity: { of: 'place', label: 'place' },
        }),
      ),
    );
    expect(md).toContain("Each contact counts for its IOTA reference; if it has none, its state or province. Contacts with none of these don't count.");
    expect(md).not.toContain('If a reference field lists');
  });
});
