/**
 * The shape of `worked-all/contest@1`, described once. The structural validator walks it and the
 * published JSON Schema is generated from it (research R1), so they cannot drift apart.
 * Predicates are validated semantically against the registry (validate/semantic.ts).
 */
export type Spec =
  | {
      t: 'string';
      min?: number;
      max?: number;
      pattern?: RegExp;
      patternText?: string;
      enum?: readonly string[];
      time?: true;
      code?: string;
      description?: string;
    }
  | { t: 'integer' | 'number'; min?: number; max?: number; description?: string }
  | { t: 'boolean'; description?: string }
  | { t: 'const'; value: string; code?: string }
  | { t: 'scalar' }
  | { t: 'array'; items: Spec; min?: number; max?: number; code?: string; description?: string }
  | { t: 'object'; props: Record<string, Spec>; required?: readonly string[]; description?: string }
  | { t: 'map'; values: Spec; description?: string }
  | { t: 'either'; options: readonly Spec[]; description?: string }
  | { t: 'keyed'; variants: Record<string, Spec>; description?: string }
  | { t: 'tagged'; tag: string; variants: Record<string, Spec & { t: 'object' }> }
  | { t: 'predicate'; context: 'qso' | 'entrant'; description?: string };

const str = (o: Omit<Extract<Spec, { t: 'string' }>, 't'> = {}): Spec => ({ t: 'string', ...o });
const int = (min?: number, max?: number): Spec => ({ t: 'integer', ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) });
const arr = (items: Spec, o: Omit<Extract<Spec, { t: 'array' }>, 't' | 'items'> = {}): Spec => ({ t: 'array', items, ...o });
const obj = (props: Record<string, Spec>, required: readonly string[] = [], description?: string): Spec & { t: 'object' } => ({
  t: 'object',
  props,
  required,
  ...(description ? { description } : {}),
});

const ID = str({ pattern: /^[a-z0-9][a-z0-9-]{0,47}$/, patternText: '^[a-z0-9][a-z0-9-]{0,47}$' });
const TIME = str({ time: true, description: 'RFC 3339 UTC time, e.g. 2027-01-01T00:00:00Z' });
const NAME = str({ min: 1, max: 80 });
const DIMENSION = str({ min: 1, max: 48, description: 'A field, a classification, or "entity"' });
const QSO_PREDICATE: Spec = { t: 'predicate', context: 'qso' };
const ENTRANT_PREDICATE: Spec = { t: 'predicate', context: 'entrant' };

const CONTACTS_PROPS: Record<string, Spec> = {
  bands: { t: 'either', options: [{ t: 'const', value: 'all' }, arr(str({ min: 1, max: 8 }), { min: 1 })] },
  modes: { t: 'either', options: [{ t: 'const', value: 'all' }, arr(str({ min: 1, max: 20 }), { min: 1 })] },
  propagation: obj({ exclude: arr(str({ min: 1, max: 12 })), only: arr(str({ min: 1, max: 12 })) }),
  station: obj({ operatorCredit: { t: 'boolean' }, excludeStations: arr(str({ min: 3, max: 20 })) }, ['operatorCredit']),
  where: QSO_PREDICATE,
};

const VALID_SET: Spec = {
  t: 'keyed',
  variants: {
    list: str({ min: 1, max: 48 }),
    countryFile: obj({
      continent: {
        t: 'either',
        options: [str({ enum: ['AF', 'AN', 'AS', 'EU', 'NA', 'OC', 'SA'] }), arr(str({ enum: ['AF', 'AN', 'AS', 'EU', 'NA', 'OC', 'SA'] }), { min: 1 })],
      },
      includeWaeOnly: { t: 'boolean' },
    }),
    maidenhead: obj(
      {
        fields: arr(str({ pattern: /^[A-R]{2}$/i, patternText: '^[A-Ra-r]{2}$' }), { min: 1 }),
        level: { t: 'integer', min: 2, max: 6, description: '2 (fields), 4 (squares) or 6 (subsquares)' },
      },
      ['fields', 'level'],
    ),
    builtin: str({ enum: ['prefixInitials'] }),
    values: arr({ t: 'scalar' }, { min: 1, max: 5000, code: 'EMPTY_VALID_SET' }),
  },
};

