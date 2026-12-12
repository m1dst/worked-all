/**
 * renderRules (FR-061, research R8): the whole rules page, generated from the compiled contest.
 * Organiser prose (aim, notes, interpretations) is inserted; everything else is derived, so the
 * page cannot disagree with the scoring.
 */
import { lineName, linePositions } from '../bingo/card.js';
import type { CompiledContest, CompiledValidSet } from '../compile/compile.js';
import type { Aggregate, Bonus, Contest, EntitySpec, LetterValues, Points } from '../schema/types.js';
import { revealAt } from '../secrets/reveal.js';
import type { SecretScope } from '../secrets/types.js';
import { letterValue } from '../points/letter-values.js';
import { groupLabel } from '../registry/dimensions.js';
import type { ChangeEntry } from '../types.js';
import { describeEntrantPredicate, describePredicate, firstOfMembers, memberPhrase, subjectOf } from './describe.js';
import { REFERENCE_LIST_FIELDS, REFERENCE_NAMES } from '../registry/fields.js';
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
  MONTHS,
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
  /** 023 (ADR-0024): secret scopes already revealed, listed under their periods. */
  revealed?: readonly SecretScope[];
}

/** What an entity's valid set collects, in one phrase and in full. */
function collectPhrases(cc: CompiledContest, entity: EntitySpec, validSet: CompiledValidSet | null): { short: string; long: string } {
  const label = entity.label;
  const labelPlural = entity.labelPlural ?? `${label}s`;
  const vs = entity.validSet;
  let collectShort = `any ${label}`;
  let collectLong: string;
  if (vs && 'countryFile' in vs) {
    const conts = vs.countryFile.continent === undefined ? [] : Array.isArray(vs.countryFile.continent) ? vs.countryFile.continent : [vs.countryFile.continent];
    const where = conts.length ? ` in ${joinAnd(conts.map((x) => CONTINENT_NAMES[x] ?? x))}` : '';
    const includeWae = vs.countryFile.includeWaeOnly !== false;
    const wae = cc.ref.countryTable.entities.filter((e) => e.waeOnly && (!conts.length || conts.includes(e.continent))).map((e) => e.name);
    collectShort = `${labelPlural}${where} (${validSet?.size} to find)`;
    collectLong =
      `${labelPlural}${where}: every ${label} the AD1C country file places ${where ? 'there' : 'anywhere'} (${validSet?.size} as of version ${cc.ref.countryVersion})` +
      (wae.length
        ? includeWae
          ? `, including entities on the CQ/WAE list only, such as ${joinAnd(wae.slice(0, 3))}`
          : ', not counting entities on the CQ/WAE list only'
        : '');
  } else if (vs && 'list' in vs) {
    collectShort = `${labelPlural} on the ${vs.list} list (${validSet?.size})`;
    collectLong = `${labelPlural}: the ${validSet?.size} on the ${vs.list} list`;
  } else if (vs && 'builtin' in vs) {
    collectShort = `the 34 prefix initials`;
    collectLong = `${labelPlural}: the 34 prefix initials, A to Z except Q, and 1 to 9`;
  } else if (vs && 'maidenhead' in vs) {
    collectShort = `${labelPlural} in ${joinAnd(vs.maidenhead.fields.map((f) => f.toUpperCase()))} (${validSet?.size})`;
    collectLong = `${labelPlural} in Maidenhead field${vs.maidenhead.fields.length === 1 ? '' : 's'} ${joinAnd(vs.maidenhead.fields.map((f) => f.toUpperCase()))} (${thousands(validSet?.size ?? 0)} in all)`;
  } else if (vs && 'values' in vs) {
    collectShort = `${vs.values.length} ${labelPlural}`;
    // 012: a long list is described by its size and its ends ("CQ zones: all 40, from 1 to 40").
    collectLong =
      vs.values.length <= 20
        ? `${labelPlural}: ${joinAnd(vs.values.map(String))}`
        : `${labelPlural}: all ${vs.values.length}, from ${String(vs.values[0])} to ${String(vs.values[vs.values.length - 1])}`;
  } else collectLong = `${labelPlural}: any ${label} counts`;
  return { short: collectShort, long: collectLong };
}

