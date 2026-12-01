/**
 * The worked example (research R8): synthesised from the rules document, never hand-written.
 * Two contacts that each earn a credit, then one that repeats the first credit.
 */
import type { CompiledContest } from '../compile/compile.js';
import { classify, groupLabel } from '../registry/dimensions.js';
import type { Block } from './view.js';

type Row = { call: string; band: string; mode: string; day: number; entity: string };

const CONTINENT_DEFAULT = 'EU';

/** Display name and a believable callsign for a sample entity of the contest. */
function samples(cc: CompiledContest): Array<{ display: string; calls: string[]; value: string }> {
  const e = cc.contest.entity;
  if (cc.entityIsCountry) {
    const vs = e.validSet && 'countryFile' in e.validSet ? e.validSet.countryFile : null;
    const conts = new Set(vs?.continent === undefined ? [CONTINENT_DEFAULT] : Array.isArray(vs.continent) ? vs.continent : [vs.continent]);
    const pool = cc.ref.countryTable.entities.filter((x) => conts.has(x.continent) && !x.waeOnly && /^[A-Z]{1,2}$/.test(x.primaryPrefix));
    const ordered = [...pool.filter((x) => x.primaryPrefix === 'DL'), ...pool.filter((x) => x.primaryPrefix !== 'DL')];
    return ordered.slice(0, 2).map((x) => ({ display: x.name, value: x.primaryPrefix, calls: [`${x.primaryPrefix}1ABC`, `${x.primaryPrefix}2XY`, `${x.primaryPrefix}5MN`] }));
  }
  const by: Record<string, Array<{ display: string; value: string; calls: string[] }>> = {
    grid4: [
      { display: 'square IO91', value: 'IO91', calls: ['G4ABC', 'M0XYZ', '2E0ABC'] },
      { display: 'square JO01', value: 'JO01', calls: ['G3XYZ'] },
    ],
    grid2: [
      { display: 'field IO', value: 'IO', calls: ['G4ABC', 'M0XYZ', '2E0ABC'] },
      { display: 'field JO', value: 'JO', calls: ['DL1ABC'] },
    ],
    prefix: [
      { display: 'prefix G4', value: 'G4', calls: ['G4ABC', 'G4XYZ', 'G4MNO'] },
      { display: 'prefix M0', value: 'M0', calls: ['M0ABC'] },
    ],
    prefixInitial: [
      { display: 'initial P', value: 'P', calls: ['PA0ABC', 'PY2XYZ', 'P29AB'] },
      { display: 'initial G', value: 'G', calls: ['G4ABC'] },
    ],
  };
  const known = by[e.of];
  if (known) return known;
  // Callsign entities (e.g. members): the station worked *is* the thing collected.
  if (e.of === 'call' || e.of === 'baseCall')
    return [
      { display: 'G4ABC', value: 'G4ABC', calls: ['G4ABC', 'G4ABC', 'G4ABC'] },
      { display: 'M0XYZ', value: 'M0XYZ', calls: ['M0XYZ'] },
    ];
  return [
    { display: `${e.label} A`, value: 'A', calls: ['G4ABC', 'M0XYZ', '2E0ABC'] },
    { display: `${e.label} B`, value: 'B', calls: ['G3XYZ'] },
  ];
}

export function workedExample(cc: CompiledContest): Extract<Block, { kind: 'example' }> | null {
  const board = cc.boards[0];
  const pool = samples(cc);
  const first = pool[0];
  if (!board || !first) return null;
  const keyDims = board.keyDims.filter((d) => d !== 'entity');
  const base: Row = { call: first.calls[0]!, band: '20m', mode: 'CW', day: 1, entity: first.display };
  let second: Row;
  if (keyDims.includes('modeGroup')) second = { ...base, call: first.calls[1]!, mode: 'FT8' };
  else if (keyDims.includes('mode')) second = { ...base, call: first.calls[1]!, mode: 'SSB' };
  else if (keyDims.includes('bandGroup')) second = { ...base, call: first.calls[1]!, band: '2m' };
  else if (keyDims.includes('band')) second = { ...base, call: first.calls[1]!, band: '40m' };
  else if (keyDims.includes('date')) second = { ...base, call: first.calls[1]!, day: 2 };
  else {
    const other = pool[1] ?? first;
    second = { ...base, call: other.calls[0]!, entity: other.display };
  }
  const repeat: Row = { ...base, call: first.calls[2] ?? first.calls[0]! };

  const label = (r: Row) => {
    const parts = [r.entity];
    for (const d of keyDims) {
      if (d === 'band') parts.push(r.band);
      else if (d === 'mode') parts.push(r.mode);
      else if (d === 'modeGroup') parts.push(groupLabel(classify(cc.dimensions.modeGroup!, r.mode) ?? r.mode));
      else if (d === 'bandGroup') parts.push(classify(cc.dimensions.bandGroup!, r.band) ?? r.band);
      else if (d === 'date') parts.push(`day ${r.day}`);
    }
    return parts.join(' · ');
  };
  const contact = (r: Row) => [r.call, r.band, r.mode, ...(keyDims.includes('date') ? [`day ${r.day}`] : [])].join(' · ');
  const value = cc.contest.points.value;
  const pts = typeof value === 'number' ? `+${value}` : '+km';
  return {
    kind: 'example',
    caption: `Example: contacts with ${first.display}`,
    rows: [
      [contact(base), label(base), pts],
      [contact(second), label(second), pts],
      [contact(repeat), `Already counted: ${label(base)}`, '0'],
    ],
  };
}