const DISTINCT_TIMES = obj({ distinct: DIMENSION }, ['distinct']);
const GROUP_MULTIPLIER = obj({ per: arr(DIMENSION, { min: 1, max: 4 }), minCredits: int(1, 1000), times: int(2, 100), label: NAME }, [
  'per',
  'minCredits',
  'times',
  'label',
]);

const AGGREGATE: Spec = {
  t: 'tagged',
  tag: 'kind',
  variants: {
    sum: obj({ kind: { t: 'const', value: 'sum' }, times: DISTINCT_TIMES, groupMultiplier: GROUP_MULTIPLIER }, ['kind']),
    best: obj(
      { kind: { t: 'const', value: 'best' }, per: arr(DIMENSION, { min: 1 }), take: int(1, 1000), times: DISTINCT_TIMES, groupMultiplier: GROUP_MULTIPLIER },
      ['kind', 'per', 'take'],
    ),
    count: obj({ kind: { t: 'const', value: 'count' }, of: DIMENSION, times: DISTINCT_TIMES }, ['kind', 'of']),
    segments: obj(
      { kind: { t: 'const', value: 'segments' }, combine: str({ enum: ['sum', 'entered'] }) },
      ['kind'],
      'A whole-contest board combining per-segment scores (011).',
    ),
    bingo: obj({ kind: { t: 'const', value: 'bingo' } }, ['kind'], "Squares, lines and a full house of the entrant's Bingo card (011)."),
  },
};

const BONUS: Spec = {
  t: 'tagged',
  tag: 'kind',
  variants: {
    completeSet: obj({ kind: { t: 'const', value: 'completeSet' }, points: int(1, 100000), per: DIMENSION, label: NAME }, ['kind', 'points', 'label']),
    firstToComplete: obj({ kind: { t: 'const', value: 'firstToComplete' }, points: int(1, 100000), label: NAME }, ['kind', 'points', 'label']),
    workedList: obj({ kind: { t: 'const', value: 'workedList' }, list: str({ min: 1, max: 48 }), points: int(1, 100000), per: DIMENSION, label: NAME }, [
      'kind',
      'list',
      'points',
      'label',
    ]),
    eachValue: obj(
      { kind: { t: 'const', value: 'eachValue' }, of: DIMENSION, points: int(1, 100000), label: NAME },
      ['kind', 'of', 'points', 'label'],
      'Points for each different value of a field among the contacts that meet the contact rules (016).',
    ),
  },
};

const ENTITY = obj(
  { of: DIMENSION, label: str({ min: 1, max: 40 }), labelPlural: str({ min: 1, max: 40 }), validSet: VALID_SET, displayAs: str({ enum: ['code', 'name'] }) },
  ['of', 'label'],
);

const POINTS = obj(
  {
    value: {
      t: 'either',
      options: [
        int(0, 100000),
        obj({ fn: { t: 'const', value: 'distanceKm' } }, ['fn']),
        obj({ fn: { t: 'const', value: 'distanceBands' }, km: int(1, 40000) }, ['fn', 'km']),
        // 023 (ADR-0023): the letters of a callsign, each worth its value in the table.
        obj(
          {
            fn: { t: 'const', value: 'letterValues' },
            of: str({ enum: ['call', 'baseCall'] }),
            values: { t: 'map', values: int(0, 100) },
            digits: str({ enum: ['face', 'table'] }),
            partial: { t: 'boolean' },
          },
          ['fn', 'of', 'values'],
        ),
      ],
    },
    multipliers: arr(obj({ when: QSO_PREDICATE, times: int(2, 10), label: NAME }, ['when', 'times', 'label']), { max: 50 }),
    stack: { t: 'boolean' },
  },
  ['value'],
);

