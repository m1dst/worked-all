/**
 * 024 (research R4): the rules page a document would publish, and how an amendment changes it,
 * computed in the organiser's browser with the engine and the playground's reference data (no
 * Worker CPU). Display only: the server validates every document again before storing it.
 */
import { useEffect, useMemo, useState } from 'react';
import { loadCompiledTable } from '@sdarc/radio-kit/dxcc';
import type { DiffLine, ListSnapshot, RulesView } from '@worked-all/rules-engine';
import { rulesDiff } from '../playground/compare.js';
import { loadRefData, type SiteRefData } from '../playground/refdata.js';
import { rulesViewOf, type RefInput } from '../playground/score.js';

export interface Preview {
  ready: boolean;
  error: string | null;
  viewOf: (doc: unknown) => { view: RulesView | null; error: string | null };
  diffOf: (before: unknown, after: unknown) => DiffLine[] | null;
}

export function useRulesPreview(): Preview {
  const [ref, setRef] = useState<SiteRefData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    loadRefData().then(
      (r) => live && setRef(r),
      (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, []);
  const input = useMemo<RefInput | null>(() => {
    if (!ref?.countryTable) return null;
    // Lists the page can't read (the members list) stand in empty: the rules page names them, it doesn't list them.
    const lists: ListSnapshot[] = [...ref.lists, ...ref.unavailable.map((n) => ({ name: n, version: `${n}@none`, entries: [] }))];
    return { countryTable: loadCompiledTable(ref.countryTable), countryVersion: ref.countryVersion ?? 'none', lists };
  }, [ref]);
  return useMemo<Preview>(
    () => ({
      ready: !!input,
      error: error ?? (ref && !ref.countryTable ? 'No country file is imported yet, so the rules page can’t be previewed.' : null),
      viewOf: (doc) => {
        if (!input) return { view: null, error: null };
        try {
          return { view: rulesViewOf(doc, input), error: null };
        } catch (e) {
          return { view: null, error: e instanceof Error ? e.message : String(e) };
        }
      },
      diffOf: (before, after) => {
        if (!input) return null;
        try {
          return rulesDiff(rulesViewOf(before, input), rulesViewOf(after, input));
        } catch {
          return null;
        }
      },
    }),
    [input, error, ref],
  );
}
