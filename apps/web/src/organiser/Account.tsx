/**
 * 038 `/organiser/accounts/:callsign` (contracts/ui.md "One account"; US2–US5): one account's
 * sign-in, aliases, entries, uploads and organiser-action history, and what this organiser may do
 * to it. The server says which actions are allowed and checks again on every write; refused
 * actions are explained in words, not shown as disabled buttons.
 */
import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, Link, useRouter } from '@sdarc/radio-kit/web';
import { ErrorSummary, Notice } from '../frame/forms.js';
import { PageBanner } from '../frame/PageBanner.js';
import { useRequireSignIn } from '../lib/require-sign-in.js';
import { api } from '../lib/site.js';
import { dayLabel, deleteAccount, fetchAccount, restoreAccount, STATUS_WORDS, suspendAccount, switchPrimary, type AccountDetail } from './accounts-api.js';
import { ConfirmDialog } from './ConfirmDialog.js';

const ACTION_WORDS: Record<string, string> = {
  'entrant.suspend': 'Suspended',
  'entrant.restore': 'Restored',
  'entrant.delete': 'Deleted',
  'recovery.issue': 'Recovery code issued',
  'organiser.grant': 'Made an organiser',
  'organiser.remove': 'Organiser role removed',
  'entrant.primary': 'Main callsign changed',
};

const byPhrase = (by: string) => (by === 'member' ? 'by the member' : by === 'command line' ? 'from the command line' : `by ${by}`);

const declarationsText = (d: Record<string, unknown>) =>
  Object.entries(d)
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(', ');

/** What a delete removes. Keep in step with apps/worker/src/entrants/deletion.ts (research R7). */
export const DELETION_REMOVES =
  'This removes their sign-in, uploaded contacts, photos, Bingo cards, Year on the Air, QRZ links and records, activity summary, aliases and alias requests, and any organiser role.';

const titles = (list: { title: string }[]) => list.map((c) => c.title).join(', ');

function DeleteText({ deletion }: { deletion: AccountDetail['deletion'] }) {
  return (
    <>
      <p>{DELETION_REMOVES}</p>
      {deletion.rescored.length > 0 && (
        <p>Their entries in these contests are withdrawn and the contests rescored without them: {titles(deletion.rescored)}.</p>
      )}
      {deletion.withdrawn.length > 0 && <p>Their entries in these contests that have not opened are withdrawn: {titles(deletion.withdrawn)}.</p>}
      {deletion.kept.length > 0 && <p>Final results stay as published: {titles(deletion.kept)}.</p>}
      <p>The callsign stays reserved. Only a recovery code can restore it.</p>
    </>
  );
}

