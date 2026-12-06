/**
 * The rules playground (010; contracts/ui.md): design a rules document, see its rules page, score
 * logs against it and compare it with another version, entirely in this browser. Nothing here
 * changes the site or sends a log anywhere (FR-017, FR-018); registering and publishing stay the
 * organiser's commands (008). Loaded as its own chunk (FR-021).
 */
import { loadCompiledTable, type CountryTable } from '@sdarc/radio-kit/dxcc';
import { Link } from '@sdarc/radio-kit/web';
import type { DiffLine, Explanation, ListSnapshot, RulesView as EngineRulesView } from '@worked-all/rules-engine';
import { listsUsed } from '@worked-all/refdata';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RulesView, type RulesViewData } from '../public/rules-view.js';
import { compare, rulesDiff, type Comparison } from '../playground/compare.js';
import { CompareView } from '../playground/CompareView.js';
import { checkDraft, downloadFile, statusOf } from '../playground/draft.js';
import { CodeEditor, type CodeEditorHandle } from '../editor/CodeEditor.js';
import { Issues, locateIssues, problemsOf } from '../playground/Issues.js';
import { DRAFT_NAME, localDrafts, readLocalDraft, saveLocalDraft, type LocalDraft } from '../playground/local.js';
import { callsignProblem, logRow, Logs, TypedMembers, type LogRow } from '../playground/Logs.js';
import { loadRefData, typedList, type SiteRefData } from '../playground/refdata.js';
import { Results } from '../playground/Results.js';
import { SecretsPanel, useSecrets } from '../playground/SecretsPanel.js';
import { runExplain, runPlayground, type PlaygroundRun, type WorkerInput } from '../playground/run.js';
import { rulesViewOf, type PlaygroundResult } from '../playground/score.js';
import { openShareLink, shareFragment, ShareTooLong } from '../playground/share.js';
import { contestDocument, presets, presetText, readDocumentFile, sampleLogs } from '../playground/sources.js';
import { discardDraft, loadDraft, saveDraft, storageAvailable, type DraftSource } from '../playground/storage.js';

const SEASON_LOGS = 50;
const SEASON_CONTACTS = 100_000;

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function sourceText(s: DraftSource): string {
  switch (s.kind) {
    case 'preset':
      return `the preset ${s.name ?? s.id}`;
    case 'contest':
      return `the contest ${s.name ?? s.id}`;
    case 'file':
      return `the file ${s.name}`;
    case 'link':
      return 'a shared link';
    case 'local':
      return `${s.name} on this computer`;
    default:
      return 'a blank document';
  }
}

