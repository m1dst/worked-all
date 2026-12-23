/**
 * 038 `/organiser/accounts` (contracts/ui.md "Accounts list"; US1): every registered account,
 * searchable by callsign or alias and filtered by status. The search, status and page live in the
 * address, so a link or the back button gives the same view. Paged by the server (50 a page).
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, Link, useRouter } from '@sdarc/radio-kit/web';
import { ErrorSummary, Field, Notice } from '../frame/forms.js';
import { PageBanner } from '../frame/PageBanner.js';
import { useRequireSignIn } from '../lib/require-sign-in.js';
import { api } from '../lib/site.js';
import { accountsSearch, dayLabel, fetchAccounts, STATUS_WORDS, type AccountsList, type AccountsQuery, type AccountStatus } from './accounts-api.js';

const STATUSES: AccountStatus[] = ['active', 'suspended', 'deleted'];
const BASE = '/organiser/accounts';

function queryOf(search: URLSearchParams): AccountsQuery {
  const s = search.get('status');
  const page = Number(search.get('page') ?? '1');
  return {
    q: (search.get('q') ?? '').trim().toUpperCase(),
    status: STATUSES.includes(s as AccountStatus) ? (s as AccountStatus) : null,
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

function caption(query: AccountsQuery): string {
  const which = query.status ? `${STATUS_WORDS[query.status]} accounts` : 'All accounts';
  return query.q ? `${which} matching ${query.q}` : which;
}

export default function Accounts() {
  const redirecting = useRequireSignIn();
  const { search, navigate } = useRouter();
  const query = queryOf(search);
  const key = accountsSearch(query);
  const [list, setList] = useState<AccountsList | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'none' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState(query.q);

  const load = useCallback(() => {
    setState('loading');
    fetchAccounts(queryOf(new URLSearchParams(key))).then(
      (r) => {
        setList(r);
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
  }, [key]);
  useEffect(() => {
    if (!redirecting) load();
  }, [load, redirecting]);
  useEffect(() => setTyped(query.q), [query.q]);
  if (redirecting) return null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    navigate(BASE + accountsSearch({ q: typed.trim().toUpperCase(), status: query.status }));
  };
  const first = list ? (list.page - 1) * list.pageSize + 1 : 0;
  const last = list ? first + list.accounts.length - 1 : 0;
  const shownTotal = list ? (query.status ? list.counts[query.status] : list.total) : 0;

  return (
    <>
      <PageBanner title="Accounts" subtitle="Everyone who has registered" art="book" />
      <div className="organiser-page accounts-page">
        <p>
          <Link to="/organiser">Back to organisers</Link>
        </p>
        <section className="card organiser-section" aria-labelledby="accounts-find">
          <h2 id="accounts-find">Find an account</h2>
          <form className="accounts-search" role="search" onSubmit={submit}>
            <Field label="Callsign or alias" type="search" maxLength={20} autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
            <button type="submit" className="btn">
              Search
            </button>
          </form>
          {list && (
            <nav aria-label="Status">
              <ul className="accounts-status">
                {[null, ...STATUSES].map((s) => (
                  <li key={s ?? 'all'}>
                    <Link to={BASE + accountsSearch({ q: query.q, status: s })} aria-current={query.status === s ? 'true' : undefined}>
                      {s ? STATUS_WORDS[s] : 'All'} ({s ? list.counts[s] : list.total})
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </section>

        {state === 'loading' && <p role="status">Loading the accounts…</p>}
        {state === 'none' && <Notice tone="warn">This page is for the club's organisers. If you should be one, ask an organiser to add you.</Notice>}
        {state === 'error' && (
          <div>
            <ErrorSummary message={error} />
            <button type="button" className="btn" onClick={load}>
              Retry
            </button>
          </div>
        )}
        {list && state === 'ok' && (
          <section className="card organiser-section" aria-labelledby="accounts-list">
            <h2 id="accounts-list">{caption(query)}</h2>
            {list.accounts.length === 0 ? (
              <p>
                {query.q ? `No accounts match ${query.q}.` : 'No accounts.'}{' '}
                {query.q && <Link to={BASE + accountsSearch({ status: query.status })}>Clear the search</Link>}
              </p>
            ) : (
              <>
                <div className="table-wrap" role="region" aria-label="Accounts, as a table" tabIndex={0}>
                  <table className="table">
                    <caption>{caption(query)}</caption>
                    <thead>
                      <tr>
                        <th scope="col">Callsign</th>
                        <th scope="col">Status</th>
                        <th scope="col">Organiser</th>
                        <th scope="col">Registered</th>
                        <th scope="col">Last seen</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.accounts.map((a) => (
                        <tr key={a.callsign}>
                          <th scope="row">
                            <Link to={`${BASE}/${encodeURIComponent(a.callsign)}${key}`}>{a.callsign}</Link>
                            {a.matchedAlias && <span className="muted"> (alias {a.matchedAlias})</span>}
                          </th>
                          <td>{STATUS_WORDS[a.status]}</td>
                          <td>{a.organiser ? 'Organiser' : ''}</td>
                          <td>{dayLabel(a.registeredAt)}</td>
                          <td>{dayLabel(a.lastSeenAt, 'not known')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p>
                  Showing {first}–{last} of {shownTotal}
                </p>
                <p className="accounts-pager">
                  {list.page > 1 && <Link to={BASE + accountsSearch({ ...query, page: list.page - 1 })}>Previous</Link>}
                  {last < shownTotal && <Link to={BASE + accountsSearch({ ...query, page: list.page + 1 })}>Next</Link>}
                </p>
              </>
            )}
          </section>
        )}
      </div>
    </>
  );
}
