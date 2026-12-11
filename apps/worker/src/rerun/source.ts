/**
 * 025 (data-model.md, "The import source"): a re-run's source folder, read as text by the
 * organiser's command: `entrants.json` and one or more `log-<CALL>[-<n>].adi` per entrant. Pure, no
 * file system: the command reads the files and passes their text. Records are parsed exactly as the
 * upload page parses them (apps/web/src/upload/preview.ts), so the server's checks see the same
 * input an upload would send.
 */
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import type { QsoInput } from '@sdarc/radio-kit/ham';

export type RerunCode =
  | 'NOT_FOUND'
  | 'RESULTS_FINAL'
  | 'CONTEST_NOT_CLOSED'
  | 'NOT_ELIGIBLE'
  | 'UNMATCHED_FILES'
  | 'OWN_ENTRY'
  | 'ACCOUNT_DELETED'
  | 'OTHER_CONTESTS'
  | 'ALIAS_UNAVAILABLE'
  | 'SOURCE_INVALID';

export class RerunError extends Error {
  constructor(
    readonly code: RerunCode,
    message: string,
  ) {
    super(message);
    this.name = 'RerunError';
  }
}

export interface SourceEntrant {
  callsign: string;
  group?: string;
  declarations?: Record<string, string>;
  /** Other callsigns the entrant logged under, made approved aliases by the import. */
  aliases?: string[];
  /** Every record of the entrant's logs, in file then record order. */
  records: QsoInput[];
  /** The entrant's log file names, sorted. */
  logs: string[];
}

export interface Source {
  /** Sorted by callsign. */
  entrants: SourceEntrant[];
  /** File name → SHA-256 (hex) of its text, for the audit record. */
  files: Record<string, string>;
  unmatched: { logs: string[]; entrants: string[] };
}

const LOG_NAME = /^log-([A-Za-z0-9]+?)(?:-(\d+))?\.adi$/;
const CALLSIGN = /^[A-Z0-9/]{3,20}$/;

async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function entrantsOf(text: string): Omit<SourceEntrant, 'records' | 'logs'>[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new RerunError('SOURCE_INVALID', 'entrants.json is not valid JSON.');
  }
  if (!Array.isArray(raw)) throw new RerunError('SOURCE_INVALID', 'entrants.json must be a list of { "callsign", "group"?, "declarations"?, "aliases"? }.');
  const seen = new Set<string>();
  return raw.map((e, i) => {
    const where = `entrants.json entry ${i + 1}`;
    if (!isRecord(e) || typeof e.callsign !== 'string') throw new RerunError('SOURCE_INVALID', `${where} has no callsign.`);
    const callsign = e.callsign.trim().toUpperCase();
    if (!CALLSIGN.test(callsign)) throw new RerunError('SOURCE_INVALID', `${where}: "${e.callsign}" is not a callsign.`);
    if (seen.has(callsign)) throw new RerunError('SOURCE_INVALID', `${callsign} is in entrants.json twice.`);
    seen.add(callsign);
    if (e.aliases !== undefined && (!Array.isArray(e.aliases) || e.aliases.some((a) => typeof a !== 'string')))
      throw new RerunError('SOURCE_INVALID', `${where}: aliases must be a list of callsigns.`);
    const aliases = ((e.aliases as string[] | undefined) ?? []).map((a) => a.trim().toUpperCase());
    for (const a of aliases) {
      if (!CALLSIGN.test(a)) throw new RerunError('SOURCE_INVALID', `${where}: alias "${a}" is not a callsign.`);
      if (seen.has(a)) throw new RerunError('SOURCE_INVALID', `${a} is in entrants.json twice.`);
      seen.add(a);
    }
    if (e.group !== undefined && typeof e.group !== 'string') throw new RerunError('SOURCE_INVALID', `${where}: the group must be text.`);
    if (e.declarations !== undefined && (!isRecord(e.declarations) || Object.values(e.declarations).some((v) => typeof v !== 'string')))
      throw new RerunError('SOURCE_INVALID', `${where}: declarations must map each choice to text.`);
    return {
      callsign,
      ...(typeof e.group === 'string' && e.group.trim() ? { group: e.group.trim().toUpperCase() } : {}),
      ...(e.declarations ? { declarations: e.declarations as Record<string, string> } : {}),
      ...(aliases.length ? { aliases } : {}),
    };
  });
}

export async function readSource(input: { entrants: string; logs: Record<string, string> }): Promise<Source> {
  const listed = entrantsOf(input.entrants);
  const files: Record<string, string> = { 'entrants.json': await sha256(input.entrants) };
  const byCall = new Map(listed.map((e) => [e.callsign, { ...e, records: [] as QsoInput[], logs: [] as string[] }]));
  // A log named for an alias (log-<ALIAS>.adi) belongs to the entrant holding it.
  const byName = new Map(byCall);
  for (const e of byCall.values()) for (const a of e.aliases ?? []) byName.set(a, e);
  const unmatchedLogs: string[] = [];
  for (const name of Object.keys(input.logs).sort()) {
    const text = input.logs[name]!;
    files[name] = await sha256(text);
    const m = LOG_NAME.exec(name);
    const e = m ? byName.get(m[1]!.toUpperCase()) : undefined;
    if (!e) {
      unmatchedLogs.push(name);
      continue;
    }
    e.logs.push(name);
    for (const r of parseAdif(text).records) e.records.push(recordToQsoInput(r, { extended: true }));
  }
  const entrants = [...byCall.values()].sort((a, b) => (a.callsign < b.callsign ? -1 : 1));
  return {
    entrants,
    files,
    unmatched: { logs: unmatchedLogs, entrants: entrants.filter((e) => !e.logs.length).map((e) => e.callsign) },
  };
}
