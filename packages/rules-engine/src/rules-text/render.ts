/**
 * renderRules (FR-061, research R8): the whole rules page, generated from the compiled contest.
 * Organiser prose (aim, notes, interpretations) is inserted; everything else is derived, so the
 * page cannot disagree with the scoring.
 */
import type { CompiledContest } from '../compile/compile.js';
import { groupLabel } from '../registry/dimensions.js';
import type { ChangeEntry } from '../types.js';
import { describeEntrantPredicate, describePredicate, subjectOf } from './describe.js';
import { workedExample } from './example.js';
import {
  byDeadline,
  capitalise,
  lowerFirst,
  DIMENSION_WORDS,
  formatDate,
  formatDeadline,
  formatEndInclusive,
  formatStart,
  joinAnd,
  plural,
  PROPAGATION,
} from './phrases.js';
import type { Block, RulesSection, RulesView } from './view.js';

/** 57600 → "57,600" (fixed, not locale-dependent: the page must read the same in every runtime). */
const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

const CONTINENT_NAMES: Record<string, string> = {
  AF: 'Africa',
  AN: 'Antarctica',
  AS: 'Asia',
  EU: 'Europe',
  NA: 'North America',
  OC: 'Oceania',
  SA: 'South America',
};
const TIE_BREAKS: Record<string, (plural: string) => string> = {
  'entities:desc': (p) => `more ${p}`,
  'reachedAt:asc': () => 'reaching the final score first',
  'firstUploadAt:asc': () => 'uploading a log first',
};