/** 016: a field an `eachValue` bonus counts: "your own park reference (MY_POTA_REF)", "the band". */
function valuePhrase(field: string, cc: CompiledContest): string {
  const name = REFERENCE_NAMES[field];
  if (name) return `${field.startsWith('my') ? 'your' : 'the'} ${name}`;
  return subjectOf(field, cc);
}

const pointsPhraseOf = (points: Points) => {
  const value = points.value;
  if (typeof value === 'number') return plural(value, 'point');
  if (value.fn === 'letterValues')
    return value.of === 'baseCall' ? "the letter values of the station's base callsign" : 'the letter values of the worked callsign';
  return value.fn === 'distanceKm' ? '1 point per kilometre' : `1 point per ${value.km} km`;
};

/** 023 (ADR-0023): the letter-value table, grouped by value, with what digits and other characters score and a worked example. */
function letterValueBlocks(lv: LetterValues): Block[] {
  const whose = lv.of === 'baseCall' ? "the worked station's base callsign (without /P, /M or a prefix)" : 'the worked callsign';
  const byValue = new Map<number, string[]>();
  for (const [ch, v] of Object.entries(lv.values)) byValue.set(v, [...(byValue.get(v) ?? []), ch]);
  const items = [...byValue.entries()].sort(([a], [b]) => a - b).map(([v, chars]) => `${plural(v, 'point')}: ${chars.sort().join(', ')}`);
  const rules: string[] = [];
  rules.push((lv.digits ?? 'face') === 'face' ? 'Digits score their face value' : 'Digits score as listed, and a digit not listed scores nothing');
  if (lv.partial) rules.push('a letter not listed scores nothing');
  rules.push('any other character scores nothing');
  const example = letterValue('K1ABC', lv);
  return [
    p(`Each contact scores the letters of ${whose}, like a Scrabble word:`),
    { kind: 'list', items },
    p(`${rules.join('; ')}.`),
    p(`For example, K1ABC = ${example.parts.map((x) => x.value).join(' + ')} = ${plural(example.total, 'point')}.`),
  ];
}

/** Each multiplier's sentence (or, when each belongs to one month, a table of them), and how several combine. */
function multiplierBlocks(points: Points, cc: CompiledContest): Block[] {
  // 023: secret rules (tagged by withSecrets) are never listed here; revealed ones come through `revealed`.
  const shown = (points.multipliers ?? []).filter((m) => !m.secret);
  const table = monthTable(shown, cc);
  const out = table ? [table] : shown.map((m) => p(`${m.label}: points are multiplied by ${m.times} when ${describePredicate(m.when, cc)}.`));
  if (shown.length > 1) out.push(p(points.stack ? 'Multipliers combine when several apply.' : 'If several multipliers apply, only the largest counts.'));
  return out;
}

type Multiplier = NonNullable<Points['multipliers']>[number];

/** A multiplier's month, when its condition is a plain `month = N` plus other conditions; otherwise null. */
function monthOf(when: unknown): number | null {
  if (!when || typeof when !== 'object' || Array.isArray(when)) return null;
  const m = (when as Record<string, unknown>).month;
  if (!m || typeof m !== 'object' || Object.keys(m).length !== 1) return null;
  const eq = (m as { eq?: unknown }).eq;
  return typeof eq === 'number' && Number.isInteger(eq) && eq >= 1 && eq <= 12 ? eq : null;
}

const TIMES_HEAD: Record<number, string> = { 2: 'Double points (×2)', 3: 'Treble points (×3)' };
const squash = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/\b(the|on|at|utc)\b/g, '')
    .replace(/[^a-z0-9:]+/g, ' ')
    .trim();

/**
 * Owner, 2026-12-12: the month-by-month bonus times (Scrabble's) as one table, a row per month and a
 * column per multiplier, instead of a sentence each. Used when there are at least two multipliers
 * and every one is limited to a single month; each cell gives the bonus's name and when it applies
 * (the month is the row), or only when, if the name just repeats it ("The 15th").
 */
