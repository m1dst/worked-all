/**
 * The country-file update, one bounded stage per scheduled invocation (research R2, ADR-0007):
 *
 *   check  conditional fetch; peek the version marker; stage the raw text if it is newer
 *   parse  parse, sanity-check (by stored counts, no table load), compile, store the version, in
 *          three invocations (each half of the file, then the merge)
 *   diff   change summary against the previous version, read straight from both compiled
 *          tables' JSON (no lookup maps are built), in two invocations: entities and prefixes,
 *          then exact calls
 *          (the raw file's SHA-256 is taken at check time, keeping parse within budget)
 *   apply  for each open, following, unfrozen contest: record the version, a changelog entry and
 *          a rescore request (feature 005 re-scores); then clear staging
 *
 * The organiser CLI runs the same functions back to back with no CPU limit (`runAllStages`).
 * A refused file never replaces the version in force (FR-003); the reason is recorded.
 */
import {
  compileCountryTable,
  diffCountryFiles,
  fetchCountryFile,
  mergeCompiledTables,
  mergeDiffs,
  MIN_ALIAS_RATIO,
  MIN_ENTITY_RATIO,
  parseCountryFile,
  splitCountryFile,
  type CompiledCountryTable,
  type CountryFileDiff,
} from '@sdarc/radio-kit/dxcc';
import { peekMarker, versionIdOf } from '@worked-all/refdata';
import type { RefStore, RefusalReason } from './d1-store.js';
import type { JobResult } from './jobs.js';

export const DEFAULT_COUNTRY_FILE_URL = 'https://www.country-files.com/cty/cty.dat';

