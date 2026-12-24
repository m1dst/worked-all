/**
 * Your account (004 US1, US5, US7; contracts/pages.md): profile, other callsigns, entries, signed-in
 * devices, replacing the key, downloading your data and deleting the account. Every hook runs before
 * any conditional return (research R13).
 */
import { Fragment, lazy, useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ApiClientError, KeyDialog, Link, useRouter } from '@sdarc/radio-kit/web';
import { YourCertificates } from './Certificate.js';
import { LazyRoute } from '../frame/LazyBoundary.js';
import { ErrorSummary, Field, Notice } from '../frame/forms.js';
import { Tick } from '../frame/Tick.js';
import { ColumnHeader } from '../frame/InfoTip.js';
import { useApp } from '../lib/app-state.js';
import { useRequireSignIn } from '../lib/require-sign-in.js';
import { api, formatUtc, keyStore, type PublicPrincipal } from '../lib/site.js';
import { keyDownload } from './keys.js';
import { YourPhoto, type AvatarStateView } from '../avatar/YourPhoto.js';
import { YearOnTheAirChoice, type WrappedChoice } from '../wrapped/Choice.js';
import { adoptDeviceKeys, forgetQrzKeys } from '../upload/qrz/device-keys.js';

// 032: its own chunk, so the main bundle stays under budget (the Account page is in it).
const QrzLogbooks = lazy(() => import('../upload/qrz/QrzLogbooks.js').then((m) => ({ default: m.QrzLogbooks })));
// 035: the same for the ADIF download (its runner and radio-kit's writer load only on click).
const ContactDownload = lazy(() => import('../download/ContactDownload.js').then((m) => ({ default: m.ContactDownload })));

interface Me {
  principal: PublicPrincipal;
  registeredAt: string;
  aliases: { callsign: string; status: string }[];
  aliasRequests: { id: number; callsign: string; status: string; requestedAt: string; decidedAt?: string; reason?: string }[];
  entries: {
    contestId: string;
    title: string;
    status: string;
    group: string | null;
    declarations: Record<string, string>;
    enteredAt: string;
    firstUploadAt: string | null;
  }[];
  sessions: { current: boolean; createdAt: string; lastSeenAt: string; expiresAt: string }[];
  avatar?: AvatarStateView;
  /** 029: who sees their Year on the Air, and the years they have. */
  wrapped?: { choice: WrappedChoice; years: number[] };
  /** 035: whether organisers have contact downloads switched on. */
  contactDownloads?: 'on' | 'off';
  /** 040: when the entrant may change their main callsign again, or null if they may now. */
  switchAllowedAt?: string | null;
  /** 040 (R8): an organiser changed the main callsign; shown until dismissed. */
  notice?: { kind: 'primary-switched'; from: string; to: string; reason: string; at: number } | null;
  /** 040 (research R10): the callsign the account registered with; QRZ keys on the device use it. */
  fingerprintCallsign?: string | null;
}

const ENTRY_STATUS: Record<string, string> = { active: 'Entered ✓', incomplete: 'Not complete', withdrawn: 'Withdrawn' };
const REQUEST_STATUS: Record<string, string> = {
  requested: 'Waiting for the organiser',
  approved: 'Approved',
  rejected: 'Not approved',
  withdrawn: 'Withdrawn',
  revoked: 'Removed',
};

