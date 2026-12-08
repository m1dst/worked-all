/**
 * The worked example (research R8): synthesised from the rules document, never hand-written.
 * Two contacts that each earn a credit, then one that repeats the first credit.
 */
import type { CompiledContest } from '../compile/compile.js';
import { enrichQso } from '../enrich/enrich.js';
import { classify, groupLabel } from '../registry/dimensions.js';
import { PATTERNS } from '../registry/patterns.js';
import type { EngineQso } from '../types.js';
import type { Block } from './view.js';

type Row = { call: string; band: string; mode: string; day: number; entity: string; value: string };

const CONTINENT_DEFAULT = 'EU';

/** Display name and a believable callsign for a sample entity of the contest. */
function samples(cc: CompiledContest): Array<{ display: string; calls: string[]; value: string }> {
  const e = cc.contest.entity;
  if (cc.entityIsCountry) {
    const vs = e.validSet && 'countryFile' in e.validSet ? e.validSet.countryFile : null;
    const conts = new Set(vs?.continent === undefined ? [CONTINENT_DEFAULT] : Array.isArray(vs.continent) ? vs.continent : [vs.continent]);
    const pool = cc.ref.countryTable.entities.filter((x) => conts.has(x.continent) && !x.waeOnly && /^[A-Z]{1,2}$/.test(x.primaryPrefix));
    const ordered = [...pool.filter((x) => x.primaryPrefix === 'DL'), ...pool.filter((x) => x.primaryPrefix !== 'DL')];
    // 012: a zone or continent is collected, not the country: two countries with different values.
    if (e.of === 'cqZone' || e.of === 'ituZone' || e.of === 'continent') {
      const key = e.of;
      const out: Array<{ display: string; value: string; calls: string[] }> = [];
      for (const x of [...ordered, ...cc.ref.countryTable.entities.filter((y) => !y.waeOnly && /^[A-Z]{1,2}$/.test(y.primaryPrefix))]) {
        const value = String(x[key]);
        if (out.some((o) => o.value === value)) continue;
        out.push({ display: `${e.label} ${value}`, value, calls: [`${x.primaryPrefix}1ABC`, `${x.primaryPrefix}2XY`, `${x.primaryPrefix}5MN`] });
        if (out.length === 2) break;
      }
      return out;
    }
    return ordered
      .slice(0, 2)
      .map((x) => ({ display: x.name, value: x.primaryPrefix, calls: [`${x.primaryPrefix}1ABC`, `${x.primaryPrefix}2XY`, `${x.primaryPrefix}5MN`] }));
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
    potaRef: [
      { display: 'GB-0001', value: 'GB-0001', calls: ['G4ABC', 'M0XYZ', '2E0ABC'] },
      { display: 'GB-0100', value: 'GB-0100', calls: ['GM3XYZ'] },
    ],
    sotaRef: [
      { display: 'G/LD-001', value: 'G/LD-001', calls: ['G4ABC', 'M0XYZ', '2E0ABC'] },
      { display: 'GM/SS-001', value: 'GM/SS-001', calls: ['GM3XYZ'] },
    ],
    wwffRef: [
      { display: 'GFF-0001', value: 'GFF-0001', calls: ['G4ABC', 'M0XYZ', '2E0ABC'] },
      { display: 'GFF-0100', value: 'GFF-0100', calls: ['G3XYZ'] },
    ],
    satName: [
      { display: 'SO-50', value: 'SO-50', calls: ['G4ABC', 'M0XYZ', '2E0ABC'] },
      { display: 'RS-44', value: 'RS-44', calls: ['G3XYZ'] },
    ],
    suffixLetter: [
      { display: 'letter C', value: 'C', calls: ['G4ABC', 'F/DL1ABC'] },
      { display: 'letter B', value: 'B', calls: ['M0KYB/P'] },
    ],
  };
  // Lists and fixed sets: use their real members (e.g. WILTSHIRE, BERKSHIRE).
  const members = cc.validSet?.members ? [...cc.validSet.members].slice(0, 2).map(String) : [];
  if (members.length === 2 && !by[e.of])
    return members.map((m, i) => ({
      display: m,
      value: m,
      // When callsigns are what's collected, the station worked *is* the member.
      calls: e.of === 'call' || e.of === 'baseCall' ? [m, m, m] : i === 0 ? ['G4ABC', 'M0XYZ', '2E0ABC'] : ['G3XYZ'],
    }));
  const known = by[e.of];
  if (known) return known;
  // 016: a firstOf entity takes its first member's first sample, then the next member's second.
  const members016 = (cc.dimensions[e.of]?.firstOf ?? []).map((m) => by[m]).filter((x) => x !== undefined);
  if (members016.length) return [members016[0]![0]!, (members016[1] ?? members016[0]!)[1]!];
  // 012: callsigns restricted by a named pattern (special-event stations) use that pattern's examples.
  if (e.of === 'call' || e.of === 'baseCall') {
    const examples = patternExamples(cc.contest.contacts.where);
    if (examples.length >= 2) return examples.slice(0, 2).map((c, i) => ({ display: c, value: c, calls: i === 0 ? [c, c, c] : [c] }));
  }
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

/** Example callsigns of the named patterns a `where` requires of the worked call (`all` branches followed). */
function patternExamples(where: unknown): readonly string[] {
  if (!where || typeof where !== 'object') return [];
  const w = where as Record<string, unknown>;
  if (Array.isArray(w.all)) return w.all.flatMap((x) => patternExamples(x));
  for (const f of ['call', 'baseCall']) {
    const cond = w[f] as Record<string, unknown> | undefined;
    const name = cond && typeof cond.matches === 'string' ? cond.matches : undefined;
    if (name && Object.hasOwn(PATTERNS, name)) return PATTERNS[name]!.examples ?? [];
  }
  return [];
}

export function workedExample(cc: CompiledContest): Extract<Block, { kind: 'example' }> | null {
  const board = cc.boards[0];
  const topKeys = cc.contest.countOncePer.map((d) => (d === 'day' ? 'date' : d));
  const pool = samples(cc);
  const first = pool[0];
  if (!board || !first) return null;
  const keyDims = topKeys.filter((d) => d !== 'entity');
  // Use only bands and modes that count in this contest, so the example is a real one.
  const f = cc.contest.contacts;
  const bands = f.bands === 'all' ? ['20m', '40m', '2m', '80m', '6m', '70cm'] : f.bands;
  const modes = f.modes === 'all' ? ['CW', 'FT8', 'SSB', 'FM', 'RTTY'] : f.modes;
  const preferred = <T extends string>(prefs: T[], allowed: string[]) => prefs.find((x) => allowed.includes(x)) ?? allowed[0]!;
  const base: Row = {
    call: first.calls[0]!,
    band: preferred(['20m', '2m'], bands),
    mode: preferred(['CW', 'SSB', 'FM'], modes),
    day: 1,
    entity: first.display,
    value: first.value,
  };
  const group = (dim: 'modeGroup' | 'bandGroup', v: string) => classify(cc.dimensions[dim]!, v);
  const otherMode = modes.find((m) => group('modeGroup', m) !== group('modeGroup', base.mode));
  const otherModeSameGroup = modes.find((m) => m !== base.mode);
  const otherBandGroup = bands.find((b) => group('bandGroup', b) !== group('bandGroup', base.band));
  const otherBand = bands.find((b) => b !== base.band);
  let second: Row;
  if (keyDims.includes('modeGroup') && otherMode) second = { ...base, call: first.calls[1]!, mode: otherMode };
  else if (keyDims.includes('mode') && otherModeSameGroup) second = { ...base, call: first.calls[1]!, mode: otherModeSameGroup };
  else if (keyDims.includes('bandGroup') && otherBandGroup) second = { ...base, call: first.calls[1]!, band: otherBandGroup };
  else if (keyDims.includes('band') && otherBand) second = { ...base, call: first.calls[1]!, band: otherBand };
  else if (keyDims.includes('date')) second = { ...base, call: first.calls[1]!, day: 2 };
  else {
    const other = pool[1] ?? first;
    second = { ...base, call: other.calls[0]!, entity: other.display, value: other.value };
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
  // Score each row with the engine itself, so the example can never disagree with the scoring.
  const toQso = (r: Row): EngineQso => {
    const qsoAt = cc.period.start + (r.day - 1) * 86_400 + 12 * 3_600;
    const grid = cc.entityOf.startsWith('grid');
    const custom = cc.entityOf.startsWith('custom.') ? { [cc.entityOf.slice('custom.'.length)]: r.value } : undefined;
    return {
      qso: {
        workedCallsign: r.call,
        stationCallsign: null,
        operator: null,
        qsoAt,
        band: r.band,
        mode: r.mode,
        locator: grid ? r.value : null,
        locatorStatus: grid ? 'valid' : 'missing',
      },
      stationCall: 'G0TST',
      stationSource: 'assumed',
      fingerprint: `${r.call}|${qsoAt}|${r.band}|${r.mode}`,
      ...(custom ? { custom } : {}),
    };
  };
  const pts = (r: Row) => {
    const points = cc.pointsOf(enrichQso(cc, toQso(r))).points;
    return typeof cc.contest.points.value !== 'number' && points === 0 ? '+km' : `+${points}`;
  };
  return {
    kind: 'example',
    caption: `Example: contacts with ${first.display}`,
    rows: [
      [contact(base), label(base), pts(base)],
      [contact(second), label(second), pts(second)],
      [contact(repeat), `Already counted: ${label(base)}`, '0'],
    ],
  };
}