function Actions({ view, onDone }: { view: AccountDetail; onDone: (message: string) => void }) {
  const a = view.account;
  if (a.status === 'deleted') {
    const d = view.history.find((h) => h.action === 'entrant.delete');
    return (
      <>
        <p>{d ? `Deleted on ${dayLabel(d.at)} ${byPhrase(d.by)}${d.reason ? `: ${d.reason}` : ''}.` : 'Deleted.'} The callsign stays reserved.</p>
        <p>
          <Link to="/organiser#recovery">Issue a recovery code to restore it</Link>
        </p>
      </>
    );
  }
  // Refused for who the account belongs to: explained in words, with where to go instead.
  if (a.you)
    return (
      <p>
        This is your account. To delete it, use <Link to="/account">your account page</Link>.
      </p>
    );
  const { suspend, restore, delete: del } = view.actions;
  const organiserNote = !del.allowed && del.why === 'target_organiser' && (
    <p>
      {a.callsign} is an organiser. Remove the organiser role first, on <Link to="/organiser#organisers">the organiser page</Link>.
    </p>
  );
  return (
    <>
      {organiserNote}
      <div className="row">
        {suspend.allowed && (
          <ConfirmDialog
            label="Suspend"
            title={`Suspend ${a.callsign}?`}
            onConfirm={async ({ reason }) => {
              await suspendAccount(a.callsign, reason);
              onDone(`${a.callsign}'s account is suspended.`);
            }}
          >
            <p>They'll be signed out everywhere and can't sign in, recover their account or upload until it's restored. Their standings don't change.</p>
          </ConfirmDialog>
        )}
        {restore.allowed && (
          <ConfirmDialog
            label="Restore"
            title={`Restore ${a.callsign}?`}
            onConfirm={async ({ reason }) => {
              await restoreAccount(a.callsign, reason);
              onDone(`${a.callsign}'s account is active again.`);
            }}
          >
            <p>They can sign in again with their existing key.</p>
          </ConfirmDialog>
        )}
        {del.allowed && (
          <ConfirmDialog
            label="Delete account"
            title={`Delete ${a.callsign}'s account?`}
            typed={a.callsign}
            danger
            onConfirm={async ({ reason, confirm }) => {
              await deleteAccount(a.callsign, { confirm, reason });
              onDone(`${a.callsign}'s account is deleted.`);
            }}
          >
            <DeleteText deletion={view.deletion} />
          </ConfirmDialog>
        )}
      </div>
    </>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section className="card organiser-section" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

export default function Account({ callsign }: { callsign: string }) {
  const redirecting = useRequireSignIn();
  const { search } = useRouter();
  const [view, setView] = useState<AccountDetail | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'none' | 'missing' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  const back = `/organiser/accounts${search.toString() ? `?${search.toString()}` : ''}`;

  const load = useCallback(() => {
    fetchAccount(callsign).then(
      (r) => {
        setView(r);
        setState('ok');
      },
      (e) => {
        setError(api.errorText(e));
        // A 404 is either "not an organiser" (no organiser data at all) or "no such account".
        if (e instanceof ApiClientError && e.status === 404) setState(/No account has/.test(api.errorText(e)) ? 'missing' : 'none');
        else setState('error');
      },
    );
  }, [callsign]);
  useEffect(() => {
    if (!redirecting) load();
  }, [load, redirecting]);
  if (redirecting) return null;

  const a = view?.account;
  return (
    <>
      <PageBanner title={a?.callsign ?? callsign} subtitle={a ? `${STATUS_WORDS[a.status]}${a.organiser ? ' · Organiser' : ''}` : undefined} art="book" />
      <div className="organiser-page accounts-page">
        <p>
          <Link to={back}>Back to accounts</Link>
        </p>
        <p role="status" aria-live="polite" className={announce ? undefined : 'visually-hidden'}>
          {announce}
        </p>
        {state === 'loading' && <p role="status">Loading the account…</p>}
        {state === 'none' && <Notice tone="warn">This page is for the club's organisers. If you should be one, ask an organiser to add you.</Notice>}
        {(state === 'missing' || state === 'error') && <ErrorSummary message={error} />}
        {view && a && state === 'ok' && (
          <>
            <Section id="account-signin" title="Sign-in">
              <ul className="organiser-list">
                <li>Registered {dayLabel(a.registeredAt)}</li>
                <li>
                  Signed in now on {a.liveSessions} device{a.liveSessions === 1 ? '' : 's'}
                </li>
                <li>Last seen {dayLabel(a.lastSeenAt, 'not known')}</li>
              </ul>
            </Section>

            <Section id="account-aliases" title="Aliases">
              {view.aliases.length === 0 && view.aliasRequests.length === 0 ? (
                <p>No aliases.</p>
              ) : (
                <ul className="organiser-list">
                  {view.aliases.map((x) => (
                    <li key={x.callsign}>
                      {x.callsign} ({x.status})
                      {x.status === 'approved' && a.status !== 'deleted' && (
                        <>
                          {' '}
                          <ConfirmDialog
                            label="Make main callsign"
                            hiddenLabel={x.callsign}
                            small
                            title={`Make ${x.callsign} the main callsign?`}
                            confirmLabel={`Make ${x.callsign} the main callsign`}
                            onConfirm={async ({ reason }) => {
                              await switchPrimary(a.callsign, { callsign: x.callsign, reason });
                              setAnnounce(`${x.callsign} is now the main callsign; ${a.callsign} is an alias.`);
                              load();
                            }}
                          >
                            <p>
                              {x.callsign} will show instead of {a.callsign} on the boards, the entrant page and their account. {a.callsign} stays as an
                              approved alias and still signs in, and its contacts still count. Published results keep the callsign they were published with.
                            </p>
                            <p>They will see a notice with your reason the next time they open their account page.</p>
                          </ConfirmDialog>
                        </>
                      )}
                    </li>
                  ))}
                  {view.aliasRequests.map((r) => (
                    <li key={`${r.callsign}-${r.requestedAt}`}>
                      {r.callsign}: request {r.status}, {dayLabel(r.requestedAt)}
                      {r.decidedAt && `, decided ${dayLabel(r.decidedAt)}`}
                      {r.reason && ` (${r.reason})`}
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section id="account-entries" title="Entries">
              {view.entries.length === 0 ? (
                <p>No entries.</p>
              ) : (
                <ul className="organiser-list">
                  {view.entries.map((e) => (
                    <li key={e.contestId}>
                      <Link to={`/contests/${encodeURIComponent(e.contestId)}`}>{e.title}</Link>: {e.status}
                      {e.group && `, ${e.group}`}
                      {Object.keys(e.declarations).length > 0 && <span className="muted"> ({declarationsText(e.declarations)})</span>}
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section id="account-uploads" title="Uploads">
              {view.uploads.length === 0 ? (
                <p>No uploads.</p>
              ) : (
                <div className="table-wrap" role="region" aria-label="Uploads, as a table" tabIndex={0}>
                  <table className="table">
                    <caption className="visually-hidden">The account's uploads, newest first</caption>
                    <thead>
                      <tr>
                        <th scope="col">When</th>
                        <th scope="col">Source</th>
                        <th scope="col">Received</th>
                        <th scope="col">Accepted</th>
                        <th scope="col">Duplicates</th>
                        <th scope="col">Rejected</th>
                        <th scope="col">Removed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {view.uploads.map((u, i) => (
                        <tr key={`${u.at}-${i}`}>
                          <th scope="row">
                            {dayLabel(u.at)}
                            {u.status !== 'completed' && <span className="muted"> (not finished)</span>}
                          </th>
                          <td>{u.source ?? ''}</td>
                          <td>{u.received}</td>
                          <td>{u.accepted}</td>
                          <td>{u.duplicate}</td>
                          <td>{u.rejected}</td>
                          <td>{u.removed}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Section>

            <Section id="account-history" title="History">
              {view.history.length === 0 ? (
                <p>No organiser actions yet.</p>
              ) : (
                <ul className="organiser-list">
                  {view.history.map((h, i) => (
                    <li key={`${h.at}-${i}`}>
                      {ACTION_WORDS[h.action] ?? h.action} {byPhrase(h.by)}, {dayLabel(h.at)}
                      {h.reason && `: ${h.reason}`}
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section id="account-actions" title="Actions">
              <Actions
                view={view}
                onDone={(message) => {
                  setAnnounce(message);
                  load();
                }}
              />
            </Section>
          </>
        )}
      </div>
    </>
  );
}
