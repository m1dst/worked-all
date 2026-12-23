/**
 * 024 `/organiser` (contracts/ui.md): what an organiser does in the site. Waiting items, alias
 * requests, photos waiting (027), held members syncs, recovery codes, contests, organisers, notices and their own email.
 * Everything goes through the same services as the command line; anything the site can't do shows
 * the command instead. Anyone who isn't an organiser gets "not available" (the API answers 404).
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, Link } from '@sdarc/radio-kit/web';
import { ErrorSummary, Field, Notice } from '../frame/forms.js';
import { Explained } from '../frame/InfoTip.js';
import { PageBanner } from '../frame/PageBanner.js';
import { useApp } from '../lib/app-state.js';
import { useRequireSignIn } from '../lib/require-sign-in.js';
import { api, formatUtc } from '../lib/site.js';
import { ConfirmDialog } from '../organiser/ConfirmDialog.js';
import { AvatarReview } from '../organiser/AvatarReview.js';
import { NewsletterSection } from '../organiser/NewsletterSection.js';
import { ContactDownloadsSection, type ContactDownloadsView } from '../organiser/ContactDownloadsSection.js';

export interface WaitingItem {
  code: string;
  text: string;
  command: string;
  site: string | null;
  count: number;
}

interface Overview {
  waiting: WaitingItem[];
  notices: { at: number; kind: string; text: string }[];
  organisers: { callsign: string; grantedAt: number; grantedBy: string; email: string | null; you: boolean }[];
  you: { callsign: string; email: string | null; emailStatus: 'ok' | 'unverified' | 'failed' | null };
  email: { available: boolean };
  contests: { id: string; title: string; status: string; next: { to: string; dueAt: string; overdue: boolean } | null }[];
  /** 035: the contact-download switch and today's use (absent from an older Worker). */
  contactDownloads?: ContactDownloadsView;
}

interface AliasRequest {
  id: number;
  callsign: string;
  alias: string;
  requestedAt: number;
}

interface HeldRun {
  runId: number;
  list: string;
  startedAt: number;
  reason: string | null;
  adds: string[];
  removes: string[];
}

const anchor = (site: string | null) => (site?.startsWith('/organiser#') ? site.slice('/organiser'.length) : site);

