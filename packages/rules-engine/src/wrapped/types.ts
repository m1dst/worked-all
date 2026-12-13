/**
 * 029 (ADR-0030; data-model.md): Year on the Air. The figures for each card, worked out from a
 * member's contacts that count (research R2), their earlier contacts and the club's summaries.
 */
import type { EngineQso, Epoch } from '../types.js';

export type PersonalityId = 'dx-hunter' | 'park-hunter' | 'band-hopper' | 'collector' | 'ragchewer' | 'key-pounder' | 'data-whizz' | 'all-rounder';

export interface ModeGroups {
  cw: number;
  phone: number;
  digital: number;
  other: number;
}

/** A map point: the entity's primary prefix and its centre in whole degrees. */
export type MapPoint = [prefix: string, lat: number, lon: number];

export interface SchemeFigure {
  contest: string;
  title: string;
  place?: number;
  award?: string;
  fun: string[];
  certificates: number;
}

/** One member's card figures (`wrapped_members.figures_json`). A missing block leaves its card out. */
export interface MemberYear {
  v: 1;
  callsign: string;
  contacts: number;
  short?: true;
  big: { lastYear?: number; percentile?: number };
  rhythm: { months: number[]; top: number };
  bands?: { top: string; count: number; share: [band: string, n: number][]; newBands?: string[] };
  modes?: { top: string; groups: ModeGroups; newModes?: string[] };
  world?: {
    countries: number;
    continents: string[];
    allContinents: boolean;
    zones: number;
    top: { prefix: string; name: string; flag: string; n: number }[];
    points: MapPoint[];
  };
  newForYou?: { countries: string[]; zones: number[]; grids: number };
  furthest?: { km: number; call: string; band: string; prefix?: string; kmPerWatt?: number };
  rarest?: { prefix: string; name: string; flag: string; members?: number };
  buddy?: { call: string; n: number; clubMembersWorked: number };
  grids?: { count: number; squares: string[] };
  outdoors?: { pota: number; sota: number; wwff: number; iota: number; satellite: number };
  schemes?: SchemeFigure[];
  personality: { id: PersonalityId };
  lines: Record<string, string>;
}

/** The club card's figures (`wrapped_club.figures_json`). */
export interface ClubYear {
  v: 1;
  members: number;
  contacts: number;
  countries: number;
  points: MapPoint[];
  topMonth: number;
  bands: [band: string, n: number][];
  modes: ModeGroups;
  publicMembers: string[];
}

/** The edition's period, in epoch seconds: `[from, to)`. */
export interface WrappedPeriod {
  from: Epoch;
  to: Epoch;
}

/** What the command gives the engine for one member. */
export interface MemberInput {
  playerId: number;
  callsign: string;
  /** Contacts that count in the period (research R2). */
  contacts: readonly EngineQso[];
  /** The member's contacts that count before the period started, oldest first or in any order. */
  earlier: readonly EngineQso[];
  /** Finalised schemes in the edition's year (spec US2 card 13). */
  schemes: readonly SchemeFigure[];
}

/** First pass: what the club comparisons need from each member. */
export interface MemberBasics {
  playerId: number;
  callsign: string;
  contacts: number;
  /** Entity primary prefixes worked in the period. */
  entities: ReadonlySet<string>;
  months: readonly number[];
  bands: ReadonlyMap<string, number>;
  modes: ModeGroups;
  points: readonly MapPoint[];
  /** The member's choice: `none` members are left out of comparisons and the club card (R8). */
  choice: 'public' | 'private' | 'none';
}

/** The club's side of the comparisons (research R8). */
export interface ClubContext {
  /** Contact counts of the members compared, ascending. */
  counts: readonly number[];
  /** For each entity, how many compared members worked it. */
  entityMembers: ReadonlyMap<string, number>;
  /** Registered callsigns and approved aliases of active members, for "club members worked". */
  clubCallsigns: ReadonlySet<string>;
}