function monthTable(shown: readonly Multiplier[], cc: CompiledContest): Block | null {
  if (shown.length < 2) return null;
  const months = shown.map((m) => monthOf(m.when));
  if (months.some((m) => m === null)) return null;
  const times = [...new Set(shown.map((m) => m.times))].sort((a, b) => b - a);
  const cell = (m: Multiplier, month: number) => {
    const rest = { ...(m.when as Record<string, unknown>) };
    delete rest.month;
    // The caption says UTC, so the cells don't.
    const when = (Object.keys(rest).length ? describePredicate(rest, cc) : 'all month').replace(/ \(UTC\)| UTC\b/g, '');
    const label = m.label.replace(new RegExp(`^${MONTHS[month - 1]}(\\s*:\\s*|$)`), '').trim();
    return !label || squash(when).includes(squash(label)) ? capitalise(when) : `${label}: ${when}`;
  };
  const rows = [...new Set(months as number[])]
    .sort((a, b) => a - b)
    .map((month) => [
      MONTHS[month - 1]!,
      ...times.map(
        (t) =>
          shown
            .filter((m, i) => months[i] === month && m.times === t)
            .map((m) => cell(m, month))
            .join('; ') || '—',
      ),
    ]);
  return { kind: 'table', caption: 'Bonus times (UTC)', head: ['Month', ...times.map((t) => TIMES_HEAD[t] ?? `Points ×${t}`)], rows };
}

/** 023 (ADR-0024): what the public rules say about secret bonuses: that they exist, what they do, when they are revealed. */
function secretBonusBlocks(c: Contest): Block[] {
  const sb = c.secretBonuses;
  if (!sb) return [];
  const ms = sb.multipliers.map((m) => `×${m}`);
  const worth = ms.length === 1 ? ms[0]! : `${ms.slice(0, -1).join(', ')} or ${ms[ms.length - 1]}`;
  const how = sb.stack ? ' (they combine when several apply)' : ' (only the largest applies)';
  const dates = [...new Set((sb.commitments.length ? sb.commitments.map((x) => x.scope) : ['*']).map((scope) => revealAt(c, scope)))];
  const when = dates.length === 1 ? `when uploads close at the end of ${formatEndInclusive(Date.parse(dates[0]!) / 1000)}` : "when each period's uploads close";
  const out: Block[] = [
    p(
      `This contest has secret bonuses. At certain times, contacts are worth ${worth}${how}. They are the same for everyone, fixed before the contest started, and revealed ${when}.`,
    ),
  ];
  if (!sb.commitments.length) out.push(p("The secret bonuses haven't been drawn yet."));
  else {
    const title = (scope: string) => (scope === '*' ? 'The whole contest' : (c.period.segments?.find((s) => s.id === scope)?.title ?? scope));
    out.push(p('Fingerprints of the secret rules (the verifier page shows them in full, and checks them after the reveal):'));
    out.push({ kind: 'list', items: sb.commitments.map((x) => `${title(x.scope)}: ${x.fingerprint.slice(0, 8)}…`) });
  }
  return out;
}

/** 023: a revealed scope's rules, under its period. */
function revealedBlocks(scopes: readonly SecretScope[] | undefined, scope: string): Block[] {
  const s = scopes?.find((x) => x.scope === scope);
  if (!s) return [];
  return [
    {
      kind: 'table',
      caption: 'Secret bonuses, now revealed',
      head: ['Bonus', 'When', 'Points'],
      rows: s.rules.map((r) => [r.label, capitalise(r.description), `×${r.times}`]),
    },
  ];
}