interface CheckCursor {
  etag?: string | null;
  lastModified?: string | null;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function refuse(store: RefStore, now: number, reason: RefusalReason, seenMarker: string | null, detail: string) {
  return store.addRefusalStmt({ at: now, reason, seenMarker, detail });
}

const result = (outcome: string, counts: Record<string, number> = {}, cursor?: string | null): JobResult =>
  cursor === undefined ? { outcome, counts } : { outcome, counts, cursor };

/** Stage 1: conditional fetch and marker peek. Stages the raw text when the file is newer. */
export async function checkStage(input: {
  store: RefStore;
  now: number;
  fetch: typeof fetch;
  url?: string;
  cursor: string | null;
  sourceUrl?: string;
  text?: string;
}): Promise<JobResult> {
  const { store, now } = input;
  const url = input.url ?? DEFAULT_COUNTRY_FILE_URL;
  const prev = (input.cursor ? JSON.parse(input.cursor) : {}) as CheckCursor;

  let text: string;
  let next: CheckCursor = prev;
  if (input.text !== undefined) {
    text = input.text;
  } else {
    const f = await fetchCountryFile({
      fetch: input.fetch,
      url,
      ...(prev.etag ? { ifNoneMatch: prev.etag } : {}),
      ...(prev.lastModified ? { ifModifiedSince: prev.lastModified } : {}),
    });
    if (f.status === 'not-modified') return result('not-modified');
    if (f.status === 'rejected') {
      await store.batch([refuse(store, now, f.reason, null, f.detail)]);
      return result('refused');
    }
    text = f.text;
    next = { etag: f.etag, lastModified: f.lastModified };
  }
  const cursor = JSON.stringify(next);
  const marker = peekMarker(text);
  if (!marker) {
    await store.batch([refuse(store, now, 'parse-error', null, 'no version marker')]);
    return result('refused', {}, cursor);
  }
  let id: string;
  try {
    id = versionIdOf(marker);
  } catch {
    await store.batch([refuse(store, now, 'parse-error', marker, 'malformed version marker')]);
    return result('refused', {}, cursor);
  }
  const current = await store.latestVersion();
  // The file published is the version already in force: the usual answer when the server doesn't
  // honour If-None-Match. Up to date, not a failure (the season watch counts failures).
  if (current && id === current.id) return result('unchanged', {}, cursor);
  if (current && id < current.id) {
    await store.batch([refuse(store, now, 'not-newer', marker, `${id} is not newer than ${current.id}`)]);
    return result('refused', {}, cursor);
  }
  await store.batch([
    store.putStagingStmt({
      marker,
      sourceUrl: input.sourceUrl ?? url,
      retrievedAt: now,
      etag: next.etag ?? null,
      lastModified: next.lastModified ?? null,
      rawText: text,
      sha256: await sha256Hex(text),
      stage: 'fetched',
      versionId: null,
      cursor: null,
    }),
  ]);
  return result('staged', { bytes: text.length }, cursor);
}

/**
 * Stage 2: parse, sanity-check against the current version's stored counts, compile and store.
 * Three invocations to stay within budget (≈4 ms CPU each with the real file): the file is cut at
 * an entity boundary; the first half is parsed and compiled, then the second (each kept as JSON in
 * the staging cursor, one line each); then both are merged and the version stored. The merge gives
 * the same lookups as compiling the whole file (radio-kit split.test.ts).
 */
/** Separates the compiled halves in the staging cursor (JSON never contains a raw newline). */
const PART_SEP = '\n';

async function parseStage(store: RefStore, now: number): Promise<JobResult> {
  const s = (await store.getStaging())!;
  const fail = async (reason: RefusalReason, detail: string) => {
    await store.batch([refuse(store, now, reason, s.marker, detail), store.deleteStagingStmt()]);
    return result('refused');
  };
  const done = s.cursor === null ? 0 : s.cursor.split(PART_SEP).length;
  if (done < 2) {
    const half = splitCountryFile(s.rawText ?? '', 2)[done] ?? '';
    let json = '';
    if (half !== '') {
      try {
        json = JSON.stringify(compileCountryTable(parseCountryFile(half, { source: s.sourceUrl })));
      } catch (e) {
        return fail('parse-error', e instanceof Error ? e.message : 'unparsable');
      }
    }
    await store.batch([store.advanceStagingStmt('fetched', { cursor: done === 0 ? json : `${s.cursor}${PART_SEP}${json}` })]);
    return result('parsing', { part: done + 1 });
  }

  const compiled = mergeCompiledTables(
    s
      .cursor!.split(PART_SEP)
      .filter((p) => p !== '')
      .map((p) => JSON.parse(p) as CompiledCountryTable),
  );
  if (!compiled.version) return fail('parse-error', 'no version marker');
  const id = compiled.version.date;
  const entities = compiled.entities.length;
  const prefixes = Object.keys(compiled.prefixes).length;
  const current = await store.latestVersion();
  if (current && id <= current.id) return fail('not-newer', `${id} is not newer than ${current.id}`);
  if (current && entities < MIN_ENTITY_RATIO * current.entityCount)
    return fail('entity-count-collapsed', `${entities} entities < 95% of ${current.entityCount}`);
  if (current && prefixes < MIN_ALIAS_RATIO * current.prefixCount)
    return fail('prefix-count-collapsed', `${prefixes} prefixes < 90% of ${current.prefixCount}`);

  await store.batch([
    store.insertVersionStmt({
      id,
      marker: s.marker,
      sourceUrl: s.sourceUrl,
      retrievedAt: s.retrievedAt,
      sha256: s.sha256 ?? (await sha256Hex(s.rawText ?? '')),
      entityCount: entities,
      prefixCount: prefixes,
      exactCount: Object.keys(compiled.exact).length,
      compiledJson: JSON.stringify(compiled),
      summaryJson: null,
      previousId: current?.id ?? null,
    }),
    store.advanceStagingStmt('parsed', { versionId: id, dropRaw: true }),
  ]);
  return result('parsed', { entities, prefixes });
}

/**
 * Stage 3: the change summary against the previous version (FR-002), in two invocations to stay
 * within budget: entities and prefixes first (kept in the staging cursor), then exact calls.
 */
async function diffStage(store: RefStore): Promise<JobResult> {
  const s = (await store.getStaging())!;
  const v = (await store.getVersion(s.versionId!, { compiled: true }))!;
  const empty = { version: null, entities: [], aliases: new Map(), exactCalls: new Map() };
  const prev = v.previousId ? await store.getVersion(v.previousId, { compiled: true }) : null;
  const a = prev ? (JSON.parse(prev.compiledJson!) as CompiledCountryTable) : empty;
  const b = JSON.parse(v.compiledJson!) as CompiledCountryTable;
  if (s.cursor === null) {
    const part = diffCountryFiles(a, b, { sections: ['entities', 'prefixes'] });
    await store.batch([store.advanceStagingStmt('parsed', { cursor: JSON.stringify(part) })]);
    return result('diffing', { affectedPrefixes: part.affectedPrefixes.length });
  }
  const diff = mergeDiffs([JSON.parse(s.cursor) as CountryFileDiff, diffCountryFiles(a, b, { sections: ['exact'] })]);
  await store.batch([store.setSummaryStmt(v.id, JSON.stringify(diff), v.previousId), store.advanceStagingStmt('diffed')]);
  return result('diffed', { affectedPrefixes: diff.affectedPrefixes.length, affectedExact: diff.affectedExact.length });
}

const CONTINENT = { AF: 'Africa', AN: 'Antarctica', AS: 'Asia', EU: 'Europe', NA: 'North America', OC: 'Oceania', SA: 'South America' } as const;

/** A short public, en-GB description of an update (changelog text; no list contents). */
export function describeUpdate(id: string, from: string | null, d: CountryFileDiff): string {
  if (from === null) return `Country file ${id} is now in use.`;
  const parts: string[] = [];
  const ent = d.entitiesAdded.length + d.entitiesRemoved.length;
  if (ent) parts.push(`${ent} ${ent === 1 ? 'country' : 'countries'} added or removed`);
  const moves = d.continentMoves.slice(0, 3).map((m) => `${m.match} now ${m.toContinent ? CONTINENT[m.toContinent] : 'unknown'}`);
  if (d.continentMoves.length)
    parts.push(
      `${d.continentMoves.length} continent ${d.continentMoves.length === 1 ? 'change' : 'changes'} (${moves.join('; ')}${d.continentMoves.length > 3 ? '; …' : ''})`,
    );
  const calls = d.affectedPrefixes.length + d.affectedExact.length;
  if (calls) parts.push(`${calls} ${calls === 1 ? 'prefix or callsign' : 'prefixes or callsigns'} resolve differently`);
  return `Country file updated to ${id}${from ? ` (from ${from})` : ''}: ${parts.length ? parts.join(', ') : 'no change affecting countries or continents'}.`;
}

/** Stage 4: apply to every open, following, unfrozen contest (FR-004); pinned and frozen contests are untouched. */
async function applyStage(store: RefStore, now: number): Promise<JobResult> {
  const s = (await store.getStaging())!;
  const v = (await store.getVersion(s.versionId!))!;
  const diff = JSON.parse(v.summaryJson ?? 'null') as CountryFileDiff | null;
  const affects = !!diff && diff.affectedPrefixes.length + diff.affectedExact.length > 0;
  const writes: D1PreparedStatement[] = [];
  let contests = 0;
  let requests = 0;
  for (const c of await store.liveContests()) {
    if (c.countryPolicy !== 'follow') continue;
    const from = (await store.applied(c.contestId)).filter((a) => a.kind === 'country').at(-1)?.version ?? null;
    if (from === v.id) continue;
    contests++;
    writes.push(store.appliedStmt({ contestId: c.contestId, kind: 'country', name: 'country', version: v.id, appliedAt: now }));
    writes.push(
      store.changelogStmt({
        contestId: c.contestId,
        at: now,
        kind: 'country-file',
        text: diff ? describeUpdate(v.id, from, diff) : `Country file updated to ${v.id}.`,
        detail: {
          from,
          to: v.id,
          affectedPrefixes: diff?.affectedPrefixes.length ?? 0,
          affectedExact: diff?.affectedExact.length ?? 0,
          continentMoves: diff?.continentMoves.length ?? 0,
        },
      }),
    );
    if (affects && from !== null) {
      requests++;
      writes.push(
        store.rescoreStmt({
          contestId: c.contestId,
          kind: 'country',
          detail: { from, to: v.id, prefixes: diff!.affectedPrefixes, exact: diff!.affectedExact },
          createdAt: now,
        }),
      );
    }
  }
  writes.push(store.deleteStagingStmt());
  await store.batch(writes);
  return result('applied', { contests, rescoreRequests: requests });
}

/** Runs the next stage of a staged update (the scheduled `country-stage` job). */
export async function advanceStage(store: RefStore, now: number): Promise<JobResult> {
  const s = await store.getStaging();
  if (!s) return result('idle');
  switch (s.stage) {
    case 'fetched':
      return parseStage(store, now);
    case 'parsed':
      return diffStage(store);
    case 'diffed':
    case 'applied':
      return applyStage(store, now);
  }
}

/** The CLI path: check (or import a file), then every stage, without a CPU limit. */
export async function runAllStages(input: Parameters<typeof checkStage>[0]): Promise<JobResult[]> {
  const out = [await checkStage(input)];
  while (await input.store.getStaging()) out.push(await advanceStage(input.store, input.now));
  return out;
}
