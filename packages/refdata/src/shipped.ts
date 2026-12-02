/**
 * Lists shipped with the software (`contests/lists/*.json`, contracts/shipped-lists.md; FR-020–
 * FR-023). They are files, bundled into the Worker and the CLI: no database rows. Each file keeps
 * its earlier versions in `history` (newest last), so a contest recorded with `<name>@<v>` keeps
 * getting version v after the list changes.
 */
import type { ListSnapshot } from '@worked-all/rules-engine';
import parishes2023 from '../../../contests/lists/parishes-2023.json';
import ukCounties2015 from '../../../contests/lists/uk-counties-2015.json';
import ukEiSquares from '../../../contests/lists/uk-ei-squares.json';
import ukPostcodeAreas from '../../../contests/lists/uk-postcode-areas.json';
import { RefdataError } from './errors.js';
import type { ShippedEntry, ShippedList } from './types.js';

export const SHIPPED_LISTS: Readonly<Record<string, ShippedList>> = Object.freeze(
  Object.fromEntries([parishes2023, ukCounties2015, ukEiSquares, ukPostcodeAreas].map((l) => [l.name, l as unknown as ShippedList])),
);

const key = (e: ShippedEntry) => e.value;

/** The entries of `list` at `version` (current by default), undoing later history records. */
export function shippedEntries(list: ShippedList, version = list.version): ShippedEntry[] {
  if (!Number.isInteger(version) || version < 1 || version > list.version)
    throw new RefdataError('REFDATA_VERSION_MISSING', `List "${list.name}" has no version ${version}.`);
  let entries = list.entries;
  for (const rec of [...list.history].sort((a, b) => b.version - a.version)) {
    if (rec.version < version) break;
    const added = new Set(rec.added.map(key));
    entries = [...entries.filter((e) => !added.has(e.value)), ...rec.removed];
  }
  return [...entries].sort((a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
}

/** The engine's snapshot of a shipped list (version string `<name>@<version>`). */
export function shippedSnapshot(name: string, version?: number): ListSnapshot {
  const list = SHIPPED_LISTS[name];
  if (!list) throw new RefdataError('REFDATA_LIST_NOT_FOUND', `No shipped list "${name}".`);
  const v = version ?? list.version;
  return { name, version: `${name}@${v}`, entries: shippedEntries(list, v).map((e) => (e.group ? { value: e.value, group: e.group } : { value: e.value })) };
}

/** True when `version` (e.g. `uk-counties-2015@1`) names a shipped list version this build holds. */
export function hasShippedVersion(version: string): boolean {
  const at = version.lastIndexOf('@');
  const list = SHIPPED_LISTS[version.slice(0, at)];
  const v = Number(version.slice(at + 1));
  return !!list && Number.isInteger(v) && v >= 1 && v <= list.version;
}

async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** SHA-256 of a version's sorted values joined by newlines (as recorded in `history`). */
export const valuesHash = (entries: readonly ShippedEntry[]) => sha256Hex(entries.map(key).sort().join('\n'));

export interface ListIssue {
  path: string;
  message: string;
}

/** Validates a shipped list file (the schema's rules plus uniqueness, file name and history checks). */
export async function validateShippedList(doc: unknown, fileName?: string): Promise<ListIssue[]> {
  const issues: ListIssue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });
  const d = doc as Partial<ShippedList> | null;
  if (!d || typeof d !== 'object') return [{ path: '', message: 'not an object' }];
  if (d.schema !== 'worked-all/list@1') add('/schema', 'must be "worked-all/list@1"');
  if (typeof d.name !== 'string' || !/^[a-z0-9-]{1,40}$/.test(d.name)) add('/name', 'must be 1–40 lower-case letters, digits or hyphens');
  else if (fileName !== undefined && fileName.replace(/^.*[\\/]/, '') !== `${d.name}.json`) add('/name', `must match the file name (${d.name}.json)`);
  if (!Number.isInteger(d.version) || (d.version ?? 0) < 1) add('/version', 'must be a positive integer');
  for (const f of ['title', 'source', 'licence'] as const) if (typeof d[f] !== 'string' || !d[f]) add(`/${f}`, 'is required');
  if (typeof d.sourceUrl !== 'string' || !/^https?:\/\//.test(d.sourceUrl)) add('/sourceUrl', 'must be an http(s) URL');
  if (typeof d.retrieved !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.retrieved)) add('/retrieved', 'must be a YYYY-MM-DD date');
  if (!Array.isArray(d.entries) || d.entries.length === 0) add('/entries', 'must be a non-empty array');
  const seen = new Set<string>();
  (d.entries ?? []).forEach((e, i) => {
    if (typeof e?.value !== 'string' || e.value === '') return add(`/entries/${i}/value`, 'is required');
    if (e.value !== e.value.trim().toUpperCase()) add(`/entries/${i}/value`, `"${e.value}" must be upper case and trimmed`);
    if (seen.has(e.value)) add(`/entries/${i}/value`, `"${e.value}" appears twice`);
    seen.add(e.value);
    if (typeof e.label !== 'string' || e.label === '') add(`/entries/${i}/label`, 'is required');
    if (e.group !== undefined && !/^[A-Z0-9 -]{1,30}$/.test(e.group)) add(`/entries/${i}/group`, 'must be 1–30 upper-case letters, digits, spaces or hyphens');
  });
  if (!Array.isArray(d.history)) add('/history', 'must be an array (empty for a first version)');
  else if (issues.length === 0) {
    const versions = d.history.map((h) => h.version);
    const want = Array.from({ length: d.version! - 1 }, (_, i) => i + 1);
    if (JSON.stringify(versions) !== JSON.stringify(want)) add('/history', `must hold versions ${want.join(', ') || '(none)'} in order`);
    else {
      for (const [i, h] of d.history.entries()) {
        const rebuilt = shippedEntries(d as ShippedList, h.version);
        if ((await valuesHash(rebuilt)) !== h.sha256)
          add(`/history/${i}/sha256`, `version ${h.version} rebuilt from the entries and later records doesn't match its recorded hash (a record was edited?)`);
      }
    }
  }
  return issues;
}