/** "Your score is …" for an aggregate (not segments or bingo). */
function aggregateSentences(cc: CompiledContest, agg: Aggregate, label: string, labelPlural: string): string[] {
  const out: string[] = [];
  if (agg.kind === 'segments' || agg.kind === 'bingo') return out;
  if (agg.kind === 'count')
    out.push(
      agg.of === 'entity'
        ? `Your score is the number of different ${labelPlural} you work.`
        : `Your score is the number of different ${dimWord(agg.of, cc)}s you work.`,
    );
  else if (agg.kind === 'best')
    out.push(
      agg.take === 1
        ? `Only your best credit per ${joinAnd(agg.per.map((d) => dimWord(d, cc)))} counts towards your score.`
        : `Only your best ${agg.take} credits per ${joinAnd(agg.per.map((d) => dimWord(d, cc)))} count towards your score, which is their total.`,
    );
  else out.push('Your score is the total of your points.');
  if (agg.kind !== 'count' && agg.groupMultiplier) {
    const gm = agg.groupMultiplier;
    const words = gm.per.map((d, i) => `${i === 0 ? '' : 'in '}the same ${d === 'entity' ? label : dimWord(d, cc)}`);
    out.push(`${gm.label}: once you have ${gm.minCredits} or more credits for ${words.join(' ')}, their points are multiplied by ${gm.times}.`);
  }
  if (agg.times) out.push(`Your total is then multiplied by the number of different ${dimWord(agg.times.distinct, cc)}s you work on.`);
  return out;
}

function bonusSentences(cc: CompiledContest, bonuses: Bonus[], label: string): string[] {
  return bonuses.map((b) => {
    const each = 'per' in b && b.per ? ` on each ${dimWord(b.per, cc)}` : '';
    if (b.kind === 'completeSet') return `${b.label}: ${plural(b.points, 'bonus point')} for working every ${label} in the set${each}.`;
    if (b.kind === 'workedList') return `${b.label}: ${plural(b.points, 'bonus point')} for working every station on the ${b.list} list${each}.`;
    if (b.kind === 'eachValue') {
      // 016 (ADR-0022): "your own park reference (MY_POTA_REF), or if none your own WWFF reference …".
      const members = firstOfMembers(b.of, cc) ?? [b.of];
      const what = members.map((m, i) => `${i ? 'or if none ' : ''}${valuePhrase(m, cc)}`).join(', ');
      return `${b.label}: you earn ${plural(b.points, 'point')} for each different value of ${what}, from contacts that meet the contact rules above. Each counts once.`;
    }
    return cc.bingo
      ? `${b.label}: ${plural(b.points, 'bonus point')} for the first entrant to make a full house.`
      : `${b.label}: ${plural(b.points, 'bonus point')} for the first entrant to complete the set.`;
  });
}

/**
 * The rules page's wording and layout version. Part of the cached rules page's key, so a change to
 * how rules are written (not what they say) rebuilds every contest's page on deploy. Bump it with
 * any change here, in phrases or in describe that changes a rendered page.
 *
 * 1  as first published.
 * 2  month-by-month bonus times as one table; revealed secret bonuses as a table.
 */