/**
 * 023 (ADR-0024): secret bonus multipliers. The public file holds only a fingerprint per scope (a
 * segment id, or "*" for the whole contest); the rules themselves are in a private secrets file.
 */
const SECRET_BONUSES = obj(
  {
    multipliers: arr(int(2, 10), { min: 1, max: 4 }),
    stack: { t: 'boolean' },
    commitments: arr(
      obj(
        {
          scope: str({ min: 1, max: 48 }),
          fingerprint: str({ pattern: /^[0-9a-f]{64}$/, patternText: '^[0-9a-f]{64}$' }),
        },
        ['scope', 'fingerprint'],
      ),
      { max: 24 },
    ),
  },
  ['multipliers', 'commitments'],
);

/** 011 (ADR-0017): a segment's own counting rules. */
const SEGMENT_RULES = obj(
  { entity: ENTITY, countOncePer: arr(DIMENSION, { min: 1, max: 8 }), points: POINTS, aggregate: AGGREGATE, bonuses: arr(BONUS, { max: 20 }) },
  [],
  "This period's own counting rules (011); anything not given comes from the contest.",
);

/** 011 (ADR-0018): Callsign Bingo. */
const BINGO = obj(
  {
    size: { t: 'integer', min: 3, max: 5, description: '3, 4 or 5 (squares per side)' },
    freeCentre: { t: 'boolean' },
    diagonals: { t: 'boolean' },
    points: obj({ square: int(0, 100), line: int(0, 1000), fullHouse: int(0, 10000) }, ['line', 'fullHouse']),
  },
  ['size', 'points'],
  "Callsign Bingo: each entrant's card is drawn from entity.validSet with the contest's seed (011).",
);

