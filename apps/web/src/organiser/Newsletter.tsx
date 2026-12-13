/**
 * 031 `/organiser/newsletter` (contracts/ui.md): the list address and its test, quiet weeks, the note
 * for the next issue, and this week's issue: hold, release, a copy to yourself, send now, and the
 * preview. The preview is the issue's own document in a sandboxed frame (research R10), so the page
 * itself keeps the site's CSP and has no inline styles.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, Link } from '@sdarc/radio-kit/web';
import { ErrorSummary, Field, Notice } from '../frame/forms.js';
import { PageBanner } from '../frame/PageBanner.js';
import { useRequireSignIn } from '../lib/require-sign-in.js';
import { api } from '../lib/site.js';
import { ConfirmDialog } from './ConfirmDialog.js';
import { longUtc, stateLine, useGuideUrl, type NewsletterOverview } from './newsletter-api.js';

const NOTE_MAX = 1000;

type SendStatus = { status: 'ok' | 'unverified' | 'failed'; code?: string };

function TestResult({ r, guide }: { r: SendStatus | null; guide: string | null }) {
  if (!r) return null;
  if (r.status === 'ok') return <p role="status">Delivered.</p>;
  if (r.status === 'unverified')
    return (
      <p role="status">
        Cloudflare needs to verify this address first.{' '}
        {guide ? (
          <a href={guide}>See how to verify a mailing list without emailing every member.</a>
        ) : (
          'The organiser guide explains how to verify a mailing list without emailing every member.'
        )}
      </p>
    );
  return <p role="status">Sending failed{r.code ? ` (${r.code})` : ''}.</p>;
}

function Address({ o, onChange }: { o: NewsletterOverview; onChange: () => void }) {
  const guide = useGuideUrl('verifying-a-mailing-list-without-emailing-every-member');
  const [address, setAddress] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState<SendStatus | null>(o.address.status ? { status: o.address.status } : null);
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
      onChange();
    } catch (e) {
      setError(api.errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api.post('/organiser/newsletter/address', { address, reason });
      setAddress('');
      setReason('');
      setTest(null);
    });
  };
  return (
    <section className="card organiser-section" aria-labelledby="nl-address">
      <h2 id="nl-address">Mailing list address</h2>
      <p>
        The newsletter goes to this one address, the club's mailing list, every Monday at 07:00 UTC. No member's own address is used.
        {o.address.set ? ` Now: ${o.address.masked}.` : ' None is set, so nothing is sent.'}
      </p>
      <ErrorSummary message={error} />
      <form onSubmit={save} noValidate className="form">
        <Field label="List address" name="address" type="email" autoComplete="off" value={address} onChange={(e) => setAddress(e.target.value)} />
        <Field
          label="Reason (for the audit trail)"
          name="reason"
          autoComplete="off"
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <button type="submit" className="btn btn--primary" disabled={busy}>
          Save
        </button>
      </form>
      {o.address.set && (
        <div className="row">
          <ConfirmDialog
            label="Remove"
            title="Remove the list address?"
            small
            onConfirm={async ({ reason: r }) => {
              await api.post('/organiser/newsletter/address/remove', { reason: r });
              setTest(null);
              onChange();
            }}
          >
            <p>No newsletter is sent until an address is set again.</p>
          </ConfirmDialog>
          {o.email.available && (
            <button
              type="button"
              className="btn btn--small"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  setTest(await api.post<SendStatus>('/organiser/newsletter/test', {}));
                })
              }
            >
              Send test
            </button>
          )}
        </div>
      )}
      <TestResult r={test} guide={guide} />
    </section>
  );
}

function QuietWeeks({ o, onChange }: { o: NewsletterOverview; onChange: () => void }) {
  const [quiet, setQuiet] = useState(o.quiet);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);
    try {
      await api.post('/organiser/newsletter/settings', { quiet, reason });
      setReason('');
      setSaved(true);
      onChange();
    } catch (err) {
      setError(api.errorText(err));
    }
  };
  return (
    <section className="card organiser-section" aria-labelledby="nl-quiet">
      <h2 id="nl-quiet">Quiet weeks</h2>
      <ErrorSummary message={error} />
      <form onSubmit={(e) => void save(e)} noValidate className="form">
        <fieldset className="choices">
          <legend>When nobody uploaded all week</legend>
          <label className="check">
            <input type="radio" name="quiet" value="skip" checked={quiet === 'skip'} onChange={() => setQuiet('skip')} /> Send nothing
          </label>
          <label className="check">
            <input type="radio" name="quiet" value="short" checked={quiet === 'short'} onChange={() => setQuiet('short')} /> Send a short issue (what's coming
            up and the leaderboards)
          </label>
        </fieldset>
        <Field
          label="Reason (for the audit trail)"
          name="quiet-reason"
          autoComplete="off"
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <button type="submit" className="btn">
          Save
        </button>
      </form>
      {saved && <p role="status">Saved.</p>}
    </section>
  );
}

function Note({ o, onChange }: { o: NewsletterOverview; onChange: () => void }) {
  const [text, setText] = useState(o.note?.week === o.noteWeek ? o.note.text : '');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);
    try {
      await api.post('/organiser/newsletter/note', { text, reason });
      setReason('');
      setSaved(true);
      onChange();
    } catch (err) {
      setError(api.errorText(err));
    }
  };
  return (
    <section className="card organiser-section" aria-labelledby="nl-note">
      <h2 id="nl-note">Note for this week's issue</h2>
      <ErrorSummary message={error} />
      <form onSubmit={(e) => void save(e)} noValidate className="form">
        <div className="field">
          <label htmlFor="nl-note-text">Note ({o.noteWeek})</label>
          <p className="field__hint" id="nl-note-hint">
            It appears at the top of the next issue only. Leave it empty to have none.
          </p>
          <textarea
            id="nl-note-text"
            rows={4}
            maxLength={NOTE_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-describedby="nl-note-hint nl-note-count"
          />
          <p className="field__hint" id="nl-note-count" aria-live="polite">
            {text.length.toLocaleString('en-GB')} of {NOTE_MAX.toLocaleString('en-GB')} characters
          </p>
        </div>
        <Field
          label="Reason (for the audit trail)"
          name="note-reason"
          autoComplete="off"
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <button type="submit" className="btn">
          Save note
        </button>
      </form>
      {saved && <p role="status">Saved. The preview below shows it.</p>}
    </section>
  );
}

function ThisWeek({ o, onChange, version }: { o: NewsletterOverview; onChange: () => void; version: number }) {
  const i = o.issue;
  const [copy, setCopy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const canAct = !!i && (i.state === 'prepared' || i.state === 'held');
  const previewUrl = i ? `/api/v1/organiser/newsletter/preview?week=${encodeURIComponent(i.week)}&v=${version}` : null;
  useEffect(() => {
    setText(null);
  }, [version]);
  const loadText = () => {
    if (!i || text !== null) return;
    fetch(`/api/v1/organiser/newsletter/preview?week=${encodeURIComponent(i.week)}&format=text`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then(setText, () => setText('The plain text could not be loaded.'));
  };
  const sendCopy = async () => {
    setError(null);
    setCopy(null);
    try {
      const r = await api.post<SendStatus>('/organiser/newsletter/copy', { week: i!.week });
      setCopy(r.status === 'ok' ? 'A copy is on its way to your own address.' : `Sending the copy failed${r.code ? ` (${r.code})` : ''}.`);
    } catch (e) {
      setError(api.errorText(e));
    }
  };
  return (
    <section className="card organiser-section" aria-labelledby="nl-issue">
      <h2 id="nl-issue">This week's issue</h2>
      <p role="status">{stateLine(o)}</p>
      {i?.gatheredAt && (i.state === 'prepared' || i.state === 'held') && (
        <p>Gathered {longUtc(i.gatheredAt)}. Uploads since then are added at 07:00 on Monday, before it's sent.</p>
      )}
      {!i && <p>The issue is gathered on Sunday at 20:00 UTC; the preview appears here then.</p>}
      <ErrorSummary message={error} />
      {canAct && (
        <div className="row">
          {i.state === 'prepared' ? (
            <ConfirmDialog
              label="Hold"
              title="Hold this week's issue?"
              small
              onConfirm={async ({ reason }) => {
                await api.post('/organiser/newsletter/hold', { week: i.week, reason });
                onChange();
              }}
            >
              <p>A held issue isn't sent on Monday. Release it, or send it now, when it's ready.</p>
            </ConfirmDialog>
          ) : (
            <ConfirmDialog
              label="Release"
              title="Release this week's issue?"
              small
              onConfirm={async ({ reason }) => {
                await api.post('/organiser/newsletter/release', { week: i.week, reason });
                onChange();
              }}
            >
              <p>It goes out at the usual time.</p>
            </ConfirmDialog>
          )}
          {o.email.available && (
            <button type="button" className="btn btn--small" onClick={() => void sendCopy()}>
              Send me a copy
            </button>
          )}
          {o.email.available && o.address.set && (
            <ConfirmDialog
              label="Send now"
              title="Send this week's issue now?"
              small
              onConfirm={async ({ reason }) => {
                await api.post('/organiser/newsletter/send', { week: i.week, reason, confirm: true });
                onChange();
              }}
            >
              <p>It goes to the club's mailing list straight away, and isn't sent again on Monday.</p>
            </ConfirmDialog>
          )}
        </div>
      )}
      {copy && <p role="status">{copy}</p>}
      {previewUrl && i?.subject && (
        <>
          <p>
            Subject: <strong>{i.subject}</strong>
          </p>
          <iframe className="newsletter-preview" sandbox="" src={previewUrl} title="Preview of this week's newsletter" />
          <details className="newsletter-text" onToggle={(e) => (e.currentTarget.open ? loadText() : undefined)}>
            <summary>Plain text</summary>
            {text === null ? <p role="status">Loading…</p> : <pre>{text}</pre>}
          </details>
        </>
      )}
    </section>
  );
}

export default function Newsletter() {
  const redirecting = useRequireSignIn();
  const [o, setO] = useState<NewsletterOverview | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'none' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const load = useCallback(() => {
    api.get<NewsletterOverview>('/organiser/newsletter').then(
      (r) => {
        setO(r);
        setState('ok');
        setVersion((v) => v + 1);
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
  return (
    <>
      <PageBanner pill="Organisers" title="Weekly newsletter" subtitle="A round-up for the club's mailing list, every Monday" art="book" />
      <div className="organiser-page">
        <p>
          <Link to="/organiser">Back to the organiser page</Link>
        </p>
        {state === 'loading' && <p role="status">Loading…</p>}
        {state === 'none' && <Notice tone="warn">This page is for the club's organisers.</Notice>}
        {state === 'error' && <ErrorSummary message={error} />}
        {o && state === 'ok' && (
          <>
            {!o.email.available && <Notice tone="warn">Email isn't set up on this site, so the newsletter can't be sent.</Notice>}
            <Address key={`a${o.address.masked ?? ''}`} o={o} onChange={load} />
            <QuietWeeks o={o} onChange={load} />
            <Note key={`n${o.noteWeek}`} o={o} onChange={load} />
            <ThisWeek o={o} onChange={load} version={version} />
          </>
        )}
      </div>
    </>
  );
}
