/** Invited clubs (US3; FR-017): import a club's list, sync clubs that publish a sheet, report overlaps. */
import { RefdataError } from '@worked-all/refdata';
import type { RefStore } from './d1-store.js';
import type { JobResult } from './jobs.js';
import { normaliseGroup } from './lists.js';
import { syncFromText, syncFromUrl } from './sync-job.js';

/**
 * Replaces one club's entries from a list the club sent: plain text (one callsign per line) or a
 * CSV with a callsign column. Recorded as a sync run with source `import` and audited.
 */
export async function importList(
  store: RefStore,
  input: { list: string; group: string; text: string; column?: string; reason: string; author: string; now: number },
) {
  const group = normaliseGroup(input.group);
  if (!group) throw new RefdataError('REFDATA_INVALID', 'An import needs the club (group) it is for.');
  if (!input.reason.trim()) throw new RefdataError('REFDATA_INVALID', 'A reason is required.');
  const column = input.column ?? 'Callsign';
  const firstLine = input.text.split(/\r?\n/).find((l) => l.trim() !== '') ?? '';
  const isCsv = firstLine.includes(',') || firstLine.trim().toLowerCase() === column.toLowerCase();
  const text = isCsv ? input.text : `${column}\n${input.text}`;
  return syncFromText(
    store,
    { list: input.list, source: 'import', group },
    { text, column, now: input.now, actor: input.author, reason: input.reason.trim(), lineOffset: isCsv ? 0 : -1 },
  );
}

/** Callsigns currently on both `members` and `invited`, with their clubs (organiser view; US3 scenario 2). */
export async function listOverlap(store: RefStore): Promise<{ value: string; groups: string[] }[]> {
  const rows = await store.db
    .prepare(
      "SELECT i.value AS value, group_concat(DISTINCT i.grp) AS groups FROM list_periods i JOIN list_periods m ON m.value = i.value AND m.list = 'members' AND m.valid_to IS NULL WHERE i.list = 'invited' AND i.valid_to IS NULL GROUP BY i.value ORDER BY i.value",
    )
    .all<{ value: string; groups: string }>();
  return rows.results.map((r) => ({ value: r.value, groups: r.groups.split(',').sort() }));
}

/** Parses `INVITED_CSV_URLS` (`{ "<GROUP>": "<url>" }`), sorted by group. Invalid JSON means none. */
export function invitedSources(json: string | undefined): { group: string; url: string }[] {
  try {
    const m = JSON.parse(json ?? '{}') as Record<string, unknown>;
    return Object.entries(m)
      .filter((e): e is [string, string] => typeof e[1] === 'string')
      .map(([g, url]) => ({ group: normaliseGroup(g), url }))
      .sort((a, b) => (a.group < b.group ? -1 : 1));
  } catch {
    return [];
  }
}

/** The scheduled `invited-sync` job: one club per run, resuming with the cursor (FR-050). */
export async function invitedSyncJob(c: {
  store: RefStore;
  now: number;
  fetch: typeof fetch;
  cursor: string | null;
  env: { INVITED_CSV_URLS?: string; MEMBERS_CSV_COLUMN?: string };
}): Promise<JobResult> {
  const sources = invitedSources(c.env.INVITED_CSV_URLS);
  if (sources.length === 0) return { outcome: 'not-configured', counts: {}, cursor: null };
  const i = Math.min(Number(c.cursor ?? 0) || 0, sources.length - 1);
  const s = sources[i]!;
  const r = await syncFromUrl(
    c.store,
    { list: 'invited', source: `invited-csv:${s.group}`, group: s.group },
    { url: s.url, column: c.env.MEMBERS_CSV_COLUMN || 'Callsign', now: c.now, fetch: c.fetch },
  );
  const more = i + 1 < sources.length;
  return {
    outcome: r.outcome,
    counts: { run: r.runId, club: i + 1, clubs: sources.length },
    cursor: more ? String(i + 1) : null,
    ...(more ? { again: true } : {}),
  };
}
