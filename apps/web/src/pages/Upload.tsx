/**
 * Upload a log (005 US1; contracts/pages.md): choose or drop an ADIF file, see what it adds in
 * every contest open to you (a preview: the server decides), make any choices a contest still
 * needs, then send it in resumable batches and see the confirmed result.
 */
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { ApiClientError, Link, newImportToken, sendImport } from '@sdarc/radio-kit/web';
import { ErrorSummary, Notice } from '../frame/forms.js';
import { useApp } from '../lib/app-state.js';
import { useRequireSignIn } from '../lib/require-sign-in.js';
import { api, formatUtc } from '../lib/site.js';
import { batchSizeFor } from '../upload/batch-size.js';
import type { Bootstrap, ContestPreview, CustomNeed, CustomValues, PreviewResult } from '../upload/preview.js';
import { runPreview } from '../upload/run-preview.js';
import { CountryName } from '../frame/Flag.js';
import { LOGGERS } from '../lib/loggers.js';

const REASONS: Record<string, string> = {
  OUTSIDE_OPEN_CONTESTS: "outside every open contest's dates, bands and modes",
  STATION_MISMATCH: 'logged by a station that is not you or one of your callsigns',
  INVALID_DATETIME: 'date or time missing, wrong or in the future',
  INVALID_CALLSIGN: 'callsign missing or not valid',
  INVALID_MODE: 'mode missing or not valid',
  UNSUPPORTED_BAND: 'band or frequency missing or not supported',
  INVALID_STATION_CALLSIGN: 'station callsign not valid',
  MALFORMED_RECORD: 'record could not be read',
  DUPLICATE: 'the same contact appears more than once in this log',
  ALREADY_CREDITED: 'already credited by an earlier contact',
  ENTITY_NOT_IN_SET: "the worked station's country doesn't count in this contest",
  ENTITY_UNKNOWN: "the worked station's country isn't recognised",
  OUTSIDE_PERIOD: "outside the contest's dates",
  BAND_EXCLUDED: "on a band this contest doesn't use",
  MODE_EXCLUDED: "in a mode this contest doesn't use",
  PROPAGATION_EXCLUDED: "by a propagation mode this contest doesn't allow",
  STATION_EXCLUDED: 'the station is excluded by the rules',
  FIELD_MISSING: 'a value the contest needs is missing (such as a locator)',
  FILTER_NOT_MET: "doesn't meet the contest's conditions",
  ENTRANT_NOT_ELIGIBLE: "you're not eligible for this leaderboard",
};
const reason = (code: string) => REASONS[code] ?? code.toLowerCase().replace(/_/g, ' ');
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

type Phase = 'choose' | 'previewing' | 'preview' | 'sending' | 'done';

interface FinishResult {
  contest: { id: string; score: Record<string, number>; newCredits: number; held?: string; job?: { id: number } } | null;
  pending: string[];
}

function HeldNote({ c }: { c: ContestPreview }) {
  if (c.held === 'not-eligible') return <p>You can't enter this contest, so nothing will count here.</p>;
  if (c.held === 'withdrawn') return <p>You've withdrawn from this contest, so nothing will count here until you enter again.</p>;
  if (c.held === 'incomplete') return <p>Your entry needs the choices below before these contacts can count. They'll be kept until then.</p>;
  return null;
}

const SHOWN = 50;

