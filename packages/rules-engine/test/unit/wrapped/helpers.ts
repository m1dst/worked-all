/** 029: shared helpers for the Year on the Air engine tests. */
import type { QsoInput } from '@sdarc/radio-kit/ham';
import { clubContext, memberYear, prepareMember, type EngineQso, type MemberBasics, type MemberYear, type SchemeFigure } from '../../../src/index.js';
import { loadRef, q } from '../../helpers/fixtures.js';

export const TABLE = loadRef().countryTable;
/** 2026 edition: 1 January to 30 November (exclusive end 1 December). */
export const PERIOD = { from: Date.UTC(2026, 0, 1) / 1000, to: Date.UTC(2026, 11, 1) / 1000 };

/** A contact by G4WRA: `at` "YYYY-MM-DD HH:MM". */
export const c = (call: string, at: string, band = '20m', mode = 'SSB', extra: Partial<QsoInput> = {}): EngineQso => q(call, at, band, mode, extra, 'G4WRA');

export function figures(
  contacts: EngineQso[],
  opts: { earlier?: EngineQso[]; others?: MemberBasics[]; schemes?: SchemeFigure[]; clubCalls?: string[] } = {},
): MemberYear {
  const p = prepareMember({ playerId: 1, callsign: 'G4WRA', contacts, earlier: opts.earlier ?? [], schemes: opts.schemes ?? [] }, TABLE, 'public');
  const ctx = clubContext([p.basics, ...(opts.others ?? [])], new Set(opts.clubCalls ?? []));
  return memberYear(p, ctx, PERIOD);
}

/** Another member's basics with `n` contacts and the given entities. */
export function other(id: number, n: number, entities: string[] = [], choice: MemberBasics['choice'] = 'public'): MemberBasics {
  return {
    playerId: id,
    callsign: `G4X${String.fromCharCode(64 + id)}`,
    contacts: n,
    entities: new Set(entities),
    months: new Array<number>(12).fill(0),
    bands: new Map(),
    modes: { cw: 0, phone: 0, digital: 0, other: 0 },
    points: [],
    choice,
  };
}