const p = (text: string): Block => ({ kind: 'paragraph', text });
const joinOr = (items: string[]) => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`);
const dimWord = (d: string, cc: CompiledContest) => DIMENSION_WORDS[d] ?? subjectOf(d, cc).replace(/^the /, '');

export interface RenderOptions {
  locale?: 'en-GB';
  changelog?: ChangeEntry[];
}

export function renderRules(cc: CompiledContest, opts: RenderOptions = {}): RulesView {
  const c = cc.contest;
  const label = c.entity.label;
  const labelPlural = c.entity.labelPlural ?? `${label}s`;
  // The contest's own counting rule (leaderboards may differ; each says so on its line).
  const asKey = (d: string) => (d === 'day' ? 'date' : d);
  const topKeys = c.countOncePer.map(asKey);
  const keyWords = topKeys.filter((d) => d !== 'entity').map((d) => dimWord(d, cc));
  const hasEntity = topKeys.includes('entity');

  // What is collected, in one phrase and in full.
  const vs = c.entity.validSet;
  let collectShort = `any ${label}`;
  let collectLong: string;
  if (vs && 'countryFile' in vs) {
    const conts = vs.countryFile.continent === undefined ? [] : Array.isArray(vs.countryFile.continent) ? vs.countryFile.continent : [vs.countryFile.continent];
    const where = conts.length ? ` in ${joinAnd(conts.map((x) => CONTINENT_NAMES[x] ?? x))}` : '';
    const includeWae = vs.countryFile.includeWaeOnly !== false;
    const wae = cc.ref.countryTable.entities.filter((e) => e.waeOnly && (!conts.length || conts.includes(e.continent))).map((e) => e.name);
    collectShort = `${labelPlural}${where} (${cc.validSet?.size} to find)`;
    collectLong =
      `${labelPlural}${where}: every ${label} the AD1C country file places ${where ? 'there' : 'anywhere'} (${cc.validSet?.size} as of version ${cc.ref.countryVersion})` +
      (wae.length
        ? includeWae
          ? `, including entities on the CQ/WAE list only, such as ${joinAnd(wae.slice(0, 3))}`
          : ', not counting entities on the CQ/WAE list only'
        : '');
  } else if (vs && 'list' in vs) {
    collectShort = `${labelPlural} on the ${vs.list} list (${cc.validSet?.size})`;
    collectLong = `${labelPlural}: the ${cc.validSet?.size} on the ${vs.list} list`;
  } else if (vs && 'builtin' in vs) {
    collectShort = `the 34 prefix initials`;
    collectLong = `${labelPlural}: the 34 prefix initials, A to Z except Q, and 1 to 9`;
  } else if (vs && 'maidenhead' in vs) {
    collectShort = `${labelPlural} in ${joinAnd(vs.maidenhead.fields.map((f) => f.toUpperCase()))} (${cc.validSet?.size})`;
    collectLong = `${labelPlural} in Maidenhead field${vs.maidenhead.fields.length === 1 ? '' : 's'} ${joinAnd(vs.maidenhead.fields.map((f) => f.toUpperCase()))} (${thousands(cc.validSet?.size ?? 0)} in all)`;
  } else if (vs && 'values' in vs) {
    collectShort = `${vs.values.length} ${labelPlural}`;
    collectLong = vs.values.length <= 20 ? `${labelPlural}: ${joinAnd(vs.values.map(String))}` : `${labelPlural}: ${vs.values.length} listed`;
  } else collectLong = `${labelPlural}: any ${label} counts`;

  const value = c.points.value;
  const pointsPhrase = typeof value === 'number' ? plural(value, 'point') : value.fn === 'distanceKm' ? '1 point per kilometre' : `1 point per ${value.km} km`;
  const onceSentence = hasEntity
    ? keyWords.length
      ? `Each ${label} counts once per ${joinAnd(keyWords)}.`
      : `Each ${label} counts once.`
    : `Each different ${joinAnd(keyWords)} counts once.`;

  const sections: RulesSection[] = [];

  // At a glance.
  const entryShort = c.entry.entrants === 'anyone' ? 'anyone' : describeEntrantPredicate(c.entry.entrants, cc);
  sections.push({
    id: 'at-a-glance',
    heading: 'At a glance',
    blocks: [
      {
        kind: 'list',
        items: [
          `Dates: ${formatStart(cc.period.start)} to ${formatEndInclusive(cc.period.end)} (UTC)`,
          `Collect: ${collectShort}`,
          `Score: ${pointsPhrase} for each new ${hasEntity ? label : 'credit'}${keyWords.length ? `, once per ${joinAnd(keyWords)}` : ''}`,
          `Upload your log ${byDeadline(cc.period.uploadsCloseAt)}`,
          `Entry: ${entryShort}${c.entry.swl ? ' (short-wave listeners welcome)' : ''}`,
        ],
      },
    ],
  });

  // Who can enter.
  const who: Block[] = [p(c.entry.entrants === 'anyone' ? 'Anyone may enter.' : `You can enter if ${describeEntrantPredicate(c.entry.entrants, cc)}.`)];
  who.push(p(c.entry.swl ? 'Short-wave listeners may enter too, logging the stations they hear.' : "Short-wave listeners can't enter this contest."));
  if (c.entry.groups) who.push(p(`Entrants are grouped by ${lowerFirst(c.entry.groups.label)}.`));
  for (const d of c.entry.declarations ?? [])
    who.push(
      p(
        `When you first upload, you choose your ${lowerFirst(d.label)}: ${joinOr(d.options)}. ${d.lock === 'on-first-upload' ? "You can't change it afterwards." : 'You can change it at any time.'}`,
      ),
    );
  sections.push({ id: 'who-can-enter', heading: 'Who can enter', blocks: who });

  // When.
  const when: Block[] = [p(`Contacts count from ${formatStart(cc.period.start)} to ${formatEndInclusive(cc.period.end)}. All times are UTC.`)];
  if (c.period.segments?.length) {
    when.push({
      kind: 'table',
      caption: 'Periods',
      head: ['Period', 'Dates', 'Bands', 'Uploads by'],
      rows: cc.segments.map((s, i) => {
        const src = c.period.segments![i]!;
        const bands = src.contacts?.bands && src.contacts.bands !== 'all' ? joinAnd(src.contacts.bands) : 'Any band';
        const close = src.uploadsCloseAt ? Math.floor(Date.parse(src.uploadsCloseAt) / 1000) : cc.period.uploadsCloseAt;
        return [s.title, `${formatStart(s.start)} to ${formatEndInclusive(s.end)}`, bands, formatDeadline(close)];
      }),
    });
  }
  when.push(p(`Upload your log ${byDeadline(cc.period.uploadsCloseAt)}. You can upload as often as you like; each upload adds to what you have already sent.`));
  sections.push({ id: 'when', heading: 'When', blocks: when });

  // What counts.
  const what: Block[] = [p(`You collect ${collectLong}.`)];
  const identified: Record<string, string> = {
    grid4: `Each contact's ${label} is the first four characters of the worked station's locator (GRIDSQUARE in your log), such as IO91. Contacts without a locator don't count.`,
    grid2: `Each contact's ${label} is the first two characters of the worked station's locator (GRIDSQUARE in your log), such as IO. Contacts without a locator don't count.`,
    grid6: `Each contact's ${label} is the first six characters of the worked station's locator (GRIDSQUARE in your log), such as IO91GM. Contacts without a six-character locator don't count.`,
    prefix: `Each contact's ${label} follows the CQ WPX rules: the letters and digits at the start of the callsign (G4ABC counts as G4), and a portable prefix replaces it (F/G4ABC counts as F0).`,
    prefixInitial: `Each contact counts for the first character of its CQ WPX prefix: PA0ABC, PY2XYZ and P29AB all count as P.`,
    baseCall: `Each contact counts for the worked station's own callsign, ignoring portable and foreign additions: M1DST/P and F/M1DST both count as M1DST.`,
    call: `Each contact counts for the worked callsign exactly as logged.`,
  };
  if (cc.entityIsCountry) {
    what.push(p("Each contact's country comes from the worked callsign, using the country file's prefixes and its exceptions for individual callsigns."));
    const policy = c.referenceData;
    what.push(
      p(
        policy?.countryFile === 'pinned'
          ? `Country data: country file version ${policy.countryFileVersion ?? cc.ref.countryVersion} is used throughout.`
          : 'Country data: the latest country file is used until uploads close, so its corrections to individual callsigns apply automatically. Any change is listed under Changes.',
      ),
    );
  }
  if (!cc.entityIsCountry && identified[c.entity.of]) what.push(p(identified[c.entity.of]!));
  else if (c.entity.of.startsWith('custom.')) what.push(p(`You give each contact's ${label} yourself when you upload.`));
  const f = c.contacts;
  what.push(p(f.bands === 'all' ? 'Any band counts.' : `Only these bands count: ${joinAnd(f.bands)}.`));
  what.push(p(f.modes === 'all' ? 'Any mode counts.' : `Only these modes count: ${joinAnd(f.modes)}.`));
  if (f.propagation?.exclude?.length) what.push(p(`Contacts made via ${joinOr(f.propagation.exclude.map((x) => PROPAGATION[x] ?? x))} don't count.`));
  if (f.propagation?.only?.length) what.push(p(`Only contacts made via ${joinOr(f.propagation.only.map((x) => PROPAGATION[x] ?? x))} count.`));
  if (f.station) {
    what.push(
      p(
        f.station.operatorCredit
          ? "If you operate another station, such as a club or contest callsign, those contacts count for you when your callsign is in the log's OPERATOR field."
          : 'Contacts count only when made using your own callsign.',
      ),
    );
    if (f.station.excludeStations?.length) what.push(p(`Contacts made using ${joinAnd(f.station.excludeStations)} don't count.`));
  }
  if (f.where) what.push(p(`A contact only counts if ${describePredicate(f.where, cc)}.`));
  for (const cf of (c.customFields ?? []).filter((x) => c.entity.of !== 'custom.' + x.id)) {
    const yesOnly = 'values' in cf.validSet && cf.validSet.values.length === 1 && String(cf.validSet.values[0]).toUpperCase() === 'YES';
    what.push(
      p(
        yesOnly
          ? `Mark the contacts that count as "${cf.label}" when you upload.`
          : `For each contact you also give its ${lowerFirst(cf.label)}${cf.required ? '' : ' where you know it'}.`,
      ),
    );
  }
  const used = new Set(cc.boards.flatMap((b) => [...b.keyDims, ...b.breakdown]));
  // A table for every classification the scoring uses, so its groups are never a mystery.
  const docDims = Object.keys(c.dimensions ?? {}).filter((n) => n !== 'modeGroup' && n !== 'bandGroup');
  for (const [dimName, caption, other] of [
    ['modeGroup', 'Mode groups', 'every other mode'],
    ['bandGroup', 'Band groups', 'every other band'],
    ...docDims.map((n) => [n, `${capitalise(cc.dimensions[n]!.label)} groups`, 'everything else'] as const),
  ] as const) {
    const d = cc.dimensions[dimName];
    if (!used.has(dimName) || !d) continue;
    what.push({
      kind: 'table',
      caption,
      head: [capitalise(d.label), 'Includes'],
      rows: [...Object.entries(d.map).map(([g, members]) => [groupLabel(g), members.join(', ')]), [groupLabel(d.else), other]],
    });
  }
  sections.push({ id: 'what-counts', heading: 'What counts', blocks: what });

  // How you score.
  const how: Block[] = [p(`${onceSentence.slice(0, -1)}, scoring ${pointsPhrase} each time.`)];
  for (const m of c.points.multipliers ?? []) how.push(p(`${m.label}: points are multiplied by ${m.times} when ${describePredicate(m.when, cc)}.`));
  if ((c.points.multipliers?.length ?? 0) > 1)
    how.push(p(c.points.stack ? 'Multipliers combine when several apply.' : 'If several multipliers apply, only the largest counts.'));
  const agg = c.aggregate;
  if (agg.kind === 'count')
    how.push(
      p(
        agg.of === 'entity'
          ? `Your score is the number of different ${labelPlural} you work.`
          : `Your score is the number of different ${dimWord(agg.of, cc)}s you work.`,
      ),
    );
  else if (agg.kind === 'best')
    how.push(
      p(
        `Only your best ${agg.take} ${agg.take === 1 ? 'credit' : 'credits'} per ${joinAnd(agg.per.map((d) => dimWord(d, cc)))} counts towards your score, which is their total.`,
      ),
    );
  else how.push(p('Your score is the total of your points.'));
  if (agg.kind !== 'count' && agg.groupMultiplier) {
    const gm = agg.groupMultiplier;
    const words = gm.per.map((d, i) => `${i === 0 ? '' : 'in '}the same ${d === 'entity' ? label : dimWord(d, cc)}`);
    how.push(p(`${gm.label}: once you have ${gm.minCredits} or more credits for ${words.join(' ')}, their points are multiplied by ${gm.times}.`));
  }
  if (agg.times) how.push(p(`Your total is then multiplied by the number of different ${dimWord(agg.times.distinct, cc)}s you work on.`));
  for (const b of c.bonuses ?? []) {
    const each = 'per' in b && b.per ? ` on each ${dimWord(b.per, cc)}` : '';
    if (b.kind === 'completeSet') how.push(p(`${b.label}: ${plural(b.points, 'bonus point')} for working every ${label} in the set${each}.`));
    else if (b.kind === 'workedList') how.push(p(`${b.label}: ${plural(b.points, 'bonus point')} for working every station on the ${b.list} list${each}.`));
    else how.push(p(`${b.label}: ${plural(b.points, 'bonus point')} for the first entrant to complete the set.`));
  }
  how.push(p(`A repeat (the same ${label}${keyWords.length ? ` with the same ${joinAnd(keyWords)}` : ''}) doesn't score again: your earliest contact counts.`));
  const example = workedExample(cc);
  if (example) how.push(example);
  sections.push({ id: 'how-you-score', heading: 'How you score', blocks: how });

  // Leaderboards and awards.
  const lb: Block[] = [];
  const boardItems = cc.boards
    .filter((b) => !b.hidden)
    .map((b) => {
      const src = c.leaderboards.find((x) => x.id === b.id)!;
      const parts: string[] = [src.entrants ? `open to you if ${describeEntrantPredicate(src.entrants, cc)}` : 'open to every entrant'];
      if (src.contacts?.bands && src.contacts.bands !== 'all') parts.push(`counting ${joinAnd(src.contacts.bands)} only`);
      if (src.contacts?.modes && src.contacts.modes !== 'all') parts.push(`counting ${joinAnd(src.contacts.modes)} only`);
      if (src.contacts?.propagation?.exclude?.length)
        parts.push(`not counting contacts via ${joinOr(src.contacts.propagation.exclude.map((x) => PROPAGATION[x] ?? x))}`);
      if (src.contacts?.propagation?.only?.length)
        parts.push(`counting only contacts via ${joinOr(src.contacts.propagation.only.map((x) => PROPAGATION[x] ?? x))}`);
      if (src.contacts?.where) parts.push(`counting only contacts where ${describePredicate(src.contacts.where, cc)}`);
      if (b.segment) parts.push(`${b.segment.title} only`);
      const ownKeys = (src.countOncePer ?? c.countOncePer).map(asKey);
      if (src.countOncePer && ownKeys.join() !== topKeys.join()) {
        const words = ownKeys.filter((d) => d !== 'entity').map((d) => dimWord(d, cc));
        parts.push(words.length ? `each ${label} counts once per ${joinAnd(words)}` : `each ${label} counts once over the whole contest`);
      }
      const shown = b.breakdown.length ? `, with points shown by ${joinAnd(b.breakdown.map((d) => dimWord(d, cc)))}` : '';
      return `${b.title}: ${parts.join('; ')}${shown}`;
    });
  lb.push(p(cc.boards.length === 1 ? 'There is one leaderboard:' : 'There are these leaderboards:'), { kind: 'list', items: boardItems });
  const awards = c.awards ?? [];
  if (awards.length) {
    lb.push(p('Awards:'), {
      kind: 'list',
      items: awards.map((a) => {
        const title = c.leaderboards.find((x) => x.id === a.leaderboard)?.title ?? a.leaderboard;
        const min = (a.minimumScore ?? 1) > 1 ? `, with at least ${plural(a.minimumScore!, 'point')}` : '';
        return `${a.title}: ${a.places === 1 ? 'first place' : `the top ${a.places}`} on ${title}${min}`;
      }),
    });
    lb.push(
      p(
        c.awardPolicy?.oneAwardPerEntrant
          ? 'Nobody can win more than one award. If you would win two, you receive the one listed first here, and the other goes to the next entrant in line.'
          : 'You can win more than one award.',
      ),
    );
  }
  const ties = (c.ranking?.tieBreak ?? ['score:desc', 'reachedAt:asc']).filter((t) => t !== 'score:desc').map((t) => TIE_BREAKS[t]?.(labelPlural) ?? t);
  lb.push(p(`${ties.length ? `If scores are equal, the tie is broken by ${joinAnd(ties)}. ` : ''}Anyone still level shares the place.`));
  sections.push({ id: 'leaderboards-and-awards', heading: 'Leaderboards and awards', blocks: lb });

  // Aim and notes (organiser prose).
  const notes: Block[] = [];
  if (c.text?.aim) notes.push(p(c.text.aim));
  if (c.text?.notes?.length) notes.push({ kind: 'list', items: c.text.notes });
  if (c.text?.interpretations?.length) notes.push(p('How the original rules are interpreted:'), { kind: 'list', items: c.text.interpretations });
  if (notes.length) sections.push({ id: 'aim-and-notes', heading: 'Aim and notes', blocks: notes });

  // Changes (constitution V), only when there are some.
  if (opts.changelog?.length) {
    const sorted = [...opts.changelog].sort((a, b) => a.at - b.at);
    sections.push({
      id: 'changes',
      heading: 'Changes',
      blocks: [{ kind: 'table', caption: 'Changes since publication', head: ['Date', 'Change'], rows: sorted.map((e) => [formatDate(e.at), e.summary]) }],
    });
  }

  const view: RulesView = { title: c.title, sections };
  if (c.tagline) view.tagline = c.tagline;
  return view;
}