/** Contacts missing a contest's custom value (§7.3): a combobox per contact, limited to the list. */
function CustomNeeds({ contestId, need, onApply }: { contestId: string; need: CustomNeed; onApply: (values: Record<string, string>) => void }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const listId = `opts-${contestId}-${need.field}`;
  // 028: a Country column in a country contest.
  const country = need.contacts.some((q) => 'country' in q);
  const allowed = need.options ? new Set(need.options) : null;
  const check = (fp: string, v: string) => {
    const value = v.trim().toUpperCase();
    setErrors((e) => {
      const { [fp]: _old, ...rest } = e;
      void _old;
      return !value || !allowed || allowed.has(value) ? rest : { ...rest, [fp]: `Choose a ${need.label.toLowerCase()} from the list.` };
    });
  };
  const apply = () => {
    const ok = Object.fromEntries(
      Object.entries(draft)
        .map(([fp, v]) => [fp, v.trim().toUpperCase()] as const)
        .filter(([fp, v]) => v && (!allowed || allowed.has(v)) && !errors[fp]),
    );
    if (Object.keys(ok).length) onApply(ok);
  };
  return (
    <details open>
      <summary>
        {plural(need.contacts.length, 'contact')} need a {need.label.toLowerCase()}
      </summary>
      {need.options && (
        <datalist id={listId}>
          {need.options.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      )}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Callsign</th>
              {country && <th scope="col">Country</th>}
              <th scope="col">Time (UTC)</th>
              <th scope="col">Band</th>
              <th scope="col">Mode</th>
              <th scope="col">{need.label}</th>
            </tr>
          </thead>
          <tbody>
            {need.contacts.slice(0, SHOWN).map((q) => (
              <tr key={q.fingerprint}>
                <td>{q.call}</td>
                {country && <td>{q.country ? <CountryName {...q.country} /> : 'Not recognised'}</td>}
                <td>{formatUtc(q.qsoAt)}</td>
                <td>{q.band}</td>
                <td>{q.mode}</td>
                <td>
                  <input
                    list={need.options ? listId : undefined}
                    aria-label={`${need.label} for ${q.call} at ${formatUtc(q.qsoAt)}`}
                    aria-invalid={errors[q.fingerprint] ? true : undefined}
                    aria-describedby={errors[q.fingerprint] ? `err-${q.fingerprint}` : undefined}
                    value={draft[q.fingerprint] ?? ''}
                    onChange={(e) => setDraft((d) => ({ ...d, [q.fingerprint]: e.target.value }))}
                    onBlur={(e) => check(q.fingerprint, e.target.value)}
                  />
                  {errors[q.fingerprint] && (
                    <span id={`err-${q.fingerprint}`} className="field__error">
                      {errors[q.fingerprint]}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {need.contacts.length > SHOWN && <p className="field__hint">Showing the first {SHOWN}. Fill these in, then the next ones appear.</p>}
      <button type="button" className="btn" onClick={apply}>
        Use these values
      </button>
    </details>
  );
}

export function Upload() {
  const redirecting = useRequireSignIn();
  const { principal } = useApp();
  const [phase, setPhase] = useState<Phase>('choose');
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<string, Record<string, string>>>({});
  const [results, setResults] = useState<{ title: string; finish: FinishResult['contest'] }[]>([]);
  const [accepted, setAccepted] = useState(0);
  const [canRetry, setCanRetry] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [replaceIds, setReplaceIds] = useState<string[] | null>(null);
  const send = useRef<{ token: string; importId?: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const fileRef = useRef<File | null>(null);
  const heldCache = useRef(new Map<string, string[]>());
  const customRef = useRef<CustomValues>({});

  const loadBoot = useCallback(async () => {
    try {
      setBoot(await api.get<Bootstrap>('/scoring/bootstrap'));
    } catch (e) {
      setError(api.errorText(e));
    }
  }, []);
  useEffect(() => {
    if (!redirecting) void loadBoot();
  }, [redirecting, loadBoot]);

  /** Fingerprints the server holds per contest (replace only), cached for the page. */
  const heldFor = async (ids: string[]) => {
    const out: Record<string, string[]> = {};
    for (const id of ids) {
      let fps = heldCache.current.get(id);
      if (!fps) {
        fps = (await api.get<{ fingerprints: string[] }>(`/scoring/held/${encodeURIComponent(id)}`)).fingerprints;
        heldCache.current.set(id, fps);
      }
      out[id] = fps;
    }
    return out;
  };

  const choose = async (file: File | undefined, how: { mode: 'merge' | 'replace'; ids: string[] | null } = { mode, ids: replaceIds }) => {
    if (!file || !boot || !principal) return;
    fileRef.current = file;
    setError(null);
    setPreview(null);
    setResults([]);
    setFileName(file.name);
    setPhase('previewing');
    setStatus(`Reading ${file.name}…`);
    try {
      const ids = how.ids ?? boot.contests.map((c) => c.id);
      const replace = how.mode === 'replace' ? await heldFor(ids) : undefined;
      const result = await runPreview(
        {
          file: await file.arrayBuffer(),
          bootstrap: boot,
          callsign: principal.callsign,
          aliases: principal.aliases,
          now: Math.floor(Date.now() / 1000),
          ...(replace ? { replace } : {}),
          ...(Object.keys(customRef.current).length ? { custom: customRef.current } : {}),
        },
        (done, total) => setStatus(`Reading ${file.name}: ${Math.round((done / Math.max(1, total)) * 100)}%`),
      );
      setPreview(result);
      setStatus(`Preview ready: ${plural(result.records, 'contact')} read.`);
      setPhase('preview');
      send.current = { token: newImportToken() };
    } catch (e) {
      setError(e instanceof Error ? `We couldn't read this file. ${e.message}` : "We couldn't read this file.");
      setPhase('choose');
      setStatus('');
    }
  };

  const upload = async () => {
    if (!preview || !boot || !send.current) return;
    setError(null);
    setCanRetry(false);
    setPhase('sending');
    try {
      // Enter contests this log can count in first (with any choices they still need), so the
      // upload batches don't have to (keeps each batch within the Free plan's CPU budget).
      for (const c of preview.contests) {
        const chosen = choices[c.id];
        const entry = boot.contests.find((x) => x.id === c.id)?.entry;
        if (c.held === 'incomplete' && chosen && Object.keys(chosen).length)
          await api.post(`/contests/${encodeURIComponent(c.id)}/entry`, { declarations: chosen });
        else if (entry?.status === null && entry.eligible && !c.held && c.inWindow > 0) await api.post(`/contests/${encodeURIComponent(c.id)}/entry`, {});
      }
      const s = send.current;
      const r = await sendImport({
        api,
        records: preview.toSend,
        // 016 (research R12): smaller requests when the contacts carry many optional fields.
        batchSize: batchSizeFor(preview.toSend, boot.limits.recordsPerBatch),
        mode,
        ...(mode === 'replace' ? { scopes: replaceIds ?? boot.contests.map((c) => c.id) } : {}),
        importToken: s.token,
        source: (fileName ?? 'log').slice(0, 120),
        ...(s.importId ? { knownImportId: s.importId } : {}),
        onProgress: ({ sent, total }) => setStatus(`Sending: ${sent} of ${total} ${total === 1 ? 'part' : 'parts'} sent.`),
      });
      s.importId = r.status.id;
      setAccepted(r.status.recordsAccepted);
      setStatus('Working out your scores…');
      const out: { title: string; finish: FinishResult['contest'] }[] = [];
      for (let i = 0; i < 25; i++) {
        const f = await api.post<FinishResult>(`/imports/${r.status.id}/finish`, {});
        if (!f.contest) break;
        const title = boot.contests.find((c) => c.id === f.contest!.id)?.title ?? f.contest.id;
        if (f.contest.job) {
          // A rebuild (replace): run its steps from here, announcing progress.
          for (let k = 0; k < 500; k++) {
            const st = await api.post<{ status: string; contactsDone: number; contactsTotal: number; score?: Record<string, number> }>(
              `/scoring-jobs/${f.contest.job.id}/step`,
              {},
            );
            setStatus(`Updating your score for ${title}… ${st.contactsDone.toLocaleString('en-GB')} of ${st.contactsTotal.toLocaleString('en-GB')} contacts`);
            if (st.status === 'done' || st.status === 'failed') {
              const { job: _job, ...rest } = f.contest;
              void _job;
              out.push({ title, finish: { ...rest, score: st.score ?? {}, ...(st.status === 'failed' ? { held: 'failed' } : {}) } });
              break;
            }
          }
        } else out.push({ title, finish: f.contest });
        if (!f.pending.length) break;
      }
      setResults(out);
      setPhase('done');
      setStatus('Upload complete.');
      void loadBoot();
    } catch (e) {
      if (e instanceof ApiClientError && (e.code === 'SESSION_EXPIRED' || e.code === 'UNAUTHENTICATED')) {
        setError('Your session ended. Sign in again, then choose the file again.');
        setPhase('preview');
        return;
      }
      // Find the upload so "Try again" sends only the missing parts.
      try {
        const mine = await api.get<{ imports: { id: string; importToken: string }[] }>('/me/imports');
        const found = mine.imports.find((i) => i.importToken === send.current?.token);
        if (found && send.current) send.current.importId = found.id;
      } catch {
        /* still offline */
      }
      setError(api.errorText(e));
      setCanRetry(api.isTransient(e));
      setPhase('preview');
      setStatus('Sending stopped.');
    }
  };

  /** Filled-in custom values: kept, and the same file previewed again so the counts update. */
  const applyCustom = (contestId: string, field: string, values: Record<string, string>) => {
    const next: CustomValues = { ...customRef.current };
    for (const [fp, v] of Object.entries(values)) next[fp] = { ...next[fp], [contestId]: { ...next[fp]?.[contestId], [field]: v } };
    customRef.current = next;
    if (fileRef.current) void choose(fileRef.current, { mode, ids: replaceIds });
  };

  /** Changing the mode or the replaced contests previews the same file again. */
  const changeMode = (m: 'merge' | 'replace', ids: string[] | null) => {
    setMode(m);
    setReplaceIds(ids);
    if (fileRef.current) void choose(fileRef.current, { mode: m, ids });
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void choose(e.dataTransfer.files[0]);
  };

  if (redirecting) return <h1 tabIndex={-1}>Upload a log</h1>;
  const open = boot?.contests ?? [];
  const nothingToSend = preview && preview.toSend.length === 0;
  const noNew = phase === 'done' && accepted === 0 && results.every((r) => !r.finish?.newCredits);

  return (
    <>
      <h1 tabIndex={-1}>Upload a log</h1>
      <p>
        Choose your log as an ADIF file (.adi). It's read on this device first, so you can see what it adds before anything is sent. No log file?{' '}
        <Link to="/contacts/new">Add a contact by hand</Link>.
      </p>
      <details className="howto">
        <summary>How to get an ADIF file from your logger</summary>
        <p>Export from the program you log in where you can: it keeps every detail, such as locators and references, that some contests score.</p>
        {LOGGERS.map((l) => (
          <section key={l.id} aria-labelledby={`howto-${l.id}`}>
            <h2 id={`howto-${l.id}`} className="h3">
              {l.name}
            </h2>
            <p>{l.steps}</p>
            {l.note && <p className="field__hint">{l.note}</p>}
          </section>
        ))}
        <p>Other loggers: look for an export to ADIF, often under File › Export. Any standard ADIF file works.</p>
      </details>
      <ErrorSummary message={error} />
      {boot && !boot.uploadsOpen && (
        <Notice tone="warn">The club's free daily allowance for uploads has been used up. Uploads open again at {boot.resumesAt ?? '00:00 UTC'}.</Notice>
      )}
      {boot && open.length === 0 && <Notice>There are no contests taking uploads at the moment.</Notice>}

      {(() => {
        const disabled = !boot || open.length === 0 || phase === 'previewing' || phase === 'sending';
        return (
          <div
            className={`dropzone${dragging ? ' dropzone--active' : ''}${disabled ? ' dropzone--disabled' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              if (!disabled) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <svg className="dropzone__icon" viewBox="0 0 24 24" width="44" height="44" aria-hidden="true" focusable="false">
              <path d="M12 3 6.5 8.5l1.4 1.4L11 6.8V16h2V6.8l3.1 3.1 1.4-1.4L12 3ZM5 18v2h14v-2H5Z" />
            </svg>
            <label htmlFor="log-file" className="dropzone__label">
              Log file (ADIF)
            </label>
            <p className="dropzone__lead" aria-hidden="true">
              {disabled && boot && open.length === 0 ? 'Uploads open when a contest is taking logs.' : 'Drop it here, or'}
            </p>
            {/* The real file input covers the whole box (invisible), so a click anywhere chooses a file and keyboard users get the box's focus ring. */}
            <span className="btn btn--primary dropzone__button" aria-hidden="true">
              Choose a file
            </span>
            <input
              ref={input}
              id="log-file"
              className="dropzone__input"
              type="file"
              accept=".adi,.adif,text/plain"
              disabled={disabled}
              onChange={(e) => void choose(e.target.files?.[0])}
            />
            <p className="dropzone__hint">An .adi or .adif file from any logger. It's read on this device first.</p>
          </div>
        );
      })()}

      <p role="status" aria-live="polite" className="upload-status">
        {status}
      </p>

      {preview && phase !== 'done' && (
        <section aria-labelledby="preview-heading">
          <h2 id="preview-heading">What this log adds (preview)</h2>
          <p>
            {plural(preview.records, 'contact')} in the file; {plural(preview.toSend.length, 'contact')} can be sent.
          </p>
          <fieldset className="choices" disabled={phase === 'sending'}>
            <legend>What should this upload do?</legend>
            <label className="check">
              <input type="radio" name="mode" value="merge" checked={mode === 'merge'} onChange={() => changeMode('merge', replaceIds)} /> Add to what I've
              uploaded
            </label>
            <label className="check">
              <input type="radio" name="mode" value="replace" checked={mode === 'replace'} onChange={() => changeMode('replace', replaceIds)} /> Replace my
              earlier contacts for the contests ticked below
            </label>
            {mode === 'replace' && (
              <fieldset className="choices">
                <legend>Contests to replace</legend>
                {open.map((c) => {
                  const ids = replaceIds ?? open.map((x) => x.id);
                  return (
                    <label key={c.id} className="check">
                      <input
                        type="checkbox"
                        checked={ids.includes(c.id)}
                        onChange={(e) => changeMode('replace', e.target.checked ? [...ids, c.id] : ids.filter((x) => x !== c.id))}
                      />{' '}
                      {c.title}
                    </label>
                  );
                })}
              </fieldset>
            )}
          </fieldset>
          {preview.refused.length > 0 && (
            <details>
              <summary>
                {plural(
                  preview.refused.reduce((n, r) => n + r.count, 0),
                  'contact',
                )}{' '}
                won't be sent
              </summary>
              <ul>
                {preview.refused.map((r) => (
                  <li key={r.code}>
                    {plural(r.count, 'contact')}: {reason(r.code)}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {preview.contests.map((c) => {
            const b = boot?.contests.find((x) => x.id === c.id);
            const needed = (b?.rules.entry.declarations ?? []).filter((d) => b?.entry.declarationsNeeded.includes(d.id));
            return (
              <article key={c.id} className="card" aria-labelledby={`pc-${c.id}`}>
                <h3 id={`pc-${c.id}`}>{c.title}</h3>
                <HeldNote c={c} />
                {c.needs?.map((n) => (
                  <CustomNeeds key={n.field} contestId={c.id} need={n} onApply={(v) => applyCustom(c.id, n.field, v)} />
                ))}
                {c.removed !== undefined && c.removed > 0 && (
                  <Notice tone="warn">
                    {plural(c.removed, 'contact')} from your earlier uploads will be removed from {c.title}.
                  </Notice>
                )}
                {!c.held && (
                  <>
                    <p>
                      <strong>{plural(c.newCredits, 'new credit')}</strong>
                      {c.examples.length > 0 && (
                        <>
                          : {c.examples.join(', ')}
                          {c.newCredits > c.examples.length ? ' …' : ''}
                        </>
                      )}
                    </p>
                    <p>
                      Score: {c.scoreBefore[c.mainBoard] ?? 0} → <strong>{c.scoreAfter[c.mainBoard] ?? 0}</strong>
                    </p>
                    {b?.rules.secretBonuses && <p className="hint">Secret bonuses may add to these scores. They're applied when your log is uploaded.</p>}
                  </>
                )}
                {c.notCounted.length > 0 && (
                  <details>
                    <summary>
                      {plural(
                        c.notCounted.reduce((n, r) => n + r.count, 0),
                        'contact',
                      )}{' '}
                      won't add a credit
                    </summary>
                    <ul>
                      {c.notCounted.map((r) => (
                        <li key={r.code}>
                          {plural(r.count, 'contact')}: {reason(r.code)}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {c.held === 'incomplete' &&
                  needed.map((d) => (
                    <fieldset key={d.id} className="choices">
                      <legend>{d.label}</legend>
                      {d.options.map((o) => (
                        <label key={o} className="check">
                          <input
                            type="radio"
                            name={`decl-${c.id}-${d.id}`}
                            value={o}
                            checked={choices[c.id]?.[d.id] === o}
                            onChange={() => setChoices((x) => ({ ...x, [c.id]: { ...x[c.id], [d.id]: o } }))}
                          />{' '}
                          {o}
                        </label>
                      ))}
                    </fieldset>
                  ))}
              </article>
            );
          })}
          {nothingToSend ? (
            <Notice>Nothing in this log can count in a contest that's open to you.</Notice>
          ) : (
            <div className="row">
              <button type="button" className="btn btn--primary" disabled={phase === 'sending' || !boot?.uploadsOpen} onClick={() => void upload()}>
                {canRetry ? 'Try again' : `Upload ${plural(preview.toSend.length, 'contact')}`}
              </button>
              <button
                type="button"
                className="btn"
                disabled={phase === 'sending'}
                onClick={() => {
                  setPreview(null);
                  setPhase('choose');
                  setStatus('');
                  if (input.current) input.current.value = '';
                }}
              >
                Choose another file
              </button>
            </div>
          )}
        </section>
      )}

      {phase === 'done' && (
        <section aria-labelledby="result-heading">
          <h2 id="result-heading" tabIndex={-1}>
            Uploaded
          </h2>
          {noNew ? (
            <Notice tone="ok">No new contacts: everything in this log was already uploaded.</Notice>
          ) : (
            <Notice tone="ok">{plural(accepted, 'new contact')} stored.</Notice>
          )}
          <ul>
            {results.map(({ title, finish }) =>
              finish ? (
                <li key={finish.id}>
                  <strong>{title}</strong>:{' '}
                  {finish.job
                    ? 'your scores are being rebuilt.'
                    : finish.held === 'failed'
                      ? "we couldn't finish updating your score. Please tell the organiser."
                      : finish.held
                        ? 'held until your entry is complete.'
                        : `${plural(finish.newCredits, 'new credit')}, score ${Object.values(finish.score)[0] ?? 0}.`}
                </li>
              ) : null,
            )}
          </ul>
          <p>
            <Link to="/account">Your account and uploads</Link>
            {results
              .filter((x) => x.finish)
              .map((x) => (
                <span key={x.finish!.id}>
                  {' · '}
                  <Link to={`/contests/${encodeURIComponent(x.finish!.id)}/my-contacts`}>Your contacts in {x.title}</Link>
                </span>
              ))}
          </p>
        </section>
      )}
    </>
  );
}
