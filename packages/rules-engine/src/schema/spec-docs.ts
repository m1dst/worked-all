/**
 * 022: what every setting of a contest file means, in plain English, keyed by its path (see
 * docs/walk.ts for the path scheme). Written once here; the JSON Schema, the vocabulary and the
 * rules reference are generated from it, and docs.test.ts fails when a setting has no entry or an
 * entry names a setting that no longer exists. A reused part (the contact rules, the aggregate,
 * bonuses, the entity, points) is described once, at its first path.
 *
 * Each entry: `d` (the description) and, where an example makes it clearer, `e` (example values).
 */
export interface SettingDoc {
  d: string;
  e?: readonly unknown[];
}

export const SPEC_DOCS: Record<string, SettingDoc> = {
  // ── The file ────────────────────────────────────────────────────────────────────────────────────
  $schema: { d: 'Optional link to this JSON Schema, so editors show these descriptions and check the file as you type.', e: ['/schema/contest@1.schema.json'] },
  schema: { d: 'The format and its version. Always "worked-all/contest@1".', e: ['worked-all/contest@1'] },
  id: {
    d: "The contest's permanent id, used in its web address (/contests/<id>) and by every command. Lower-case letters, digits and hyphens, starting with a letter or digit, up to 48 characters. It can't change once entrants exist.",
    e: ['wae-2027', 'parishes-2023'],
  },
  title: { d: 'The name shown everywhere: on the site, the rules page, results and certificates. Up to 80 characters.', e: ['Worked All Europe 2027'] },
  tagline: {
    d: 'Optional one-line summary shown under the title on the contest page. Up to 160 characters.',
    e: ['Work as many European countries as you can'],
  },

  // ── Who can enter ───────────────────────────────────────────────────────────────────────────────
  entry: { d: 'Who may enter, any club or group they belong to, and anything they declare when they enter (such as a power category).' },
  'entry.entrants': {
    d: 'Who may enter: "anyone", or a condition on the entrant (for example on the members list). The condition uses entrant fields (callsign, group) and the same operators as contact conditions.',
    e: ['anyone', { callsign: { inList: 'members' } }],
  },
  'entry.groups': { d: 'Optional: put entrants in groups (usually their club), taken from a list, for club tables and group leaderboards.' },
  'entry.groups.label': { d: 'What a group is called on the site, for example "Club".', e: ['Club'] },
  'entry.groups.from': { d: 'The list whose group values give each entrant their group (for example the invited clubs list).', e: ['invited'] },
  'entry.declarations': {
    d: 'Choices each entrant makes when they enter, such as a power category. Leaderboards and awards can use them as fields named "declaration.<id>".',
  },
  'entry.declarations[].id': { d: 'The choice\'s id; conditions refer to it as "declaration.<id>".', e: ['power'] },
  'entry.declarations[].label': { d: 'The question shown to the entrant.', e: ['Power category'] },
  'entry.declarations[].options': { d: 'The answers they can pick from (2 to 12).', e: [['10W', '50W', '100W', '400W']] },
  'entry.declarations[].lock': {
    d: '"never": the entrant can change their answer at any time. "on-first-upload": fixed once they upload their first log.',
    e: ['on-first-upload'],
  },
  'entry.membershipAt': {
    d: 'When list membership is judged for list conditions: "qso" (at the time of each contact, the default) or "now" (as the list stands today).',
    e: ['qso'],
  },

  // ── Which contacts count ────────────────────────────────────────────────────────────────────────
  contacts: { d: "Which of an entrant's contacts count at all: bands, modes, propagation, which station made them, and any extra condition." },
  'contacts.bands': {
    d: '"all", or the list of bands that count (ADIF band names such as "20m", "2m", "70cm").',
    e: ['all', ['80m', '40m', '20m', '15m', '10m']],
  },
  'contacts.modes': { d: '"all", or the list of modes that count (as loggers record them, such as "SSB", "CW", "FT8").', e: ['all', ['CW']] },
  'contacts.propagation': { d: 'Optional: leave out, or count only, contacts made via some propagation modes (from ADIF PROP_MODE).' },
  'contacts.propagation.exclude': {
    d: 'Propagation modes that don\'t count, as ADIF PROP_MODE codes (for example "INTERNET", "ECH", "RPT").',
    e: [['INTERNET', 'ECH']],
  },
  'contacts.propagation.only': { d: 'If given, only contacts made via these propagation modes count.', e: [['EME']] },
  'contacts.station': { d: "Optional: which station's contacts count for the entrant." },
  'contacts.station.operatorCredit': {
    d: "true: contacts the entrant made operating another station (a club or contest callsign) count when their callsign is in the log's OPERATOR field. false: only contacts made with their own callsign count.",
  },
  'contacts.station.excludeStations': { d: "Station callsigns whose contacts never count (for example the club's own special-event call).", e: [['GB2XYZ']] },
  'contacts.where': {
    d: 'An extra condition every counting contact must meet. See "Conditions" for the shape and the operators.',
    e: [{ cnty: { ne: '' } }, { any: [{ mode: { eq: 'CW' } }, { band: { in: ['6m', '4m'] } }] }],
  },

  // ── Classifications ─────────────────────────────────────────────────────────────────────────────
  dimensions: {
    d: "Your own classifications of a contact, usable wherever a field is (in countOncePer, aggregate, breakdown, conditions). Each is either a mapping of a field's values to labels, or the first of several fields that has a value. The built-in modeGroup and bandGroup always exist; defining one with the same name here replaces the built-in for this contest (as wam-2022 does).",
  },
  'dimensions{}|0.firstOf': {
    d: 'The classification is the first of these fields (or classifications) that has a value, in order (2 to 8).',
    e: [['potaRef', 'wwffRef']],
  },
  'dimensions{}|1.map': { d: 'Labels and the values of the field that map to each.', e: [{ Phone: ['SSB', 'FM', 'AM'], CW: ['CW'] }] },
  'dimensions{}|1.of': { d: 'The field whose values are mapped (default: "mode").', e: ['mode'] },
  'dimensions{}|1.else': { d: 'The label for any value not in the map.', e: ['Data'] },

  // ── What is collected ───────────────────────────────────────────────────────────────────────────
  entity: { d: 'What entrants collect: countries, squares, counties, members, parks… and, optionally, which values are valid.' },
  'entity.of': {
    d: 'The field (or classification) whose value is the thing collected, such as "dxcc", "grid4", "cnty" or "call".',
    e: ['dxcc', 'grid4', 'cnty'],
  },
  'entity.label': { d: 'What one of them is called in the rules and on the site.', e: ['country', 'square'] },
  'entity.labelPlural': { d: 'The plural, when it isn\'t the label plus "s".', e: ['counties'] },
  'entity.validSet': {
    d: 'Optional: which values count. One of: a list, the country file, Maidenhead squares, a built-in set, or values given here. Contacts with any other value don\'t count. When the entity is a value the entrant supplies ("custom.<id>"), the custom field\'s own validSet checks what they type and this one decides what counts; the presets give the same list in both.',
  },
  'entity.validSet<list>': { d: 'The name of a list the installation holds (see the list file format); only its values count.', e: ['uk-counties-2015'] },
  'entity.validSet<countryFile>': { d: 'Countries from the country file (cty.dat), optionally only some continents.' },
  'entity.validSet<countryFile>.continent': {
    d: 'Only countries on this continent, or these continents (AF, AN, AS, EU, NA, OC, SA).',
    e: ['EU', ['EU', 'AS']],
  },
  'entity.validSet<countryFile>.includeWaeOnly': { d: 'For Europe: also count the WAE-only entities (such as Sicily or Shetland). Default true.' },
  'entity.validSet<maidenhead>': { d: 'Maidenhead locator squares inside the given fields, at a given precision.' },
  'entity.validSet<maidenhead>.fields': { d: 'The two-letter fields that count.', e: [['IO', 'JO']] },
  'entity.validSet<maidenhead>.level': { d: 'Precision: 2 (fields), 4 (squares, the usual) or 6 (subsquares).', e: [4] },
  'entity.validSet<builtin>': {
    d: 'A set built into the engine: "prefixInitials" (the letters and digits that callsign prefixes can start with).',
    e: ['prefixInitials'],
  },
  'entity.validSet<values>': { d: 'The valid values written out here (1 to 5,000).', e: [['A', 'B', 'C']] },
  'entity.displayAs': {
    d: '"code" or "name": how entities are shown on progress grids and entrant pages (for countries, "name" shows "Andorra" rather than "C3").',
    e: ['name'],
  },

  // ── Counting and points ─────────────────────────────────────────────────────────────────────────
  countOncePer: {
    d: 'How often the same entity can score: once overall (["entity"]), or once per band, mode group, day and so on. Each listed field or classification makes another "slot" in which the entity can be worked again.',
    e: [['entity'], ['entity', 'modeGroup'], ['entity', 'band', 'modeGroup']],
  },
  points: { d: 'What each counting contact (each credit) is worth.' },
  'points.value': {
    d: 'Points per credit: a number, the distance in kilometres ({"fn":"distanceKm"}), one point per band of distance ({"fn":"distanceBands","km":100}), or the letter values of a callsign ({"fn":"letterValues",…}).',
    e: [1, { fn: 'distanceKm' }, { fn: 'distanceBands', km: 100 }, { fn: 'letterValues', of: 'call', values: { A: 1, B: 3, '…': '…' } }],
  },
  'points.value|1.fn': { d: '"distanceKm": a credit is worth the distance in kilometres between the two stations.' },
  'points.value|2.fn': { d: '"distanceBands": a credit is worth one point for each whole band of distance.' },
  'points.value|2.km': { d: 'The width of each distance band in kilometres.', e: [100] },
  'points.value|3.fn': {
    d: '"letterValues": a credit is worth the sum of the values of the characters of a callsign, like a Scrabble word (023).',
  },
  'points.value|3.of': {
    d: 'Which callsign is scored: "call" (the worked callsign as logged, so /P and /M count) or "baseCall" (without /P, /M or a prefix).',
    e: ['call', 'baseCall'],
  },
  'points.value|3.values': {
    d: 'The value of each letter (and, with digits "table", each digit): single characters A to Z or 0 to 9, each worth a whole number from 0 to 100. Any other character scores nothing.',
    e: [{ A: 1, B: 3, C: 3, D: 2, E: 1, '…': '…', Q: 10, Z: 10 }],
  },
  'points.value|3.digits': {
    d: '"face" (the default): each digit scores its face value (9 scores 9). "table": digits score their value in values, or nothing when absent.',
    e: ['face', 'table'],
  },
  'points.value|3.partial': {
    d: 'false (the default): values must give all 26 letters. true: a letter missing from values scores nothing.',
  },
  'points.multipliers': { d: 'Contacts meeting a condition are worth more (up to 50 rules).' },
  'points.multipliers[].when': { d: 'The condition (see "Conditions").', e: [{ mode: { eq: 'CW' } }] },
  'points.multipliers[].times': { d: 'The multiplier, 2 to 10.', e: [2] },
  'points.multipliers[].label': { d: 'The name shown in the rules and explanations.', e: ['CW counts double'] },
  'points.stack': { d: 'When several multipliers apply: true multiplies them together; false (the default) uses only the largest.' },

  // ── Totals ──────────────────────────────────────────────────────────────────────────────────────
  aggregate: {
    d: 'How credits become an entrant\'s score: "sum" (add them up), "best" (only the best few per band or mode), "count" (count different values), "segments" (add up the periods) or "bingo" (a Bingo card).',
  },
  'aggregate<sum>': { d: "The score is the total of all credits' points." },
  'aggregate<sum>.times': { d: 'Optional: then multiply the total by the number of different values of a field worked (classic contest multipliers).' },
  'aggregate<sum>.times.distinct': { d: 'The field whose different values multiply the total.', e: ['dxcc'] },
  'aggregate<sum>.groupMultiplier': {
    d: "Optional: once an entrant has enough credits in the same group (for example the same country), those credits' points are multiplied.",
  },
  'aggregate<sum>.groupMultiplier.per': { d: 'What makes a group: one to four fields, such as ["entity"] or ["entity", "band"].', e: [['entity']] },
  'aggregate<sum>.groupMultiplier.minCredits': { d: 'How many credits in a group before the multiplier applies.', e: [3] },
  'aggregate<sum>.groupMultiplier.times': { d: 'The multiplier, 2 to 100.', e: [2] },
  'aggregate<sum>.groupMultiplier.label': { d: 'The name shown in the rules.', e: ['Full house'] },
  'aggregate<best>': {
    d: 'Only an entrant\'s best few credits per group count, and the score is their total. Each credit comes from one contact and carries its band, mode and so on, so a group can use fields that countOncePer doesn\'t. With 1 point per credit, "best 3 per band" simply caps each band at 3 credits.',
  },
  'aggregate<best>.per': { d: 'What makes a group, for example ["band"].', e: [['band']] },
  'aggregate<best>.take': { d: 'How many credits per group count.', e: [3] },
  'aggregate<count>': { d: 'The score is the number of different values of a field among the credits (for example how many countries).' },
  'aggregate<count>.of': { d: 'The field whose different values are counted.', e: ['entity', 'dxcc'] },
  'aggregate<segments>': { d: "A whole-contest table combining the periods' scores (contests with period.segments)." },
  'aggregate<segments>.combine': {
    d: '"sum" (the default): add up each period\'s score. "entered": one point for each period in which the entrant scores.',
    e: ['sum'],
  },
  'aggregate<bingo>': { d: "The score comes from the entrant's Bingo card: squares, lines and a full house (see bingo)." },

  // ── Bonuses ─────────────────────────────────────────────────────────────────────────────────────
  bonuses: { d: 'Extra points on top of the score (up to 20).' },
  'bonuses[]<completeSet>': { d: 'Bonus points for working every value in the valid set (for example every county).' },
  'bonuses[]<completeSet>.points': { d: 'The bonus.', e: [50] },
  'bonuses[]<completeSet>.per': { d: 'Optional: award it again for each value of this field (for example once per band).', e: ['band'] },
  'bonuses[]<completeSet>.label': { d: 'The name shown in the rules and on leaderboards.', e: ['All counties'] },
  'bonuses[]<firstToComplete>': { d: 'Bonus points for the first entrant to complete the set.' },
  'bonuses[]<firstToComplete>.points': { d: 'The bonus.', e: [25] },
  'bonuses[]<firstToComplete>.label': { d: 'The name shown in the rules.', e: ['First to finish'] },
  'bonuses[]<workedList>': { d: 'Bonus points for working every station on a list (for example every committee member).' },
  'bonuses[]<workedList>.list': { d: 'The list of stations to work.', e: ['committee'] },
  'bonuses[]<workedList>.points': { d: 'The bonus.', e: [20] },
  'bonuses[]<workedList>.per': { d: 'Optional: award it again for each value of this field.', e: ['modeGroup'] },
  'bonuses[]<workedList>.label': { d: 'The name shown in the rules.', e: ['Committee sweep'] },
  'bonuses[]<eachValue>': { d: 'Points for each different value of a field among the counting contacts (for example each special-event station).' },
  'bonuses[]<eachValue>.of': { d: 'The field or classification counted (not "entity").', e: ['sig'] },
  'bonuses[]<eachValue>.points': { d: 'Points per different value.', e: [5] },
  'bonuses[]<eachValue>.label': { d: 'The name shown in the rules.', e: ['Activator bonus'] },

  // ── Bingo ───────────────────────────────────────────────────────────────────────────────────────
  bingo: {
    d: "Callsign Bingo: each entrant gets their own card of targets drawn from entity.validSet with the contest's seed; working a target marks its square.",
  },
  'bingo.size': { d: 'Squares per side: 3, 4 or 5.', e: [5] },
  'bingo.freeCentre': { d: 'true: the centre square is free (odd sizes only).' },
  'bingo.diagonals': { d: 'true: the two diagonals count as lines as well as rows and columns.' },
  'bingo.points': { d: 'What a marked square, a completed line and a full card are worth.' },
  'bingo.points.square': { d: 'Points per marked square (default 0).', e: [1] },
  'bingo.points.line': { d: 'Points per completed line.', e: [10] },
  'bingo.points.fullHouse': { d: 'Points for marking every square.', e: [50] },

  // ── Secret bonuses ──────────────────────────────────────────────────────────────────────────────
  secretBonuses: {
    d: 'Optional: bonus multipliers that are secret until uploads close (023). The file holds only a fingerprint for each period; the rules themselves are in a private secrets file (secret-bonuses@1) that the site checks against the fingerprints. The rules page says the bonuses exist, which multipliers they use and when they are revealed.',
  },
  'secretBonuses.multipliers': {
    d: 'The multipliers the secret rules may use, shown on the rules page: one to four whole numbers from 2 to 10.',
    e: [[2, 3]],
  },
  'secretBonuses.stack': { d: 'As points.stack: false (the default) applies only the largest multiplier, public or secret; true multiplies them together.' },
  'secretBonuses.commitments': {
    d: 'One fingerprint per period with secret rules (up to 24). Written by "contest bonuses draw" or "contest bonuses seal"; leave it empty until the bonuses are drawn (the contest can\'t be published until then).',
  },
  'secretBonuses.commitments[].scope': {
    d: 'The period the rules apply to: a segment id, or "*" for the whole contest.',
    e: ['jan', '*'],
  },
  'secretBonuses.commitments[].fingerprint': {
    d: "SHA-256 of the period's rules and a secret salt, 64 lower-case hex characters. Published with the rules, it proves the secret rules were fixed before the contest and lets anyone check them after the reveal.",
  },

  // ── Custom fields ───────────────────────────────────────────────────────────────────────────────
  customFields: {
    d: 'Values the entrant supplies for some contacts when their log doesn\'t have them (up to 10). The upload preview asks for them; rules use them as fields named "custom.<id>".',
  },
  'customFields[].id': { d: 'The field\'s id; rules refer to it as "custom.<id>".', e: ['parish'] },
  'customFields[].label': { d: 'The question shown on the upload preview.', e: ['Parish'] },
  'customFields[].appliesWhen': { d: 'Optional: only contacts meeting this condition need the value.', e: [{ band: { in: ['2m', '70cm'] } }] },
  'customFields[].required': { d: "true: contacts without a value don't count; false: they count without it." },

  // ── Reference data ──────────────────────────────────────────────────────────────────────────────
  referenceData: { d: 'Which version of the country file and lists the contest uses.' },
  'referenceData.countryFile': {
    d: '"follow" (the default): use the newest country file the installation imports. "pinned": keep one version for the whole contest, so a country change can\'t move scores.',
    e: ['pinned'],
  },
  'referenceData.countryFileVersion': { d: 'With "pinned": the country file version, as a date (YYYY-MM-DD).', e: ['2026-11-30'] },
  'referenceData.lists': { d: 'Lists the contest uses, each "follow" (the newest version) or pinned to a version.', e: [{ members: 'follow' }] },

  // ── Leaderboards ────────────────────────────────────────────────────────────────────────────────
  leaderboards: {
    d: 'The tables entrants are ranked on (1 to 20). Each can narrow who appears, which contacts count and how they score; anything not given comes from the contest.',
  },
  'leaderboards[].id': { d: "The table's id, used in its web address and by awards.", e: ['overall', 'cw'] },
  'leaderboards[].title': { d: "The table's name on the site.", e: ['Overall', 'CW only'] },
  'leaderboards[].entrants': {
    d: 'Optional: only entrants meeting this condition appear (for example a power category).',
    e: [{ 'declaration.power': { eq: '10W' } }],
  },
  'leaderboards[].contacts': {
    d: "Optional: extra contact rules for this table, applied on top of the contest's: a contact must pass both. Bands and modes are optional here (the contest's still apply).",
  },
  'leaderboards[].contacts.where': { d: 'An extra condition every contact on this table must meet.', e: [{ mode: { eq: 'CW' } }] },
  'leaderboards[].countOncePer': { d: "Optional: this table's own counting rule (see countOncePer).", e: [['entity', 'band']] },
  'leaderboards[].segment': { d: 'For contests with periods: the period this table covers.', e: ['jan'] },
  'leaderboards[].breakdown': {
    d: "One or two fields to break each entrant's points down by, shown as extra columns (for example points per mode group).",
    e: [['modeGroup']],
  },
  'leaderboards[].hidden': { d: "true: the table isn't shown on the site (it can still feed awards)." },
  'leaderboards[].callsignTiles': {
    d: 'true: callsigns on this table are shown as letter tiles, each with its value. Only for contests whose points are letter values (023).',
  },

  // ── Awards ──────────────────────────────────────────────────────────────────────────────────────
  awards: { d: 'Optional: certificates for the top places on a leaderboard (up to 50). Leave it out for a contest without awards.' },
  'awards[].id': { d: "The award's id.", e: ['overall-winner'] },
  'awards[].title': { d: "The award's name on results and certificates.", e: ['Overall winner'] },
  'awards[].leaderboard': { d: "The leaderboard it's awarded from.", e: ['overall'] },
  'awards[].places': { d: 'How many places get it (1 to 10).', e: [3] },
  'awards[].minimumScore': { d: 'Optional: the score needed to qualify (default 1).', e: [10] },
  awardPolicy: { d: 'Optional: rules across all awards. Without it, an entrant can receive several awards.' },
  'awardPolicy.oneAwardPerEntrant': { d: 'true: an entrant receives at most one award; the next eligible entrant gets any others.' },

  // ── Ranking ─────────────────────────────────────────────────────────────────────────────────────
  ranking: { d: 'How ties are broken.' },
  'ranking.tieBreak': {
    d: 'The order of comparisons for ranking: "score:desc" (higher score), "entities:desc" (more entities), "reachedAt:asc" (reached the score first), "firstUploadAt:asc" (uploaded first). Default ["score:desc", "reachedAt:asc"].',
    e: [['score:desc', 'reachedAt:asc']],
  },

  // ── Wording ─────────────────────────────────────────────────────────────────────────────────────
  text: { d: 'Your own words for the rules page; everything else on it is generated from the settings.' },
  'text.aim': { d: 'A paragraph saying what the contest is for, shown first.', e: ['Work as many European countries as you can, on any band.'] },
  'text.notes': { d: 'Extra notes, each a paragraph (up to 30).' },
  'text.interpretations': { d: 'Rulings on questions entrants asked, each a paragraph, shown under "Interpretations".' },

  // ── Dates (walked last) ─────────────────────────────────────────────────────────────────────────
  period: { d: 'When contacts count and when logs can be uploaded; optionally split into periods (such as months) with their own tables and rules.' },
  'period.start': { d: 'The first moment contacts count (UTC, RFC 3339).', e: ['2027-01-01T00:00:00Z'] },
  'period.end': { d: "The moment contacts stop counting (exclusive: a contact at exactly this time doesn't count).", e: ['2027-12-01T00:00:00Z'] },
  'period.uploadsCloseAt': {
    d: 'The last moment logs can be uploaded; usually a few days after the end. Results are then judged.',
    e: ['2027-12-05T00:00:00Z'],
  },
  'period.segments': { d: 'Optional: periods within the contest (up to 24), such as months, each with its own leaderboard and, optionally, its own rules.' },
  'period.segments[].id': { d: "The period's id, used by leaderboards (leaderboards[].segment).", e: ['jan'] },
  'period.segments[].title': { d: "The period's name on the site.", e: ['January: continents'] },
  'period.segments[].start': { d: 'When the period starts (UTC).', e: ['2027-01-01T00:00:00Z'] },
  'period.segments[].end': { d: 'When it ends (exclusive).', e: ['2027-02-01T00:00:00Z'] },
  'period.segments[].uploadsCloseAt': { d: "Optional: when uploads for this period close (default: the contest's)." },
  'period.segments[].contacts': { d: "Optional: extra contact rules for this period, applied on top of the contest's: a contact must pass both." },
  'period.segments[].contacts.where': { d: 'An extra condition for contacts in this period.', e: [{ band: { eq: '10m' } }] },
  'period.segments[].rules': { d: "Optional: this period's own counting rules; anything not given comes from the contest." },
  'period.segments[].rules.countOncePer': { d: "This period's own counting rule (see countOncePer).", e: [['entity']] },
  'period.segments[].rules.bonuses': { d: "This period's own bonuses (see bonuses)." },
};
