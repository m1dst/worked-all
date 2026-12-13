/**
 * 030 `/organiser/activity/members` (contracts/ui.md "Members"; US3): who's active and who has gone
 * quiet. Filters and sorting happen here, over at most a few hundred rows; the count is announced
 * politely. Statuses are words, never colour alone. Downloads are POSTs, recorded in the audit log.
 */
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { ApiClientError, Link } from '@sdarc/radio-kit/web';
import { ErrorSummary, Field, Notice } from '../frame/forms.js';
import { PageBanner } from '../frame/PageBanner.js';
import { useRequireSignIn } from '../lib/require-sign-in.js';
import { api } from '../lib/site.js';
import { shortDate } from './charts.js';
import './activity.css';

type Status = 'active' | 'quiet' | 'never' | 'unregistered';
const STATUSES: [Status, string][] = [
  ['active', 'Active'],
  ['quiet', 'Gone quiet'],
  ['never', 'Entered, never uploaded'],
  ['unregistered', 'Not registered'],
];
const WORDS = Object.fromEntries(STATUSES) as Record<Status, string>;

interface Member {
  callsign: string;
  status: Status;
  aliases?: string[];
  schemes?: string[];
  lastUploadAt?: string | null;
  uploads?: number;
  enteredAt?: string;
}

interface MembersView {
  quietDays: number;
  schemes: { id: string; title: string }[];
  members: Member[];
}

const DAY_MS = 86_400_000;
const seconds = (isoText: string) => Date.parse(isoText) / 1000;

function ago(isoText: string): string {
  const days = Math.floor((Date.now() - Date.parse(isoText)) / DAY_MS);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}

