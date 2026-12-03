/**
 * Where a playground draft can start (010 research R5; FR-001): the shipped presets (their titles
 * are bundled, their text loads on demand), a published contest's stored rules, a file, and the
 * presets' synthetic sample logs. Draft contests are never offered: the endpoint refuses them.
 */
import type { ListSnapshot } from '@worked-all/rules-engine';
import { api } from '../lib/site.js';
import type { PlaygroundLog } from './score.js';

/** The engine's document size limit (`LIMITS.bytes`, 002). */
export const MAX_DOCUMENT_BYTES = 256 * 1024;

const titles = import.meta.glob('../../../../contests/presets/*.json', { eager: true, import: 'title' }) as Record<string, string>;
const texts = import.meta.glob('../../../../contests/presets/*.json', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
const fixtureFiles = import.meta.glob(
  [
    '../../../../contests/presets/__fixtures__/*/log-*.adi',
    '../../../../contests/presets/__fixtures__/*/entrants.json',
    '../../../../contests/presets/__fixtures__/*/lists/*.json',
  ],
  {
    query: '?raw',
    import: 'default',
  },
) as Record<string, () => Promise<string>>;

const idOf = (path: string) => path.replace(/^.*\//, '').replace(/\.json$/, '');

export interface PresetInfo {
  id: string;
  title: string;
  year: number;
}

export function presets(): PresetInfo[] {
  return Object.entries(titles)
    .map(([path, title]) => ({ id: idOf(path), title, year: Number(/\d{4}/.exec(idOf(path))?.[0] ?? 0) }))
    .sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
}

export async function presetText(id: string): Promise<string> {
  const load = Object.entries(texts).find(([p]) => idOf(p) === id)?.[1];
  if (!load) throw new Error(`No preset "${id}".`);
  return load();
}

export interface Samples {
  logs: PlaygroundLog[];
  /** The fixture's synthetic lists, so its sample entrants are eligible. */
  lists: ListSnapshot[];
}

export async function sampleLogs(presetId: string): Promise<Samples> {
  const dir = `../../../../contests/presets/__fixtures__/${presetId}/`;
  const entrantsLoad = fixtureFiles[`${dir}entrants.json`];
  if (!entrantsLoad) return { logs: [], lists: [] };
  const entrants = JSON.parse(await entrantsLoad()) as { callsign: string; group?: string; declarations?: Record<string, string> }[];
  const logs: PlaygroundLog[] = [];
  for (const e of entrants) {
    const load = fixtureFiles[`${dir}log-${e.callsign}.adi`];
    if (!load) continue;
    logs.push({
      id: `sample-${e.callsign}`,
      name: `Sample: ${e.callsign}`,
      callsign: e.callsign,
      adif: await load(),
      aliases: [],
      group: e.group ?? null,
      declarations: e.declarations ?? {},
    });
  }
  const lists = await Promise.all(
    Object.entries(fixtureFiles)
      .filter(([p]) => p.startsWith(`${dir}lists/`))
      .map(async ([, load]) => JSON.parse(await load()) as ListSnapshot),
  );
  return { logs, lists };
}

export interface ContestDocument {
  id: string;
  title: string;
  status: string;
  rules: unknown;
}

export function contestDocument(id: string): Promise<ContestDocument> {
  return api.get<ContestDocument>(`/contests/${encodeURIComponent(id)}/document`);
}

export async function readDocumentFile(file: File): Promise<string> {
  if (file.size > MAX_DOCUMENT_BYTES) throw new Error(`${file.name} is larger than 256 KB, the most a rules document can be.`);
  return file.text();
}