function DeleteAccount({ callsign, onDeleted }: { callsign: string; onDeleted: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const open = () => {
    setTyped('');
    setError(null);
    const d = ref.current;
    if (d && typeof d.showModal === 'function') d.showModal();
    else d?.setAttribute('open', '');
  };
  const close = () => {
    ref.current?.close?.();
    ref.current?.removeAttribute('open');
    opener.current?.focus();
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (typed.trim().toUpperCase() !== callsign) {
      setError(`Type ${callsign} to confirm.`);
      return;
    }
    setBusy(true);
    try {
      await api.post('/me/delete', { confirmCallsign: typed.trim() });
      keyStore.forget();
      forgetQrzKeys();
      close();
      onDeleted();
    } catch (err) {
      setError(api.errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button ref={opener} type="button" className="btn btn--danger" onClick={open}>
        Delete my account
      </button>
      <dialog ref={ref} className="dialog" aria-labelledby={`${id}-t`}>
        <form onSubmit={submit} noValidate>
          <h2 id={`${id}-t`} className="h3">
            Delete your account?
          </h2>
          <p>
            Your access key, recovery codes and sessions are removed, and you are withdrawn from contests that haven't finished. Results of finished contests
            stay as published. Your callsign stays reserved: only the organiser can restore the account.
          </p>
          <Field
            label={`Type ${callsign} to confirm`}
            name="confirm"
            autoComplete="off"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            error={error}
          />
          <div className="row">
            <button type="submit" className="btn btn--danger" disabled={busy}>
              Delete my account
            </button>
            <button type="button" className="btn" onClick={close}>
              Keep my account
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}

/**
 * 040: make an approved callsign the main one (contracts/api.md). The confirmation says what
 * changes and what doesn't; the server enforces the once-a-day limit and answers SWITCH_TOO_SOON.
 */
function MakeMain({
  from,
  to,
  disabled,
  onSwitched,
  onTooSoon,
  onError,
}: {
  from: string;
  to: string;
  disabled: boolean;
  onSwitched: (r: { callsign: string; aliases: string[] }) => void;
  onTooSoon: (allowedAt: string) => void;
  onError: (message: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [busy, setBusy] = useState(false);
  const open = () => {
    const d = ref.current;
    if (d && typeof d.showModal === 'function') d.showModal();
    else d?.setAttribute('open', '');
  };
  const close = () => {
    ref.current?.close?.();
    ref.current?.removeAttribute('open');
    opener.current?.focus();
  };
  const confirm = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ callsign: string; aliases: string[] }>('/me/primary', { callsign: to });
      close();
      onSwitched(r);
    } catch (e) {
      close();
      if (e instanceof ApiClientError && e.code === 'SWITCH_TOO_SOON' && typeof e.details?.allowedAt === 'string') onTooSoon(e.details.allowedAt);
      else onError(api.errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button ref={opener} type="button" className="btn btn--small" onClick={open} disabled={disabled}>
        Make this my main callsign<span className="visually-hidden"> ({to})</span>
      </button>
      <dialog ref={ref} className="dialog" aria-labelledby={`${id}-t`}>
        <h2 id={`${id}-t`} className="h3">
          Make {to} your main callsign?
        </h2>
        <p>
          {to} will show instead of {from} on the boards, your entrant page and your account. {from} stays as one of your other callsigns and still signs you
          in, and its contacts still count.
        </p>
        <p>Published results keep the callsign they were published with. You can change your main callsign again after 24 hours.</p>
        <div className="row">
          <button type="button" className="btn btn--primary" onClick={() => void confirm()} disabled={busy}>
            Make {to} my main callsign
          </button>
          <button type="button" className="btn" onClick={close}>
            Cancel
          </button>
        </div>
      </dialog>
    </>
  );
}

export function Account() {
  const redirecting = useRequireSignIn();
  const { setPrincipal, refreshRoles } = useApp();
  const { navigate } = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [alias, setAlias] = useState('');
  const [aliasError, setAliasError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<{ principal: PublicPrincipal; accessKey: string } | null>(null);
  const [tooSoonUntil, setTooSoonUntil] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setMe(await api.get<Me>('/me'));
    } catch (e) {
      setError(api.errorText(e));
    }
  }, []);
  useEffect(() => {
    if (!redirecting) void load();
  }, [redirecting, load]);

  const signOut = async (all: boolean) => {
    try {
      await api.post('/auth/logout', { all });
      keyStore.forget();
      forgetQrzKeys();
      setPrincipal(null);
      navigate('/');
    } catch (e) {
      setError(api.errorText(e));
    }
  };
  const replaceKey = async () => {
    try {
      setNewKey(await api.post('/auth/rotate-key', {}));
    } catch (e) {
      setError(api.errorText(e));
    }
  };
  const requestAlias = async (e: FormEvent) => {
    e.preventDefault();
    setAliasError(null);
    if (!alias.trim()) {
      setAliasError('Enter the other callsign.');
      return;
    }
    try {
      await api.post('/me/aliases', { callsign: alias });
      setAlias('');
      setMessage('Your request has gone to the organiser.');
      await load();
    } catch (err) {
      setAliasError(api.errorText(err));
    }
  };
  const withdrawAlias = async (id: number) => {
    try {
      await api.post(`/me/aliases/${id}/withdraw`, {});
      await load();
    } catch (e) {
      setError(api.errorText(e));
    }
  };

  if (redirecting || !me)
    return (
      <>
        <h1 tabIndex={-1}>Your account</h1>
        <ErrorSummary message={error} />
        {!error && <p>Loading…</p>}
      </>
    );

  const pending = me.aliasRequests.filter((r) => r.status !== 'approved');
  const qrzOwner = me.fingerprintCallsign ?? me.principal.callsign;
  adoptDeviceKeys(qrzOwner, [me.principal.callsign, ...me.principal.aliases]);
  const switchAllowedAt = tooSoonUntil ?? me.switchAllowedAt ?? null;
  const dismissNotice = async () => {
    try {
      await api.post('/me/notices/dismiss', {});
      await load();
    } catch (e) {
      setError(api.errorText(e));
    }
  };
  const switched = async (r: { callsign: string; aliases: string[] }) => {
    setError(null);
    setPrincipal({ ...me.principal, callsign: r.callsign, aliases: r.aliases });
    setMessage(`Your main callsign is now ${r.callsign}.`);
    await load();
  };
  return (
    <>
      <h1 tabIndex={-1}>Your account</h1>
      <ErrorSummary message={error} />
      {message && <Notice tone="ok">{message}</Notice>}
      {me.notice && (
        <Notice tone="warn">
          <span>
            An organiser changed your main callsign from {me.notice.from} to {me.notice.to}: {me.notice.reason}. Sign in with either.
          </span>{' '}
          <button type="button" className="btn btn--small" onClick={() => void dismissNotice()}>
            Dismiss
          </button>
        </Notice>
      )}

      <section aria-labelledby="acc-profile">
        <h2 id="acc-profile">{me.principal.callsign}</h2>
        <dl className="facts">
          <dt>Registered</dt>
          <dd>{formatUtc(me.registeredAt)}</dd>
          <dt>Account</dt>
          <dd>{me.principal.status === 'active' ? 'Active' : 'Suspended: please contact the organiser'}</dd>
        </dl>
      </section>

      <YourPhoto
        callsign={me.principal.callsign}
        state={me.avatar ?? { approved: null, waiting: null, notice: null }}
        onChanged={async () => {
          await load();
          void refreshRoles();
        }}
      />

      <section aria-labelledby="acc-aliases">
        <h2 id="acc-aliases">Your other callsigns</h2>
        <p>If you've changed callsign (M7ABC to M0ABC, say) or hold another one you operate alone, the organiser can link it so its contacts count for you.</p>
        {me.aliases.filter((a) => a.status === 'approved').length > 0 ? (
          <ul className="callsign-list">
            {me.aliases
              .filter((a) => a.status === 'approved')
              .map((a) => (
                <li key={a.callsign}>
                  <strong>{a.callsign}</strong>
                  <span className="with-tick">
                    <Tick />
                    linked
                  </span>
                  <MakeMain
                    from={me.principal.callsign}
                    to={a.callsign}
                    disabled={switchAllowedAt !== null}
                    onSwitched={(r) => void switched(r)}
                    onTooSoon={setTooSoonUntil}
                    onError={setError}
                  />
                </li>
              ))}
          </ul>
        ) : (
          <p>No other callsigns are linked.</p>
        )}
        {switchAllowedAt !== null && me.aliases.some((a) => a.status === 'approved') && (
          <p className="muted">You can change your main callsign again at {formatUtc(switchAllowedAt)}.</p>
        )}
        {pending.length > 0 && (
          <ul className="callsign-list">
            {pending.map((r) => (
              <li key={r.id}>
                {r.callsign}:{' '}
                {r.status === 'approved' ? (
                  <span className="with-tick">
                    <Tick />
                    Approved
                  </span>
                ) : (
                  (REQUEST_STATUS[r.status] ?? r.status)
                )}
                {r.reason ? ` (${r.reason})` : ''}{' '}
                {r.status === 'requested' && (
                  <button type="button" className="btn btn--small" onClick={() => void withdrawAlias(r.id)}>
                    Withdraw request for {r.callsign}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={requestAlias} noValidate className="form form--inline">
          <Field
            label="Ask to link another callsign"
            name="alias"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            error={aliasError}
          />
          <button type="submit" className="btn">
            Send request
          </button>
        </form>
      </section>

      <LazyRoute fallback={null}>
        <QrzLogbooks owner={qrzOwner} />
      </LazyRoute>

      <section aria-labelledby="acc-entries">
        <h2 id="acc-entries">Your entries</h2>
        {me.entries.length === 0 ? (
          <p>
            You haven't entered a contest yet. <Link to="/">See the contests</Link>.
          </p>
        ) : (
          <ul className="cards account-entries">
            {me.entries.map((e) => (
              <li key={e.contestId} className="card">
                <h3>{e.title}</h3>
                <dl className="facts">
                  <dt>Entry</dt>
                  <dd>{ENTRY_STATUS[e.status] ?? e.status}</dd>
                  {e.group && (
                    <>
                      <dt>Club</dt>
                      <dd>{e.group}</dd>
                    </>
                  )}
                  {Object.entries(e.declarations).map(([k, v]) => (
                    <Fragment key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </Fragment>
                  ))}
                  {e.firstUploadAt && (
                    <>
                      <dt>First upload</dt>
                      <dd>{formatUtc(e.firstUploadAt)}</dd>
                    </>
                  )}
                </dl>
                {/* Short visible link text, one link a line; the contest name completes each link's name for screen readers. */}
                <ul className="entry-links">
                  <li>
                    <Link to={`/contests/${encodeURIComponent(e.contestId)}/enter`}>
                      Manage your entry <span className="visually-hidden">in {e.title}</span>
                    </Link>
                  </li>
                  {e.status === 'active' && (
                    <li>
                      <Link to={`/contests/${encodeURIComponent(e.contestId)}/entrants/${encodeURIComponent(me.principal.callsign)}`}>
                        Your progress <span className="visually-hidden">in {e.title}</span>
                      </Link>
                    </li>
                  )}
                  {e.firstUploadAt && (
                    <li>
                      <Link to={`/contests/${encodeURIComponent(e.contestId)}/my-contacts`}>
                        Your contacts <span className="visually-hidden">in {e.title}</span>
                      </Link>
                    </li>
                  )}
                </ul>
                {e.status === 'active' && <YourCertificates contestId={e.contestId} title={e.title} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Uploads />

      <YearOnTheAirChoice callsign={me.principal.callsign} wrapped={me.wrapped ?? { choice: 'public', years: [] }} />

      <section aria-labelledby="acc-sessions">
        <h2 id="acc-sessions">Where you're signed in</h2>
        <ul>
          {me.sessions.map((s, i) => (
            <li key={i}>
              {s.current ? 'This device' : 'Another device'}: signed in {formatUtc(s.createdAt)}, last used {formatUtc(s.lastSeenAt)}
            </li>
          ))}
        </ul>
        <div className="row">
          <button type="button" className="btn" onClick={() => void signOut(false)}>
            Sign out
          </button>
          <button type="button" className="btn" onClick={() => void signOut(true)}>
            Sign out everywhere
          </button>
        </div>
      </section>

      <section aria-labelledby="acc-key">
        <h2 id="acc-key">Your access key</h2>
        <p>Replacing your key stops the old one working at once and signs you out everywhere else.</p>
        <button type="button" className="btn" onClick={() => void replaceKey()}>
          Replace my access key
        </button>
      </section>

      <section aria-labelledby="acc-data">
        <h2 id="acc-data">Your data</h2>
        <p>Download everything the site holds about you: your callsign, linked callsigns, entries and choices, and when you signed in.</p>
        <a className="btn" href="/api/v1/me/export" download>
          Download my data
        </a>
        <LazyRoute fallback={null}>
          <ContactDownload state={me.contactDownloads ?? 'on'} />
        </LazyRoute>
      </section>

      <section aria-labelledby="acc-delete">
        <h2 id="acc-delete">Delete your account</h2>
        <DeleteAccount
          callsign={me.principal.callsign}
          onDeleted={() => {
            setPrincipal(null);
            navigate('/');
          }}
        />
      </section>

      {newKey && (
        <KeyDialog
          title="Your new access key"
          callsign={newKey.principal.callsign}
          accessKey={newKey.accessKey}
          store={keyStore}
          download={keyDownload(newKey.principal.callsign)}
          passwordManager
          onConfirm={() => {
            setNewKey(null);
            setMessage('Your new key is in use. Other devices have been signed out.');
          }}
        />
      )}
    </>
  );
}

interface ImportRow {
  id: string;
  mode: 'merge' | 'replace';
  status: 'receiving' | 'completed';
  source: string | null;
  recordsReceived: number;
  recordsAccepted: number;
  recordsDuplicate: number;
  recordsRejected: number;
  recordsRemoved: number;
  scopes: string[];
  createdAt: string;
}

/** The last 25 uploads (005 US5, FR-024). */
function Uploads() {
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api.get<{ imports: ImportRow[] }>('/me/imports').then(
      (r) => setRows(r.imports),
      () => setFailed(true),
    );
  }, []);
  return (
    <section aria-labelledby="acc-uploads">
      <h2 id="acc-uploads">Your uploads</h2>
      {failed && <p>Your uploads couldn't be loaded just now.</p>}
      {rows && rows.length === 0 && (
        <p>
          You haven't uploaded a log yet. <Link to="/upload">Upload a log</Link>.
        </p>
      )}
      {rows && rows.length > 0 && (
        <div className="table-wrap" role="region" aria-label="Your uploads" tabIndex={0}>
          <table className="table">
            <caption className="visually-hidden">Your last {rows.length} uploads</caption>
            <thead>
              <tr>
                <ColumnHeader label="When (UTC)" info="When you sent the log, in UTC." />
                <ColumnHeader
                  label="How"
                  info="Added: the contacts were added to the ones you already had. Replace: the log replaced your earlier contacts in the contests named. Added by hand: contacts you typed in on the site."
                />
                <ColumnHeader label="Received" info="How many contacts were in the log you sent." />
                <ColumnHeader label="New" info="Contacts the site didn’t have from you before. These are stored and scored." />
                <ColumnHeader label="Already held" info="Contacts you’d sent before. Each is kept once, so these change nothing." />
                <ColumnHeader
                  label="Refused"
                  info="Contacts the site couldn’t use, for example a record that couldn’t be read or a contact with a missing time, band or callsign."
                />
                <ColumnHeader label="Removed" info="Contacts from your earlier uploads that a Replace upload took away." />
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id}>
                  <td>{formatUtc(u.createdAt)}</td>
                  <td>
                    {u.source === 'hand' ? 'Added by hand' : u.mode === 'replace' ? `Replace (${u.scopes.join(', ')})` : 'Added'}
                    {u.status === 'receiving' && ' (not finished)'}
                  </td>
                  <td>{u.recordsReceived}</td>
                  <td>{u.recordsAccepted}</td>
                  <td>{u.recordsDuplicate}</td>
                  <td>{u.recordsRejected}</td>
                  <td>{u.recordsRemoved}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