function QuietDays({ days, onSaved }: { days: number; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(days));
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/organiser/activity/settings', { quietDays: Number(value), reason });
      setEditing(false);
      setReason('');
      onSaved();
    } catch (err) {
      setError(api.errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="activity-quiet">
      <p>
        Gone quiet after {days} days without an upload.{' '}
        {!editing && (
          <button
            type="button"
            className="btn btn--small"
            onClick={() => {
              setValue(String(days));
              setEditing(true);
            }}
          >
            Change
          </button>
        )}
      </p>
      {editing && (
        <form className="activity-quiet-form" onSubmit={(e) => void save(e)}>
          {error && <ErrorSummary message={error} />}
          <Field label="Days (7 to 365)" type="number" min={7} max={365} required value={value} onChange={(e) => setValue(e.target.value)} />
          <Field label="Reason (recorded in the audit log)" type="text" required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          <button type="submit" className="btn" disabled={busy}>
            Save
          </button>{' '}
          <button type="button" className="btn btn--small" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}

export default function Members() {
  const redirecting = useRequireSignIn();
  const [view, setView] = useState<MembersView | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'none' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<Set<Status>>(new Set(STATUSES.map(([s]) => s)));
  const [scheme, setScheme] = useState('');
  const [sort, setSort] = useState<'callsign' | 'descending' | 'ascending'>('callsign');
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const schemeId = useId();
  const load = useCallback(() => {
    api.get<MembersView>('/organiser/activity/members').then(
      (r) => {
        setView(r);
        setState('ok');
      },
      (e) => {
        if (e instanceof ApiClientError && e.status === 404) setState('none');
        else {
          setError(api.errorText(e));
          setState('error');
        }
      },
    );
  }, []);
  useEffect(() => {
    if (!redirecting) load();
  }, [load, redirecting]);
  if (redirecting) return null;

  const rows = (view?.members ?? [])
    .filter((m) => shown.has(m.status) && (!scheme || (m.schemes ?? []).includes(scheme)))
    .sort((a, b) => {
      if (sort !== 'callsign') {
        const x = a.lastUploadAt ? seconds(a.lastUploadAt) : null;
        const y = b.lastUploadAt ? seconds(b.lastUploadAt) : null;
        // Members who never uploaded go last either way.
        if (x !== y) {
          if (x === null) return 1;
          if (y === null) return -1;
          return sort === 'descending' ? y - x : x - y;
        }
      }
      return a.callsign.localeCompare(b.callsign);
    });
  const toggle = (s: Status) =>
    setShown((old) => {
      const next = new Set(old);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  const titleOf = new Map((view?.schemes ?? []).map((s) => [s.id, s.title]));

  const download = async () => {
    setDownloadError(null);
    const body: { status?: Status[]; scheme?: string } = {};
    if (shown.size < STATUSES.length) body.status = STATUSES.map(([s]) => s).filter((s) => shown.has(s));
    if (scheme) body.scheme = scheme;
    try {
      const res = await fetch('/api/v1/organiser/activity/members.csv', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok)
        throw new Error(res.status === 429 ? 'Too many downloads just now. Please wait a minute and try again.' : 'The download failed. Please try again.');
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `members-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.append(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : 'The download failed. Please try again.');
    }
  };

  return (
    <>
      <PageBanner pill="Organisers" title="Members" subtitle="Who's active and who has gone quiet" art="book" />
      <div className="organiser-page activity-page">
        <p>
          <Link to="/organiser/activity">Back to Activity</Link>
        </p>
        {state === 'loading' && <p role="status">Loading…</p>}
        {state === 'none' && <Notice tone="warn">This page is for the club's organisers. If you should be one, ask an organiser to add you.</Notice>}
        {state === 'error' && <ErrorSummary message={error} />}
        {view && state === 'ok' && (
          <section className="card activity-section" aria-labelledby="activity-members">
            <h2 id="activity-members">Members taking part</h2>
            <QuietDays key={view.quietDays} days={view.quietDays} onSaved={load} />
            <div className="activity-filters">
              <fieldset>
                <legend>Status</legend>
                {STATUSES.map(([s, label]) => (
                  <label key={s} className="activity-check">
                    <input type="checkbox" checked={shown.has(s)} onChange={() => toggle(s)} /> {label}
                  </label>
                ))}
              </fieldset>
              <div className="field">
                <label htmlFor={schemeId}>Scheme</label>
                <select id={schemeId} value={scheme} onChange={(e) => setScheme(e.target.value)}>
                  <option value="">All schemes</option>
                  {view.schemes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p role="status" aria-live="polite">
              {rows.length} member{rows.length === 1 ? '' : 's'} shown
            </p>
            <p>
              <button type="button" className="btn" onClick={() => void download()}>
                Download as CSV
              </button>{' '}
              <span className="muted">Downloads are recorded in the audit log.</span>
            </p>
            {downloadError && <ErrorSummary message={downloadError} />}
            <div className="table-wrap" role="region" aria-label="Members, as a table" tabIndex={0}>
              <table className="table">
                <caption className="visually-hidden">Members taking part, with their status</caption>
                <thead>
                  <tr>
                    <th scope="col">Callsign</th>
                    <th scope="col">Schemes</th>
                    <th scope="col" aria-sort={sort === 'callsign' ? undefined : sort}>
                      <button type="button" className="activity-sort" onClick={() => setSort((s) => (s === 'descending' ? 'ascending' : 'descending'))}>
                        Last upload
                        {sort !== 'callsign' && <span aria-hidden="true">{sort === 'ascending' ? ' ▲' : ' ▼'}</span>}
                      </button>
                    </th>
                    <th scope="col">Uploads</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((m) => (
                    <tr key={m.callsign}>
                      <th scope="row">
                        <span>{m.callsign}</span>
                        {m.aliases && m.aliases.length > 0 && <span className="activity-aliases">also {m.aliases.join(', ')}</span>}
                      </th>
                      <td>{(m.schemes ?? []).map((s) => titleOf.get(s) ?? s).join(', ')}</td>
                      <td>
                        {m.lastUploadAt ? (
                          <>
                            {shortDate(seconds(m.lastUploadAt))} <span className="muted">({ago(m.lastUploadAt)})</span>
                          </>
                        ) : m.enteredAt ? (
                          <span className="muted">None yet; entered {shortDate(seconds(m.enteredAt))}</span>
                        ) : (
                          ''
                        )}
                      </td>
                      <td>{m.uploads ?? ''}</td>
                      <td>{WORDS[m.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