export default function Playground() {
  const [text, setText] = useState('');
  const [loaded, setLoaded] = useState('');
  const [source, setSource] = useState<DraftSource>({ kind: 'blank' });
  const [message, setMessage] = useState<string | null>(null);
  const [ref, setRef] = useState<SiteRefData | null>(null);
  const [refError, setRefError] = useState<string | null>(null);
  const [rows, setRows] = useState<LogRow[]>([]);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [custom, setCustom] = useState<Record<string, Record<string, string>>>({});
  const [fitDates, setFitDates] = useState(false);
  const [secretsText, setSecretsText] = useState('');
  const [result, setResult] = useState<PlaygroundResult | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [baselineKey, setBaselineKey] = useState('');
  const [comparison, setComparison] = useState<{ c: Comparison; diff: DiffLine[]; name: string } | null>(null);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<LocalDraft[] | null>(null);
  const editor = useRef<CodeEditorHandle>(null);
  const runRef = useRef<PlaygroundRun | null>(null);
  const lastValidView = useRef<{ view: EngineRulesView; hash: string } | null>(null);
  const stored = useRef(storageAvailable());

  // The site's reference data, once (a newer country file is used after a reload).
  useEffect(() => {
    loadRefData().then(setRef, (e: unknown) => setRefError(e instanceof Error ? e.message : 'The reference data couldn’t be loaded.'));
  }, []);
  useEffect(() => {
    if (ref?.local) localDrafts().then(setDrafts, () => setDrafts([]));
  }, [ref?.local]);

  // A shared link wins over the kept draft.
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith('#d=')) {
      void openShareLink(hash).then((o) => {
        if (o.ok) start(o.text, { kind: 'link' });
        else {
          start('', { kind: 'link' });
          setMessage(o.reason);
        }
      });
      return;
    }
    const d = loadDraft();
    if (d) {
      setText(d.text);
      setLoaded(d.text);
      setSource(d.source);
    }
  }, []);

  const debouncedText = useDebounced(text, 250);
  useEffect(() => {
    if (debouncedText) saveDraft({ text: debouncedText, source });
  }, [debouncedText, source]);

  const checked = useMemo(() => checkDraft(debouncedText), [debouncedText]);
  // 023: a pasted secrets file, checked against the document; used for scoring only when it matches.
  const secrets = useSecrets(secretsText, checked.kind === 'valid' ? checked.contest : null);
  const status = statusOf(checked);
  const issues = useMemo(
    () =>
      checked.kind === 'invalid'
        ? locateIssues(debouncedText, [...checked.errors, ...checked.warnings])
        : checked.kind === 'valid'
          ? locateIssues(debouncedText, checked.warnings)
          : [],
    [checked, debouncedText],
  );
  const problems = useMemo(() => problemsOf(issues), [issues]);
  const contest = checked.kind === 'valid' ? checked.contest : null;

  const countryTable = useMemo<CountryTable | null>(() => (ref?.countryTable ? loadCompiledTable(ref.countryTable) : null), [ref]);

  /** Every list the draft uses that the page can't read, and typed members for each. */
  const used = useMemo(() => (contest ? listsUsed(contest) : []), [contest]);
  const needTyping = (ref?.unavailable ?? []).filter((n) => used.includes(n));
  const typedLists = useMemo(() => {
    const out: Record<string, ReturnType<typeof typedList>> = {};
    for (const [n, t] of Object.entries(typed)) out[n] = typedList(n, t);
    return out;
  }, [typed]);
  const lists = useMemo<ListSnapshot[]>(() => {
    if (!ref) return [];
    const byName = new Map(ref.lists.map((l) => [l.name, l]));
    for (const n of ref.unavailable) byName.set(n, { name: n, version: `${n}@none`, entries: [] });
    for (const [n, t] of Object.entries(typedLists)) {
      const base = byName.get(n) ?? { name: n, version: `${n}@none`, entries: [] };
      if (t.list.entries.length) byName.set(n, { name: n, version: `${base.version}+typed`, entries: [...base.entries, ...t.list.entries] });
    }
    return [...byName.values()];
  }, [ref, typedLists]);

  // The rules page: the draft's, or the last valid one marked out of date.
  const rules = useMemo(() => {
    if (!countryTable || !ref) return null;
    if (checked.kind === 'valid') {
      try {
        const view = rulesViewOf(checked.doc, { countryTable, countryVersion: ref.countryVersion ?? 'none', lists });
        lastValidView.current = { view, hash: debouncedText };
        return { view, stale: false, error: null };
      } catch (e) {
        return { view: lastValidView.current?.view ?? null, stale: true, error: e instanceof Error ? e.message : String(e) };
      }
    }
    return { view: lastValidView.current?.view ?? null, stale: Boolean(lastValidView.current), error: null };
  }, [checked, countryTable, ref, lists, debouncedText]);

  const workerInput = useCallback(
    (document: unknown): WorkerInput | null =>
      ref?.countryTable
        ? {
            document,
            countryTable: ref.countryTable,
            countryVersion: ref.countryVersion ?? 'none',
            lists,
            logs: rows.map((r) => ({
              id: r.id,
              name: r.name,
              callsign: r.callsign,
              adif: r.adif,
              aliases: r.aliases,
              group: r.group,
              declarations: r.declarations,
            })),
            custom,
            fitDates,
            ...(secrets.kind === 'ok' ? { secrets: secrets.scopes } : {}),
            now: Math.floor(Date.now() / 1000),
          }
        : null,
    [ref, lists, rows, custom, fitDates, secrets],
  );

  const callsignsOk = rows.every((r) => !callsignProblem(r.callsign));
  const scoreKey = useDebounced(
    JSON.stringify([
      checked.kind === 'valid' ? debouncedText : null,
      rows.map((r) => [r.id, r.callsign, r.aliases, r.group, r.declarations]),
      typed,
      custom,
      fitDates,
      secrets.kind === 'ok' ? secretsText : null,
      Boolean(ref),
    ]),
    500,
  );

  // Score after a valid change; a new run cancels the one in progress.
  useEffect(() => {
    runRef.current?.cancel();
    setComparison(null);
    if (checked.kind !== 'valid' || rows.length === 0 || !callsignsOk) {
      setProgress(null);
      if (rows.length === 0) setResult(null);
      return;
    }
    const input = workerInput(checked.doc);
    if (!input) return;
    setRunError(null);
    setProgress({ done: 0, total: rows.reduce((n, r) => n + r.contacts, 0) });
    const run = runPlayground(input, (done, total) => setProgress({ done, total }));
    runRef.current = run;
    run.promise.then(
      (r) => {
        if (runRef.current !== run) return;
        setResult(r);
        setProgress(null);
      },
      (e: unknown) => {
        if (runRef.current !== run) return;
        setProgress(null);
        if (e instanceof Error && /cancelled/i.test(e.message)) return;
        setRunError(e instanceof Error ? e.message : 'Scoring failed.');
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoreKey]);

  function start(newText: string, src: DraftSource) {
    setText(newText);
    setLoaded(newText);
    setSource(src);
    setMessage(null);
    setShareLink(null);
    lastValidView.current = null;
  }

  function confirmReplace(): boolean {
    return text === loaded || !text.trim() || window.confirm('Replace the draft you have changed?');
  }

  async function startFrom(value: string) {
    if (!value || !confirmReplace()) return;
    try {
      if (value === 'blank') start('', { kind: 'blank' });
      else if (value.startsWith('preset:')) {
        const id = value.slice(7);
        start(await presetText(id), { kind: 'preset', id, name: presets().find((p) => p.id === id)?.title ?? id });
      } else if (value.startsWith('contest:')) {
        const d = await contestDocument(value.slice(8));
        start(JSON.stringify(d.rules, null, 2), { kind: 'contest', id: d.id, name: d.title });
      } else if (value.startsWith('local:')) {
        const name = value.slice(6);
        start(await readLocalDraft(name), { kind: 'local', name });
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'That couldn’t be loaded.');
    }
  }

  async function openFile(file: File | undefined) {
    if (!file || !confirmReplace()) return;
    try {
      start(await readDocumentFile(file), { kind: 'file', name: file.name });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'That file couldn’t be read.');
    }
  }

  function jump(startAt: number, end: number) {
    editor.current?.select(startAt, end);
  }

  async function addFiles(files: FileList | null) {
    if (!files) return;
    const added: LogRow[] = [];
    for (const f of Array.from(files)) added.push(logRow(`${Date.now()}-${added.length}-${f.name}`, f.name, await f.text()));
    setRows((r) => [...r, ...added]);
  }

  async function addSamples() {
    const id = source.kind === 'preset' ? source.id : contest?.id;
    const s = id ? await sampleLogs(id) : { logs: [], lists: [] };
    const fallback = s.logs.length ? s : await sampleLogs('wae-2027');
    setRows((r) => [...r.filter((x) => !x.id.startsWith('sample-')), ...fallback.logs.map((l) => logRow(l.id, l.name, String(l.adif), l))]);
    // The samples' own members, so their entrants are eligible here.
    setTyped((t) => {
      const next = { ...t };
      for (const l of fallback.lists) {
        const lines = l.entries.map((e) => (e.group ? `${e.value} ${e.group}` : e.value));
        const have = new Set((next[l.name] ?? '').split(/\r?\n/).map((x) => x.trim()));
        next[l.name] = [...(next[l.name] ? [next[l.name]!] : []), ...lines.filter((x) => !have.has(x))].join('\n');
      }
      return next;
    });
  }

  async function runCompare(key: string) {
    setBaselineKey(key);
    setComparison(null);
    if (!key || !result || !countryTable || !ref) return;
    try {
      let doc: unknown;
      let name: string;
      if (key === 'loaded') {
        doc = JSON.parse(loaded);
        name = 'the version first loaded';
      } else if (key.startsWith('preset:')) {
        doc = JSON.parse(await presetText(key.slice(7)));
        name = `the preset ${presets().find((p) => p.id === key.slice(7))?.title ?? key.slice(7)}`;
      } else {
        const d = await contestDocument(key.slice(8));
        doc = d.rules;
        name = `the contest ${d.title}`;
      }
      const input = workerInput(doc);
      if (!input || checked.kind !== 'valid') return;
      const base = await runPlayground(input, () => undefined).promise;
      const refIn = { countryTable, countryVersion: ref.countryVersion ?? 'none', lists };
      setComparison({ c: compare(result, base), diff: rulesDiff(rulesViewOf(doc, refIn), rulesViewOf(checked.doc, refIn)), name });
    } catch (e) {
      setRunError(e instanceof Error ? `The baseline couldn’t be scored: ${e.message}` : 'The baseline couldn’t be scored.');
    }
  }

  function download() {
    if (checked.kind !== 'valid' && !window.confirm('This draft isn’t valid yet. Download it anyway?')) return;
    const file = downloadFile(text);
    const url = URL.createObjectURL(new Blob([file.text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function share() {
    try {
      const base = `${window.location.origin}${window.location.pathname}`;
      const link = `${base}${await shareFragment(text, base)}`;
      setShareLink(link);
      try {
        await navigator.clipboard?.writeText(link);
      } catch {
        /* shown below to copy by hand */
      }
    } catch (e) {
      setShareLink(null);
      setMessage(e instanceof ShareTooLong ? e.message : 'The link couldn’t be made.');
    }
  }

  async function saveHere() {
    const name = window.prompt('Save as (in data/private/contests/):', source.kind === 'local' && source.name ? source.name : `${contest?.id ?? 'draft'}.json`);
    if (!name) return;
    try {
      if (!DRAFT_NAME.test(name)) throw new Error('Use a file name of lower-case letters, digits and hyphens, ending .json.');
      await saveLocalDraft(name, text);
      setMessage(`Saved data/private/contests/${name}.`);
      setDrafts(await localDrafts());
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'It couldn’t be saved.');
    }
  }

  const totalContacts = rows.reduce((n, r) => n + r.contacts, 0);
  const anyInPeriod = result ? result.entrants.some((e) => e.inPeriod > 0) : true;
  const explainFn = useCallback(
    (callsign: string, fingerprint: string): Promise<Explanation[]> => {
      const input = checked.kind === 'valid' ? workerInput(checked.doc) : null;
      return input ? runExplain(input, callsign, fingerprint) : Promise.resolve([]);
    },
    [checked, workerInput],
  );

  return (
    <>
      <h1 tabIndex={-1}>Rules playground</h1>
      <p className="lead">
        Try a rules document against logs before it’s published. Everything happens in this browser: logs are never uploaded, and nothing on the site changes.
        {ref?.local ? ' On this computer: drafts are saved under data/private/contests/.' : ''}
      </p>
      <p>
        Every setting is explained in the <Link to="/rules-reference">rules reference</Link>; editors and AI assistants can use the{' '}
        <a href="/schema/contest@1.schema.json">contest schema (JSON)</a>.
      </p>
      {ref?.synthetic && <p className="notice notice--warn">Synthetic country data: results are not real. Put the real cty.dat in .cache/ for real scoring.</p>}
      {refError && <p className="notice notice--warn">{refError}</p>}
      {!stored.current && <p className="notice notice--info">This browser isn’t keeping drafts between visits (storage is blocked); everything else works.</p>}
      {message && (
        <p className="notice notice--info" role="status">
          {message}
        </p>
      )}

      <div className="playground">
        <section aria-labelledby="playground-draft" className="playground__draft">
          <h2 id="playground-draft">Draft</h2>
          <div className="playground-source">
            <div className="field">
              <label htmlFor="playground-start">Start from</label>
              <select
                id="playground-start"
                value=""
                onChange={(e) => {
                  void startFrom(e.target.value);
                }}
              >
                <option value="">Choose…</option>
                <optgroup label="Presets">
                  {presets().map((p) => (
                    <option key={p.id} value={`preset:${p.id}`}>
                      {p.title}
                    </option>
                  ))}
                </optgroup>
                {ref && ref.contests.length > 0 && (
                  <optgroup label="This site’s contests">
                    {ref.contests.map((c) => (
                      <option key={c.id} value={`contest:${c.id}`}>
                        {c.title}
                      </option>
                    ))}
                  </optgroup>
                )}
                {drafts && drafts.length > 0 && (
                  <optgroup label="Drafts on this computer">
                    {drafts.map((d) => (
                      <option key={d.name} value={`local:${d.name}`}>
                        {d.title ? `${d.title} (${d.name})` : d.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                <option value="blank">Blank</option>
              </select>
            </div>
            <div className="upload-row">
              <label htmlFor="playground-open">Or open a file</label>
              <input id="playground-open" type="file" accept=".json,application/json" onChange={(e) => void openFile(e.target.files?.[0])} />
            </div>
            <p className="muted">Started from {sourceText(source)}.</p>
          </div>
          <p id="playground-document-label" className="editor-label">
            Rules document (JSON)
          </p>
          <p className="field__hint" id="playground-document-hint">
            Tab inserts two spaces; press Escape, then Tab, to move on.
          </p>
          <CodeEditor
            ref={editor}
            value={text}
            onChange={setText}
            labelledBy="playground-document-label"
            describedBy="playground-document-hint playground-status"
            problems={problems}
          />
          <p
            id="playground-status"
            className={`playground-status playground-status--${status.symbol === '✓' ? 'ok' : status.symbol === '!' ? 'warn' : 'error'}`}
            aria-live="polite"
          >
            <span aria-hidden="true">{status.symbol}</span> {status.text}
          </p>
          <Issues issues={issues} onJump={jump} />
          <SecretsPanel text={secretsText} onChange={setSecretsText} state={secrets} />
          <div className="row">
            <button type="button" className="btn" onClick={download} disabled={!text.trim()}>
              Download
            </button>
            <button type="button" className="btn" onClick={() => void share()} disabled={!text.trim()}>
              Copy share link
            </button>
            {ref?.local && (
              <button type="button" className="btn" onClick={() => void saveHere()} disabled={!text.trim()}>
                Save to this computer
              </button>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => {
                if (!window.confirm('Discard this draft?')) return;
                discardDraft();
                start('', { kind: 'blank' });
              }}
            >
              Discard draft
            </button>
          </div>
          {shareLink && (
            <div className="field">
              <label htmlFor="playground-link">Share link (it holds the whole document; no server keeps it)</label>
              <input id="playground-link" readOnly value={shareLink} onFocus={(e) => e.target.select()} />
            </div>
          )}
        </section>

        <section aria-labelledby="playground-rules" className="playground__rules">
          <h2 id="playground-rules">Rules page</h2>
          {rules?.stale && <p className="notice notice--warn">This is the last valid version; the document now has errors.</p>}
          {rules?.error && <p className="notice notice--warn">The rules page couldn’t be made: {rules.error}</p>}
          {!ref && !refError && <p>Loading the reference data…</p>}
          {rules?.view ? <RulesView view={rules.view as unknown as RulesViewData} /> : ref && <p>A valid document’s rules page appears here.</p>}
        </section>

        <section aria-labelledby="playground-logs" className="playground__logs">
          <h2 id="playground-logs">Logs and results</h2>
          <div className="field">
            <label htmlFor="playground-add">Add ADIF logs</label>
            <div className="row row--stretch">
              <input id="playground-add" type="file" multiple accept=".adi,.adif,.txt" onChange={(e) => void addFiles(e.target.files)} />
              <button type="button" className="btn" onClick={() => void addSamples()}>
                Add sample logs
              </button>
            </div>
          </div>
          {(rows.length > SEASON_LOGS || totalContacts > SEASON_CONTACTS) && (
            <p className="notice notice--warn">
              For a whole season, use <code>npm run admin -- contest preview --stored</code>.
            </p>
          )}
          <Logs
            rows={rows}
            contest={contest}
            onChange={(id, patch) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)))}
            onRemove={(id) => setRows((r) => r.filter((x) => x.id !== id))}
          />
          <TypedMembers
            names={needTyping}
            values={typed}
            errors={Object.fromEntries(Object.entries(typedLists).map(([n, t]) => [n, t.errors]))}
            local={Boolean(ref?.local)}
            onChange={(n, t) => setTyped((x) => ({ ...x, [n]: t }))}
          />
          {(!anyInPeriod || fitDates) && (
            <div className="field">
              <input id="playground-fit" type="checkbox" checked={fitDates} onChange={(e) => setFitDates(e.target.checked)} />
              <label htmlFor="playground-fit">Fit the dates to these logs (for this playground only)</label>
            </div>
          )}
          {progress && (
            <div role="status">
              <progress max={Math.max(progress.total, 1)} value={progress.done} aria-label="Scoring progress" /> {progress.done.toLocaleString('en-GB')} of{' '}
              {progress.total.toLocaleString('en-GB')} contacts{' '}
              <button type="button" className="btn btn--small" onClick={() => runRef.current?.cancel()}>
                Cancel
              </button>
            </div>
          )}
          {runError && <p className="notice notice--warn">{runError}</p>}
          {checked.kind !== 'valid' && rows.length > 0 && <p>Scoring waits for a valid document.</p>}
          {result && (
            <>
              <Results
                result={result}
                synthetic={Boolean(ref?.synthetic)}
                custom={custom}
                onCustom={(key, f, v) => setCustom((c) => ({ ...c, [key]: { ...c[key], [f]: v } }))}
                onExplain={explainFn}
              />
              <div className="field">
                <label htmlFor="playground-compare-with">Compare with…</label>
                <select id="playground-compare-with" value={baselineKey} onChange={(e) => void runCompare(e.target.value)}>
                  <option value="">Choose a baseline</option>
                  {loaded && <option value="loaded">The version first loaded</option>}
                  <optgroup label="Presets">
                    {presets().map((p) => (
                      <option key={p.id} value={`preset:${p.id}`}>
                        {p.title}
                      </option>
                    ))}
                  </optgroup>
                  {ref && ref.contests.length > 0 && (
                    <optgroup label="This site’s contests">
                      {ref.contests.map((c) => (
                        <option key={c.id} value={`contest:${c.id}`}>
                          {c.title}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
              {comparison && <CompareView comparison={comparison.c} diff={comparison.diff} baselineName={comparison.name} />}
            </>
          )}
        </section>
      </div>
    </>
  );
}