function Waiting({ items }: { items: WaitingItem[] }) {
  return (
    <section className="card organiser-section" aria-labelledby="org-waiting">
      <h2 id="org-waiting">Waiting</h2>
      {items.length === 0 ? (
        <p>Nothing needs an organiser.</p>
      ) : (
        <>
          {items.some((i) => !i.site) && (
            <p className="muted">
              Items with a command need the club's Cloudflare account or a computer (backups, the country file, scheduled jobs), so they're done on the command
              line.
            </p>
          )}
          <ul className="organiser-waiting">
            {items.map((i) => (
              <li key={i.code}>
                {i.site ? (
                  <a href={anchor(i.site) ?? undefined}>{i.text}</a>
                ) : (
                  <>
                    <span>{i.text}</span>
                    {i.command && <code className="organiser-command">{i.command}</code>}
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function AliasRequests({ onChange }: { onChange: () => void }) {
  const [rows, setRows] = useState<AliasRequest[] | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const load = useCallback(() => {
    api.get<{ requests: AliasRequest[] }>('/organiser/aliases').then(
      (r) => setRows(r.requests),
      () => setRows([]),
    );
  }, []);
  useEffect(load, [load]);
  const decide =
    (r: AliasRequest, approve: boolean) =>
    async ({ reason }: { reason: string }) => {
      await api.post(`/organiser/aliases/${r.id}/${approve ? 'approve' : 'reject'}`, { reason });
      setDone(`${r.alias} ${approve ? 'is now linked to' : 'was refused for'} ${r.callsign}.`);
      load();
      onChange();
    };
  return (
    <section className="card organiser-section" aria-labelledby="org-aliases" id="aliases">
      <h2 id="org-aliases">
        <Explained
          label="About aliases"
          info={<>An alias is another callsign an entrant also operates. Once approved, contacts logged under it count for them.</>}
        >
          Alias requests
        </Explained>
      </h2>
      {done && <Notice tone="ok">{done}</Notice>}
      {!rows ? (
        <p role="status">Loading…</p>
      ) : rows.length === 0 ? (
        <p>No alias requests are waiting.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Entrant</th>
                <th scope="col">Asks to link</th>
                <th scope="col">Asked</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.callsign}</td>
                  <td>{r.alias}</td>
                  <td>{formatUtc(r.requestedAt)}</td>
                  <td className="organiser-actions">
                    <ConfirmDialog
                      label={`Approve ${r.alias}`}
                      confirmLabel="Approve"
                      title={`Link ${r.alias} to ${r.callsign}?`}
                      small
                      onConfirm={decide(r, true)}
                    >
                      <p>
                        Contacts logged as {r.alias} will count for {r.callsign}, and their entries are re-scored.
                      </p>
                    </ConfirmDialog>
                    <ConfirmDialog
                      label={`Reject ${r.alias}`}
                      confirmLabel="Reject"
                      title={`Refuse ${r.alias} for ${r.callsign}?`}
                      small
                      onConfirm={decide(r, false)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function HeldSyncs({ onChange }: { onChange: () => void }) {
  const [runs, setRuns] = useState<HeldRun[] | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const load = useCallback(() => {
    api.get<{ runs: HeldRun[] }>('/organiser/members/held').then(
      (r) => setRuns(r.runs),
      () => setRuns([]),
    );
  }, []);
  useEffect(load, [load]);
  const decide =
    (r: HeldRun, confirm: boolean) =>
    async ({ reason }: { reason: string }) => {
      await api.post(`/organiser/members/${r.runId}/${confirm ? 'confirm' : 'reject'}`, { reason });
      setDone(confirm ? `Sync ${r.runId} is applied.` : `Sync ${r.runId} was set aside; the list is unchanged.`);
      load();
      onChange();
    };
  return (
    <section className="card organiser-section" aria-labelledby="org-members" id="members">
      <h2 id="org-members">
        <Explained
          label="Why a sync is held"
          info={
            <>
              The daily sync from the membership sheet stops when it would remove more than a fifth of the list, in case the sheet was half-edited. Check the
              removals before confirming.
            </>
          }
        >
          Members syncs on hold
        </Explained>
      </h2>
      {done && <Notice tone="ok">{done}</Notice>}
      {!runs ? (
        <p role="status">Loading…</p>
      ) : runs.length === 0 ? (
        <p>No sync is on hold.</p>
      ) : (
        runs.map((r) => (
          <div key={r.runId} className="organiser-run">
            <p>
              Sync {r.runId} ({formatUtc(r.startedAt)}) would add {r.adds.length} and remove {r.removes.length} on the {r.list} list.
            </p>
            {r.removes.length > 0 && (
              <details>
                <summary>Would remove ({r.removes.length})</summary>
                <p className="organiser-calls">{r.removes.join(', ')}</p>
              </details>
            )}
            {r.adds.length > 0 && (
              <details>
                <summary>Would add ({r.adds.length})</summary>
                <p className="organiser-calls">{r.adds.join(', ')}</p>
              </details>
            )}
            <div className="row">
              <ConfirmDialog label={`Confirm sync ${r.runId}`} confirmLabel="Apply it" title={`Apply sync ${r.runId}?`} onConfirm={decide(r, true)}>
                <p>
                  {r.removes.length} callsigns leave the {r.list} list from now; their past membership stays on record.
                </p>
              </ConfirmDialog>
              <ConfirmDialog label={`Reject sync ${r.runId}`} confirmLabel="Set it aside" title={`Set sync ${r.runId} aside?`} onConfirm={decide(r, false)}>
                <p>Nothing on the list changes. Tomorrow's sync plans again from the sheet.</p>
              </ConfirmDialog>
            </div>
          </div>
        ))
      )}
    </section>
  );
}

function Recovery() {
  const [callsign, setCallsign] = useState('');
  const [issued, setIssued] = useState<{ callsign: string; code: string; expiresAt: number; restored: boolean } | null>(null);
  return (
    <section className="card organiser-section organiser-section--half" aria-labelledby="org-recovery" id="recovery">
      <h2 id="org-recovery">
        <Explained
          label="About recovery codes"
          info={
            <>
              For an entrant who has lost their access key. Check it's really them by the club's usual means first. The code works once, for 72 hours, and ends
              their sessions.
            </>
          }
        >
          Recovery code
        </Explained>
      </h2>
      {issued ? (
        <div className="organiser-code" role="status">
          {issued.restored && <p>{issued.callsign} was deleted and is restored.</p>}
          <p>
            Recovery code for {issued.callsign} (shown once; valid until {formatUtc(issued.expiresAt)}):
          </p>
          <p className="organiser-code__value">
            <code>{issued.code}</code>
          </p>
          <p>Give it to {issued.callsign} by the club's usual means. They redeem it at /recover with their callsign.</p>
          <button type="button" className="btn btn--small" onClick={() => void navigator.clipboard?.writeText(issued.code)}>
            Copy the code
          </button>{' '}
          <button type="button" className="btn btn--small" onClick={() => setIssued(null)}>
            Done
          </button>
        </div>
      ) : (
        <div className="form form--inline">
          <Field
            label="Callsign"
            name="recovery-callsign"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={callsign}
            onChange={(e) => setCallsign(e.target.value)}
          />
          <ConfirmDialog
            label="Issue a recovery code"
            confirmLabel="Issue the code"
            title={`Issue a recovery code for ${callsign.trim().toUpperCase() || 'this callsign'}?`}
            disabled={!callsign.trim()}
            onConfirm={async ({ reason }) => setIssued(await api.post('/organiser/recovery', { callsign: callsign.trim(), reason }))}
          >
            <p>Any earlier unused code is cancelled, and every session of the account ends.</p>
          </ConfirmDialog>
        </div>
      )}
    </section>
  );
}

function Contests({ contests }: { contests: Overview['contests'] }) {
  return (
    <section className="card organiser-section" aria-labelledby="org-contests" id="contests">
      <h2 id="org-contests">Contests</h2>
      <p>
        <Link to="/organiser/contests/new" className="btn">
          New contest
        </Link>
      </p>
      {contests.length === 0 ? (
        <p>No contests are registered.</p>
      ) : (
        <ul className="organiser-list">
          {contests.map((c) => (
            <li key={c.id}>
              <Link to={`/organiser/contests/${c.id}`}>{c.title}</Link> <span className="muted">({c.id})</span>: {c.status}
              {c.next ? `; ${c.next.overdue ? 'overdue: ' : 'next: '}${c.next.to} ${formatUtc(c.next.dueAt)}` : ''}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Organisers({ o, onChange }: { o: Overview; onChange: () => void }) {
  const [callsign, setCallsign] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const call = callsign.trim().toUpperCase();
  const last = o.organisers.length <= 1;
  return (
    <section className="card organiser-section" aria-labelledby="org-organisers" id="organisers">
      <h2 id="org-organisers">Organisers</h2>
      {done && <Notice tone="ok">{done}</Notice>}
      <ul className="organiser-people">
        {o.organisers.map((r) => (
          <li key={r.callsign}>
            <div>
              <strong>{r.callsign}</strong>
              {r.you && <span className="organiser-you"> (you)</span>}
              <span className="organiser-people__meta">
                Organiser since {formatUtc(r.grantedAt)}
                {r.email ? (
                  <>
                    {' '}
                    · <span className="organiser-email">{r.email}</span>
                  </>
                ) : (
                  ''
                )}
              </span>
            </div>
            <ConfirmDialog
              label={`Remove ${r.callsign}`}
              confirmLabel="Remove"
              title={r.you ? 'Step down as an organiser?' : `Remove ${r.callsign} as an organiser?`}
              typed={r.callsign}
              danger
              small
              disabled={last}
              onConfirm={async ({ reason, confirm }) => {
                await api.post(`/organiser/organisers/${encodeURIComponent(r.callsign)}/remove`, { reason, confirm });
                setDone(`${r.callsign} is no longer an organiser.`);
                onChange();
              }}
            >
              <p>Every organiser is told. Their stored email address is deleted.</p>
            </ConfirmDialog>
          </li>
        ))}
      </ul>
      {last && <p className="muted">You're the only organiser, so the role can't be removed here. Make another organiser first.</p>}
      <div className="form form--inline">
        <Field
          label="Make an organiser (a registered callsign)"
          name="new-organiser"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={callsign}
          onChange={(e) => setCallsign(e.target.value)}
        />
        <ConfirmDialog
          label="Make an organiser"
          confirmLabel="Make organiser"
          title={`Make ${call || 'this callsign'} an organiser?`}
          typed={call || undefined}
          disabled={!call}
          onConfirm={async ({ reason, confirm }) => {
            await api.post('/organiser/organisers', { callsign: call, reason, confirm });
            setDone(`${call} is now an organiser.`);
            setCallsign('');
            onChange();
          }}
        >
          <p>They can approve requests, issue recovery codes, run contests and manage organisers. Every organiser is told.</p>
        </ConfirmDialog>
      </div>
    </section>
  );
}

/** A notice from the command line names its actor "organiser"; say where it came from instead. */
export const noticeText = (text: string) => text.replace(/ by organiser\.$/, ' from the command line.');

function Notices({ notices }: { notices: Overview['notices'] }) {
  return (
    <section className="card organiser-section" aria-labelledby="org-notices">
      <h2 id="org-notices">Notices</h2>
      {notices.length === 0 ? (
        <p>No notices in the last 60 days.</p>
      ) : (
        <ul className="organiser-notices">
          {notices.map((n, i) => (
            <li key={i}>
              <span className="organiser-notices__at">{formatUtc(n.at)}</span>
              <span>{noticeText(n.text)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const STATUS_TEXT = {
  ok: 'Emails reach this address.',
  unverified:
    "Cloudflare won't deliver to this address yet: the site's owner must verify it in the Cloudflare dashboard (Email Service, Destination addresses). Then send a test.",
  failed: 'The last email to this address failed. Send a test to try again.',
} as const;

function YourEmail({ o, onChange }: { o: Overview; onChange: () => void }) {
  const [email, setEmail] = useState(o.you.email ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
    void run(() => api.post('/organiser/me/email', { email }));
  };
  return (
    <section className="card organiser-section organiser-section--half" aria-labelledby="org-email" id="email">
      <h2 id="org-email">Your email</h2>
      <p>
        At most one email a day when something new needs an organiser, plus a note when the organiser list changes. Only organisers' addresses are stored;
        remove yours at any time.
      </p>
      {!o.email.available && (
        <Notice tone="warn">Email isn't set up for this site yet, so nothing is sent. The organiser guide explains how to set it up.</Notice>
      )}
      <ErrorSummary message={error} />
      {o.you.email && o.you.emailStatus && <p role="status">{STATUS_TEXT[o.you.emailStatus]}</p>}
      <form onSubmit={save} noValidate className="form form--inline">
        <Field label="Email address" name="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button type="submit" className="btn" disabled={busy}>
          {o.you.email ? 'Change' : 'Add'}
        </button>
      </form>
      {o.you.email && (
        <div className="row">
          {o.email.available && (
            <button type="button" className="btn btn--small" disabled={busy} onClick={() => void run(() => api.post('/organiser/me/email/test', {}))}>
              Send a test
            </button>
          )}
          <button
            type="button"
            className="btn btn--small"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await api.post('/organiser/me/email/remove', {});
                setEmail('');
              })
            }
          >
            Remove my address
          </button>
        </div>
      )}
    </section>
  );
}

export default function Organiser() {
  const redirecting = useRequireSignIn();
  const { refreshRoles } = useApp();
  const [o, setO] = useState<Overview | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'none' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api.get<Overview>('/organiser').then(
      (r) => {
        setO(r);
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
  const changed = () => {
    load();
    void refreshRoles();
  };
  if (redirecting) return null;
  return (
    <>
      <PageBanner title="Organisers" subtitle="Requests, contests and who runs the site" art="book" />
      <div className="organiser-page">
        {state === 'loading' && <p role="status">Loading…</p>}
        {state === 'none' && <Notice tone="warn">This page is for the club's organisers. If you should be one, ask an organiser to add you.</Notice>}
        {state === 'error' && <ErrorSummary message={error} />}
        {o && state === 'ok' && (
          <>
            <Waiting items={o.waiting} />
            <AliasRequests onChange={changed} />
            <AvatarReview onChange={changed} />
            <HeldSyncs onChange={changed} />
            <Contests contests={o.contests} />
            <section className="card organiser-section organiser-section--half organiser-activity" aria-labelledby="org-activity">
              <h2 id="org-activity">Activity</h2>
              <p>How the season is going, which schemes are popular and who has gone quiet.</p>
              <Link to="/organiser/activity" className="btn">
                See the activity
              </Link>
            </section>
            <section className="card organiser-section organiser-section--half" aria-labelledby="org-accounts">
              <h2 id="org-accounts">Accounts</h2>
              <p>Everyone who has registered, and suspending or deleting an account.</p>
              <Link to="/organiser/accounts" className="btn">
                Open accounts
              </Link>
            </section>
            <NewsletterSection />
            {o.contactDownloads && <ContactDownloadsSection view={o.contactDownloads} onChange={changed} />}
            <Organisers o={o} onChange={changed} />
            <Recovery />
            <YourEmail key={o.you.email ?? ''} o={o} onChange={changed} />
            <Notices notices={o.notices} />
          </>
        )}
      </div>
    </>
  );
}
