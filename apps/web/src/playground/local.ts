/**
 * The local playground's drafts folder (010 US5; contracts/http.md): only `npm run playground`
 * answers these routes, and only from this computer. Drafts are written under
 * `data/private/contests/` (git-ignored), never into a committed folder.
 */
import { api } from '../lib/site.js';

export interface LocalDraft {
  name: string;
  title?: string;
  modifiedAt: string;
}

export const DRAFT_NAME = /^[a-z0-9-]{1,64}\.json$/;

export async function localDrafts(): Promise<LocalDraft[]> {
  return (await api.get<{ drafts: LocalDraft[] }>('/playground/drafts')).drafts;
}

export async function readLocalDraft(name: string): Promise<string> {
  const r = await fetch(`/api/v1/playground/drafts/${encodeURIComponent(name)}`);
  if (!r.ok) throw new Error(`Couldn’t read ${name} (${r.status}).`);
  return r.text();
}

export async function saveLocalDraft(name: string, text: string): Promise<void> {
  if (!DRAFT_NAME.test(name)) throw new Error('Use a file name of lower-case letters, digits and hyphens, ending .json (for example wae-2028.json).');
  const r = await fetch(`/api/v1/playground/drafts/${encodeURIComponent(name)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    body: text,
  });
  if (!r.ok) throw new Error(`Couldn’t save ${name}: ${(await r.text()).slice(0, 200)}`);
}
