/**
 * Upload a log (005 US1; contracts/pages.md): choose or drop an ADIF file, see what it adds in
 * every contest open to you (a preview: the server decides), make any choices a contest still
 * needs, then send it in resumable batches and see the confirmed result.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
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
import { normalizeQso, resolveStation } from '@sdarc/radio-kit/ham';
import { fingerprintOf } from '../upload/fingerprint.js';
import { QrzPanel, type QrzPull } from '../upload/qrz/QrzPanel.js';
import { adoptDeviceKeys, savePosition } from '../upload/qrz/device-keys.js';

/** What the preview reads: a file, or (032) what a QRZ pull found. */
type Source = { kind: 'file'; file: File } | { kind: 'qrz'; pull: QrzPull };
const QRZ_CHUNK = 500;
/** Log ids per `held` request. */
const QRZ_HELD = 250;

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
  // 040 (research R10): QRZ keys on this device are kept under the callsign the account registered
  // with, which a primary switch never changes; any kept under its other callsigns move there. This
  // runs during render (once per sign-in) so the panel below reads the moved keys on its first render.
  const qrzOwner = boot?.fingerprintCallsign ?? principal?.callsign ?? '';
  useMemo(() => {
    if (boot && principal) adoptDeviceKeys(qrzOwner, [principal.callsign, ...principal.aliases]);
  }, [boot, principal, qrzOwner]);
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
  const sourceRef = useRef<Source | null>(null);
  /** 032: a QRZ pull waiting to be recorded once its contacts are sent (or there are none). */
  const qrzRef = useRef<QrzPull | null>(null);
  /** 032 US4-5: contacts a pull found changed on QRZ, and a deletion check waiting for the member's word. */
  const [qrzChanged, setQrzChanged] = useState(0);
  const [qrzCheck, setQrzCheck] = useState<QrzPull | null>(null);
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

  const choose = (file: File | undefined, how?: { mode: 'merge' | 'replace'; ids: string[] | null }) =>
    file ? previewFrom({ kind: 'file', file }, how) : undefined;

  /** 032: the pairs that tell the site which QRZ record each contact came from (FR-008b). */
  const pairsOf = (pull: QrzPull) => {
    const me = { callsign: principal?.callsign ?? '', aliases: principal?.aliases ?? [] };
    const out: { logid: number; fingerprint: string }[] = [];
    for (const r of pull.records) {
      const n = normalizeQso(r.qso);
      if (!n.ok) continue;
      const st = resolveStation(n.qso, me);
      if (st.ok) out.push({ logid: r.logid, fingerprint: fingerprintOf(n.qso, st, boot?.fingerprintCallsign) });
    }
    return out;
  };

  /** 032: records a QRZ pull once (FR-017): links what was sent, sets aside what changed or went. */
  const finishQrz = async (importId: string | null, added: number) => {
    const pull = qrzRef.current;
    if (!pull || !principal) return;
    qrzRef.current = null;
    const pairs = pull.mode === 'check' ? [] : pairsOf(pull);
    // A held record that is no longer one of the member's contacts (edited to another station, say)
    // no longer sends its old contact: it goes as a deletion does.
    const paired = new Set(pairs.map((x) => x.logid));
    const removed =
      pull.mode === 'check'
        ? pull.removed
        : [...pull.removed, ...pull.records.filter((r) => r.logid <= pull.link.maxLogid && !paired.has(r.logid)).map((r) => r.logid)];
    const parts = Math.max(1, Math.ceil(pairs.length / QRZ_CHUNK), Math.ceil(removed.length / QRZ_CHUNK));
    let excluded = 0;
    for (let i = 0; i < parts; i++) {
      const r = await api.post<{ linked: number; excluded: number; removed: number }>(`/me/qrz/links/${pull.link.id}/records`, {
        ...(importId ? { importId } : {}),
        pairs: pairs.slice(i * QRZ_CHUNK, (i + 1) * QRZ_CHUNK),
        removed: removed.slice(i * QRZ_CHUNK, (i + 1) * QRZ_CHUNK),
        fetched: pull.fetched,
        added,
        lastLogid: pull.highestLogid,
        ...(i < parts - 1 ? { more: true } : {}),
      });
      excluded += r.excluded;
    }
    if (pull.mode !== 'check' && pull.highestLogid > 0) savePosition(qrzOwner, pull.link.id, pull.highestLogid, Math.floor(Date.now() / 1000));
    return excluded;
  };

  /** 032 US4-5: how many pulled records the site holds with another fingerprint (edited on QRZ). */
  const changedOf = async (pull: QrzPull) => {
    const mine = pairsOf(pull).filter((x) => x.logid <= pull.link.maxLogid);
    let n = 0;
    for (let i = 0; i < mine.length; i += QRZ_HELD) {
      const part = mine.slice(i, i + QRZ_HELD);
      const held = await api.get<{ pairs: [number, string][] }>(`/me/qrz/links/${pull.link.id}/held?logids=${part.map((x) => x.logid).join(',')}`);
      const was = new Map(held.pairs);
      n += part.filter((x) => was.has(x.logid) && was.get(x.logid) !== x.fingerprint).length;
    }
    return n;
  };

  /** 032: a deletion check the member agreed to: removes what QRZ no longer has. */
  const confirmCheck = async () => {
    const pull = qrzCheck;
    if (!pull) return;
    setQrzCheck(null);
    qrzRef.current = pull;
    try {
      const n = await finishQrz(null, 0);
      setStatus(`${plural(pull.removed.length, 'contact')} deleted on QRZ; ${plural(n ?? 0, 'contact')} set aside.`);
    } catch (e) {
      setError(api.errorText(e));
    }
  };

  /** 032: what a QRZ pull found. A deletion check asks before removing; records are previewed like a file. */
  const pulled = async (pull: QrzPull) => {
    setQrzCheck(null);
    setQrzChanged(0);
    if (pull.mode === 'check') {
      if (pull.removed.length) {
        setStatus('');
        setQrzCheck(pull);
        return;
      }
      qrzRef.current = pull;
      try {
        await finishQrz(null, 0);
        setStatus('Nothing was deleted on QRZ.');
      } catch (e) {
        setError(api.errorText(e));
      }
      return;
    }
    qrzRef.current = pull;
    if (pull.mode === 'new' && pull.link.maxLogid > 0) {
      try {
        setQrzChanged(await changedOf(pull));
      } catch {
        // Only the preview's count: the pull goes on without it.
      }
    }
    if (pull.mode === 'whole') {
      setMode('replace');
      return previewFrom({ kind: 'qrz', pull }, { mode: 'replace', ids: replaceIds });
    }
    return previewFrom({ kind: 'qrz', pull });
  };

  const previewFrom = async (source: Source, how: { mode: 'merge' | 'replace'; ids: string[] | null } = { mode, ids: replaceIds }) => {
    if (!boot || !principal) return;
    sourceRef.current = source;
    if (source.kind === 'file') setQrzChanged(0);
    const name = source.kind === 'file' ? source.file.name : `QRZ.com (${source.pull.link.callsign})`;
    setError(null);
    setPreview(null);
    setResults([]);
    setFileName(source.kind === 'file' ? source.file.name : `qrz:${source.pull.link.callsign}`);
    setPhase('previewing');
    setStatus(`Reading ${name}…`);
    try {
      const ids = how.ids ?? boot.contests.map((c) => c.id);
      const replace = how.mode === 'replace' ? await heldFor(ids) : undefined;
      const result = await runPreview(
        {
          ...(source.kind === 'file' ? { file: await source.file.arrayBuffer() } : { records: source.pull.records.map((r) => r.qso) }),
          bootstrap: boot,
          callsign: principal.callsign,
          aliases: principal.aliases,
          now: Math.floor(Date.now() / 1000),
          ...(replace ? { replace } : {}),
          ...(Object.keys(customRef.current).length ? { custom: customRef.current } : {}),
        },
        (done, total) => setStatus(`Reading ${name}: ${Math.round((done / Math.max(1, total)) * 100)}%`),
      );
      setPreview(result);
      setStatus(`Preview ready: ${plural(result.records, 'contact')} read.`);
      setPhase('preview');
      send.current = { token: newImportToken() };
      // Nothing to send: the pull is still recorded, and links contacts already held.
      if (source.kind === 'qrz' && result.toSend.length === 0) await finishQrz(null, 0);
    } catch (e) {
      if (source.kind === 'qrz') {
        setError(e instanceof Error ? `We couldn't read what QRZ sent. ${e.message}` : "We couldn't read what QRZ sent.");
        setPhase('choose');
        setStatus('');
        return;
      }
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
      // 032: a QRZ pull is recorded once its contacts are in.
      await finishQrz(r.status.id, r.status.recordsAccepted);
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
    if (sourceRef.current) void previewFrom(sourceRef.current, { mode, ids: replaceIds });
  };

  /** Changing the mode or the replaced contests previews the same file again. */
  const changeMode = (m: 'merge' | 'replace', ids: string[] | null) => {
    setMode(m);
    setReplaceIds(ids);
    if (sourceRef.current) void previewFrom(sourceRef.current, { mode: m, ids });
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

      {principal && boot && (
        <QrzPanel owner={qrzOwner} disabled={!boot || open.length === 0 || phase === 'previewing' || phase === 'sending'} onPulled={(p) => void pulled(p)} />
      )}

      <p role="status" aria-live="polite" className="upload-status">
        {status}
      </p>

      {qrzCheck && (
        <Notice tone="warn">
          <p>
            {qrzCheck.removed.length === 1
              ? '1 contact was deleted on QRZ. It will be removed from the contests still open for uploads.'
              : `${plural(qrzCheck.removed.length, 'contact')} were deleted on QRZ. They will be removed from the contests still open for uploads.`}
          </p>
          <p className="row">
            <button type="button" className="btn btn--primary" onClick={() => void confirmCheck()}>
              Remove from my contests
            </button>{' '}
            <button type="button" className="btn" onClick={() => setQrzCheck(null)}>
              Not now
            </button>
          </p>
        </Notice>
      )}

      {preview && phase !== 'done' && (
        <section aria-labelledby="preview-heading">
          <h2 id="preview-heading">What this log adds (preview)</h2>
          <p>
            {plural(preview.records, 'contact')} in the file; {plural(preview.toSend.length, 'contact')} can be sent.
          </p>
          {qrzChanged > 0 && <p>{plural(qrzChanged, 'contact')} changed on QRZ since the last pull.</p>}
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
                  // 032: a QRZ pull left unsent is still recorded (FR-017).
                  if (qrzRef.current) void finishQrz(null, 0).catch(() => undefined);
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