export const RULES_TEXT_VERSION = 2;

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
  const { short: collectShort, long: collectLong } = collectPhrases(cc, c.entity, cc.validSet);

  const pointsPhrase = pointsPhraseOf(c.points);
  const onceSentence = hasEntity
    ? keyWords.length
      ? `Each ${label} counts once per ${joinAnd(keyWords)}.`
      : `Each ${label} counts once.`
    : `Each different ${joinAnd(keyWords)} counts once.`;

  const sections: RulesSection[] = [];
  const agg = c.aggregate;
  // 011: the whole-contest board combining periods (its own aggregate, or the contest's), and whether periods differ.
  const combining = c.leaderboards.map((l) => l.aggregate ?? agg).find((x) => x.kind === 'segments');
  const periodsDiffer = combining?.kind === 'segments' && (c.period.segments ?? []).some((s) => s.rules);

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
          ...(periodsDiffer
            ? [
                `Collect: ${collectShort}, unless a period says otherwise (see "What counts in" below)`,
                combining.combine === 'entered' ? 'Score: one for each period in which you score' : "Score: each period's score, added up",
              ]
            : [
                `Collect: ${collectShort}`,
                cc.bingo
                  ? `Score: on your own ${cc.bingo.size} × ${cc.bingo.size} card, ${joinAnd([
                      ...(cc.bingo.points.square ? [`${plural(cc.bingo.points.square, 'point')} a square`] : []),
                      `${plural(cc.bingo.points.line, 'point')} a line`,
                      `${plural(cc.bingo.points.fullHouse, 'point')} for a full house`,
                    ])}`
                  : `Score: ${pointsPhrase} for each new ${hasEntity ? label : 'credit'}${keyWords.length ? `, once per ${joinAnd(keyWords)}` : ''}`,
              ]),
          `Upload your log ${byDeadline(cc.period.uploadsCloseAt)}`,
          `Entry: ${entryShort}`,
        ],
      },
    ],
  });

  // Who can enter.
  const who: Block[] = [p(c.entry.entrants === 'anyone' ? 'Anyone may enter.' : `You can enter if ${describeEntrantPredicate(c.entry.entrants, cc)}.`)];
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
  const what: Block[] = [p(periodsDiffer ? `Unless a period says otherwise below, you collect ${collectLong}.` : `You collect ${collectLong}.`)];
  const identified: Record<string, string> = {
    grid4: `Each contact's ${label} is the first four characters of the worked station's locator (GRIDSQUARE in your log), such as IO91. Contacts without a locator don't count.`,
    grid2: `Each contact's ${label} is the first two characters of the worked station's locator (GRIDSQUARE in your log), such as IO. Contacts without a locator don't count.`,
    grid6: `Each contact's ${label} is the first six characters of the worked station's locator (GRIDSQUARE in your log), such as IO91GM. Contacts without a six-character locator don't count.`,
    prefix: `Each contact's ${label} follows the CQ WPX rules: the letters and digits at the start of the callsign (G4ABC counts as G4), and a portable prefix replaces it (F/G4ABC counts as F0).`,
    prefixInitial: `Each contact counts for the first character of its CQ WPX prefix: PA0ABC, PY2XYZ and P29AB all count as P.`,
    suffixLetter: `Each contact counts for the last letter of the worked callsign's suffix: G4ABC counts as C, and M0KYB/P counts as B.`,
    potaRef: `Each contact's ${label} is the POTA park reference in your log (POTA_REF), such as GB-0001. Contacts without one don't count.`,
    sotaRef: `Each contact's ${label} is the SOTA summit reference in your log (SOTA_REF), such as G/LD-001. Contacts without one don't count.`,
    wwffRef: `Each contact's ${label} is the WWFF reference in your log (WWFF_REF), such as GFF-0001. Contacts without one don't count.`,
    myPotaRef: `Each contact's ${label} is your own POTA park reference in your log (MY_POTA_REF), such as GB-0010. Contacts without one don't count.`,
    mySotaRef: `Each contact's ${label} is your own SOTA summit reference in your log (MY_SOTA_REF), such as G/SP-004. Contacts without one don't count.`,
    myWwffRef: `Each contact's ${label} is your own WWFF reference in your log (MY_WWFF_REF), such as GFF-0010. Contacts without one don't count.`,
    satName: `Each contact's ${label} is the satellite named in your log (SAT_NAME), such as SO-50. Contacts without one don't count.`,
    baseCall: `Each contact counts for the worked station's own callsign, ignoring portable and foreign additions: M1DST/P and F/M1DST both count as M1DST.`,
    call: `Each contact counts for the worked callsign exactly as logged.`,
  };
  if (cc.entityIsCountry) {
    // 012: a zone or continent contest names what it collects; a country contest says "country".
    const what1 = c.entity.of === 'country' || c.entity.of === 'countryName' || c.entity.of === 'dxcc' ? 'country' : label;
    what.push(p(`Each contact's ${what1} comes from the worked callsign, using the country file's prefixes and its exceptions for individual callsigns.`));
    const policy = c.referenceData;
    what.push(
      p(
        policy?.countryFile === 'pinned'
          ? `Country data: country file version ${policy.countryFileVersion ?? cc.ref.countryVersion} is used throughout.`
          : 'Country data: the latest country file is used until uploads close, so its corrections to individual callsigns apply automatically. Any change is listed under Changes.',
      ),
    );
  }
  const entityMembers = firstOfMembers(c.entity.of, cc);
  if (!cc.entityIsCountry && identified[c.entity.of]) what.push(p(identified[c.entity.of]!));
  else if (entityMembers) {
    // 016 (ADR-0022): the first of several fields, in order.
    const [first, ...rest] = entityMembers.map((m) => memberPhrase(m, cc));
    const then = rest.map((x, i) => `${i === 0 ? 'if it has none' : 'if none'}, its ${x}`).join('; ');
    what.push(p(`Each contact counts for its ${first}${then ? `; ${then}` : ''}. Contacts with none of these don't count.`));
  } else if (c.entity.of.startsWith('custom.')) what.push(p(`You give each contact's ${label} yourself when you upload.`));
  // 016: a reference field may list several references (a "two-fer"); the first counts.
  if (cc.needs.some((n) => REFERENCE_LIST_FIELDS.has(n))) what.push(p('If a reference field lists more than one reference, the first one counts.'));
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
    if (!used.has(dimName) || !d || d.firstOf) continue;
    what.push({
      kind: 'table',
      caption,
      head: [capitalise(d.label), 'Includes'],
      rows: [...Object.entries(d.map).map(([g, members]) => [groupLabel(g), members.join(', ')]), [groupLabel(d.else), other]],
    });
  }
  sections.push({ id: 'what-counts', heading: 'What counts', blocks: what });

  // How you score.
  const how: Block[] = [
    p(
      cc.bingo
        ? `${onceSentence.slice(0, -1)}: your earliest contact for it marks its square on your card.`
        : `${onceSentence.slice(0, -1)}, scoring ${pointsPhrase} each time.`,
    ),
  ];
  if (typeof c.points.value !== 'number' && c.points.value.fn === 'letterValues') how.push(...letterValueBlocks(c.points.value));
  how.push(...multiplierBlocks(c.points, cc));
  how.push(...secretBonusBlocks(c));
  how.push(...revealedBlocks(opts.revealed, '*'));
  for (const t of aggregateSentences(cc, agg, label, labelPlural)) how.push(p(t));
  if (combining?.kind === 'segments')
    how.push(
      p(
        combining.combine === 'entered'
          ? 'Each period has its own challenge (below). Your overall score is the number of periods in which you score.'
          : 'Each period has its own challenge (below). Your overall score is the total of your scores in each period.',
      ),
    );
  if (cc.bingo) how.push(p('You score from your Bingo card: see "Your card" below.'));
  for (const t of bonusSentences(cc, c.bonuses ?? [], label)) how.push(p(t));
  how.push(p(`A repeat (the same ${label}${keyWords.length ? ` with the same ${joinAnd(keyWords)}` : ''}) doesn't score again: your earliest contact counts.`));
  // A points-per-contact example would mislead for Bingo, where the card decides the score.
  const example = cc.bingo ? null : workedExample(cc);
  if (example) how.push(example);
  sections.push({ id: 'how-you-score', heading: 'How you score', blocks: how });

  // 011 (ADR-0017): each period with its own rules; when periods are scored separately, also each
  // period whose contacts are narrowed (bands, modes, propagation, a condition), so no period's
  // restriction goes unstated.
  for (const seg of c.period.segments ?? []) {
    const sc = seg.contacts;
    const narrowed = !!sc && ((sc.bands && sc.bands !== 'all') || (sc.modes && sc.modes !== 'all') || !!sc.propagation || !!sc.where);
    if (!seg.rules && !(combining && narrowed) && !opts.revealed?.some((x) => x.scope === seg.id)) continue;
    const r = cc.segmentRules[seg.id] ?? cc.rules;
    const sl = r.entity.label;
    const slp = r.entity.labelPlural ?? `${sl}s`;
    const keys = r.countOncePer.map(asKey);
    const words = keys.filter((d) => d !== 'entity').map((d) => dimWord(d, cc));
    const once = keys.includes('entity')
      ? words.length
        ? `Each ${sl} counts once per ${joinAnd(words)}`
        : `Each ${sl} counts once`
      : `Each different ${joinAnd(words)} counts once`;
    const blocks: Block[] = [
      p(
        `${formatStart(cc.segments.find((x) => x.id === seg.id)!.start)} to ${formatEndInclusive(cc.segments.find((x) => x.id === seg.id)!.end)}: you collect ${collectPhrases(cc, r.entity, r.validSet).long}.`,
      ),
    ];
    if (sc?.bands && sc.bands !== 'all') blocks.push(p(`Only these bands count: ${joinAnd(sc.bands)}.`));
    if (sc?.modes && sc.modes !== 'all') blocks.push(p(`Only these modes count: ${joinAnd(sc.modes)}.`));
    if (sc?.propagation?.exclude?.length) blocks.push(p(`Contacts made via ${joinOr(sc.propagation.exclude.map((x) => PROPAGATION[x] ?? x))} don't count.`));
    if (sc?.propagation?.only?.length) blocks.push(p(`Only contacts made via ${joinOr(sc.propagation.only.map((x) => PROPAGATION[x] ?? x))} count.`));
    if (sc?.where) blocks.push(p(`A contact only counts if ${describePredicate(sc.where, cc)}.`));
    blocks.push(p(`${once}, scoring ${pointsPhraseOf(seg.rules?.points ?? c.points)} each time.`));
    // 023: a period's own points: its letter table (when the contest's differs) and its own multipliers.
    const sp = seg.rules?.points;
    if (sp) {
      const v = sp.value;
      if (typeof v !== 'number' && v.fn === 'letterValues' && JSON.stringify(v) !== JSON.stringify(c.points.value)) blocks.push(...letterValueBlocks(v));
      blocks.push(...multiplierBlocks(sp, cc));
    }
    blocks.push(...revealedBlocks(opts.revealed, seg.id));
    if (r.aggregate.kind !== 'segments' && r.aggregate.kind !== 'bingo') for (const t of aggregateSentences(cc, r.aggregate, sl, slp)) blocks.push(p(t));
    for (const t of bonusSentences(cc, r.bonuses, sl)) blocks.push(p(t));
    sections.push({ id: `segment-${seg.id}`, heading: `What counts in ${seg.title}`, blocks });
  }

  // 011 (ADR-0018): Callsign Bingo.
  if (cc.bingo) {
    const b = cc.bingo;
    const lines = linePositions(b.size, b.diagonals);
    const kinds = b.diagonals ? 'a row, a column or a diagonal' : 'a row or a column';
    const blocks: Block[] = [
      p(
        `Every entrant has their own ${b.size} × ${b.size} Bingo card of ${labelPlural} from the set above${b.freeCentre ? ', with a free square in the middle' : ''}. Working a ${label} on your card marks its square; your earliest contact for it counts.`,
      ),
      p(
        `You complete a line when every square in ${kinds} is marked (${lines.length} lines in all: ${joinAnd(lines.slice(0, 3).map((l) => lineName(l.line)))} and so on).`,
      ),
      {
        kind: 'list',
        items: [
          ...(b.points.square ? [`${plural(b.points.square, 'point')} for each marked square`] : []),
          `${plural(b.points.line, 'point')} for each completed line`,
          `${plural(b.points.fullHouse, 'point')} for a full house (every square marked)`,
        ],
      },
      p(
        'Cards are made from a secret seed, fixed by the site when the contest is published. Its fingerprint is shown with these rules from then on, and the seed is revealed when uploads close, so anyone can check every card.',
      ),
    ];
    sections.push({ id: 'your-card', heading: 'Your card', blocks });
  }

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
      if (src.countOncePer && b.segment && cc.segmentRules[b.segment.id]) parts.push("this table's own counting rule applies in place of the period's");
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