export const CONTEST_SPEC: Spec & { t: 'object' } = obj(
  {
    $schema: str({ max: 200 }),
    schema: { t: 'const', value: 'worked-all/contest@1', code: 'SCHEMA_VERSION' },
    id: ID,
    title: NAME,
    tagline: str({ max: 160 }),
    period: obj(
      {
        start: TIME,
        end: TIME,
        uploadsCloseAt: TIME,
        segments: arr(
          obj({ id: ID, title: NAME, start: TIME, end: TIME, uploadsCloseAt: TIME, contacts: obj(CONTACTS_PROPS), rules: SEGMENT_RULES }, [
            'id',
            'title',
            'start',
            'end',
          ]),
          { max: 24 },
        ),
      },
      ['start', 'end', 'uploadsCloseAt'],
    ),
    entry: obj(
      {
        entrants: { t: 'either', options: [{ t: 'const', value: 'anyone' }, ENTRANT_PREDICATE] },
        groups: obj({ label: NAME, from: str({ min: 1, max: 48 }) }, ['label', 'from']),
        declarations: arr(
          obj({ id: ID, label: NAME, options: arr(str({ min: 1, max: 40 }), { min: 2, max: 12 }), lock: str({ enum: ['never', 'on-first-upload'] }) }, [
            'id',
            'label',
            'options',
            'lock',
          ]),
          { max: 10 },
        ),
        membershipAt: str({ enum: ['qso', 'now'] }),
      },
      ['entrants'],
    ),
    contacts: obj(CONTACTS_PROPS, ['bands', 'modes']),
    dimensions: {
      t: 'map',
      values: {
        t: 'either',
        options: [
          obj({ firstOf: arr(DIMENSION, { min: 2, max: 8 }) }, ['firstOf'], 'The first of these fields that has a value (016).'),
          obj({ map: { t: 'map', values: arr({ t: 'scalar' }, { min: 1 }) }, of: DIMENSION, else: str({ min: 1, max: 40 }) }, ['map', 'else']),
        ],
      },
    },
    entity: ENTITY,
    countOncePer: arr(DIMENSION, { min: 1, max: 8 }),
    points: POINTS,
    aggregate: AGGREGATE,
    bonuses: arr(BONUS, { max: 20 }),
    bingo: BINGO,
    secretBonuses: SECRET_BONUSES,
    customFields: arr(
      obj({ id: ID, label: NAME, appliesWhen: QSO_PREDICATE, validSet: VALID_SET, required: { t: 'boolean' } }, ['id', 'label', 'validSet', 'required']),
      { max: 10 },
    ),
    referenceData: obj({
      countryFile: str({ enum: ['follow', 'pinned'] }),
      countryFileVersion: str({ pattern: /^\d{4}-\d{2}-\d{2}$/, patternText: '^\\d{4}-\\d{2}-\\d{2}$' }),
      lists: { t: 'map', values: str({ enum: ['follow', 'pinned'] }) },
    }),
    leaderboards: arr(
      obj(
        {
          id: ID,
          title: NAME,
          entrants: ENTRANT_PREDICATE,
          contacts: obj(CONTACTS_PROPS),
          countOncePer: arr(DIMENSION, { min: 1, max: 8 }),
          aggregate: AGGREGATE,
          segment: ID,
          breakdown: arr(DIMENSION, { min: 1, max: 2 }),
          hidden: { t: 'boolean' },
          callsignTiles: { t: 'boolean' },
        },
        ['id', 'title'],
      ),
      { min: 1, max: 20, code: 'TOO_MANY' },
    ),
    awards: arr(obj({ id: ID, title: NAME, leaderboard: ID, places: int(1, 10), minimumScore: int(0) }, ['id', 'title', 'leaderboard', 'places']), {
      max: 50,
      code: 'TOO_MANY',
    }),
    awardPolicy: obj({ oneAwardPerEntrant: { t: 'boolean' } }, ['oneAwardPerEntrant']),
    ranking: obj({ tieBreak: arr(str({ enum: ['score:desc', 'entities:desc', 'reachedAt:asc', 'firstUploadAt:asc'] }), { min: 1, max: 4 }) }, ['tieBreak']),
    text: obj({ aim: str({ max: 4000 }), notes: arr(str({ max: 2000 }), { max: 30 }), interpretations: arr(str({ max: 2000 }), { max: 30 }) }),
  },
  ['schema', 'id', 'title', 'period', 'entry', 'contacts', 'entity', 'countOncePer', 'points', 'aggregate', 'leaderboards'],
  'A Worked All contest (worked-all/contest@1).',
);

export const LIMITS = { bytes: 256 * 1024, predicateDepth: 8, listRefs: 50 } as const;

/** 023 (ADR-0024, data-model §2): the private secrets file, worked-all/secret-bonuses@1. */
export const SECRETS_SPEC = obj(
  {
    $schema: str({ max: 200 }),
    format: { t: 'const', value: 'worked-all/secret-bonuses@1', code: 'WRONG_FORMAT' },
    contest: ID,
    draw: obj(
      {
        poolVersion: int(1, 1000),
        seed: str({ min: 1, max: 200 }),
        spec: arr(obj({ times: int(2, 10), count: int(1, 10) }, ['times', 'count']), { min: 1, max: 4 }),
        exclude: arr(str({ min: 1, max: 80 }), { max: 50 }),
      },
      ['poolVersion', 'seed', 'spec'],
    ),
    scopes: arr(
      obj(
        {
          scope: str({ min: 1, max: 48 }),
          salt: str({ pattern: /^[0-9a-f]{32}$/, patternText: '^[0-9a-f]{32}$' }),
          rules: arr(
            obj({ when: QSO_PREDICATE, times: int(2, 10), label: NAME, description: str({ min: 1, max: 200 }), template: str({ min: 1, max: 80 }) }, [
              'when',
              'times',
              'label',
              'description',
            ]),
            { min: 1, max: 10 },
          ),
        },
        ['scope', 'salt', 'rules'],
      ),
      { max: 24 },
    ),
  },
  ['format', 'contest', 'scopes'],
  'Secret bonus rules for one contest (worked-all/secret-bonuses@1): private until each period is revealed.',
);
