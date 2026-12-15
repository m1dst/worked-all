/**
 * Your contacts in a contest (005 US5, FR-025; contracts/pages.md): a paged table with the result
 * of each contact in words, filterable to counted or not counted. A contact missing a custom value
 * (such as a county) can be given one here, which updates the score.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link } from '@sdarc/radio-kit/web';
import { ErrorSummary, Notice } from '../frame/forms.js';
import { useRequireSignIn } from '../lib/require-sign-in.js';
import { api, formatUtc } from '../lib/site.js';
import { ColumnHeader } from '../frame/InfoTip.js';
import { CountryName } from '../frame/Flag.js';
import { CallsignTiles, type TileValues } from '../frame/CallsignTiles.js';
import { BonusBadge } from '../public/PeriodDetail.js';
import { contactResult, type Explanation } from './contact-result.js';

interface Contact {
  fingerprint: string;
  workedCall: string;
  qsoAt: number;
  band: string;
  mode: string;
  handEntered: boolean;
  missing: { field: string; label: string }[];
  explanations: Explanation[];
  /** 028: the worked station's country (a country contest only); null when not recognised. */
  country?: { name: string; flag: string } | null;
}
type Filter = 'all' | 'counted' | 'not-counted';

function Missing({ contestId, c, onDone }: { contestId: string; c: Contact; onDone: (msg: string) => void }) {
  const f = c.missing[0]!;
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ job: { id: number } }>(`/contacts/${encodeURIComponent(c.fingerprint)}/custom`, {
        contest: contestId,
        values: { [f.field]: value },
      });
      for (let i = 0; i < 200; i++) {
        const s = await api.post<{ status: string }>(`/scoring-jobs/${r.job.id}/step`, {});
        if (s.status === 'done' || s.status === 'failed') break;
      }
      onDone(`${f.label} saved for ${c.workedCall}.`);
    } catch (e) {
      setError(api.errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const id = `miss-${c.fingerprint}`;
  return (
    <div className="inline-field">
      <label htmlFor={id}>Add {f.label.toLowerCase()}</label>{' '}
      <input
        id={id}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
      />{' '}
      <button type="button" className="btn" disabled={busy || !value.trim()} onClick={() => void save()}>
        Save
      </button>
      {error && (
        <span id={`${id}-err`} className="field__error">
          {error}
        </span>
      )}
    </div>
  );
}

export function MyContacts({ contestId }: { contestId: string }) {
  const redirecting = useRequireSignIn();
  const [filter, setFilter] = useState<Filter>('all');
  const [rows, setRows] = useState<Contact[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [countryColumn, setCountryColumn] = useState(false);
  const [boards, setBoards] = useState<{ id: string; title: string }[]>([]);
  const [tiles, setTiles] = useState<TileValues | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(
    async (cursor: string | null, f: Filter) => {
      try {
        const q = new URLSearchParams({ ...(f !== 'all' ? { filter: f } : {}), ...(cursor ? { cursor } : {}) });
        const r = await api.get<{
          contacts: Contact[];
          next: string | null;
          boards?: { id: string; title: string }[];
          countryColumn?: true;
          tiles?: TileValues;
        }>(`/contests/${encodeURIComponent(contestId)}/me/contacts?${q}`);
        setCountryColumn(r.countryColumn === true);
        setBoards(r.boards ?? []);
        setTiles(r.tiles ?? null);
        setRows((prev) => (cursor && prev ? [...prev, ...r.contacts] : r.contacts));
        setNext(r.next);
        setError(null);
      } catch (e) {
        setError(api.errorText(e));
      }
    },
    [contestId],
  );
  useEffect(() => {
    if (!redirecting) void load(null, filter);
  }, [redirecting, load, filter]);

  if (redirecting) return <h1 tabIndex={-1}>Your contacts</h1>;
  return (
    <>
      <h1 tabIndex={-1}>Your contacts</h1>
      <ErrorSummary message={error} />
      {saved && <Notice tone="ok">{saved}</Notice>}
      <fieldset className="choices choices--inline">
        <legend>Show</legend>
        {(
          [
            ['all', 'All'],
            ['counted', 'Counted'],
            ['not-counted', 'Not counted'],
          ] as const
        ).map(([v, label]) => (
          <label key={v} className="check">
            <input type="radio" name="filter" value={v} checked={filter === v} onChange={() => setFilter(v)} /> {label}
          </label>
        ))}
      </fieldset>
      {rows && rows.length === 0 && <p>No contacts to show.</p>}
      {rows && rows.length > 0 && (
        <div className="table-wrap" role="region" aria-label="Your contacts" tabIndex={0}>
          <table className="table">
            <caption className="visually-hidden">Your contacts and whether each counts</caption>
            <thead>
              <tr>
                <th scope="col">Callsign</th>
                {countryColumn && <th scope="col">Country</th>}
                <th scope="col">Time (UTC)</th>
                <th scope="col">Band</th>
                <th scope="col">Mode</th>
                <th scope="col">Points</th>
                <ColumnHeader
                  label="Result"
                  info="Whether the contact counts in this contest and, if not, why (for example outside the dates, a band that does not count, or worked already). How? shows the detail."
                />
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const r = contactResult(c.explanations, boards, formatUtc, c.workedCall);
                return (
                  <tr key={c.fingerprint}>
                    <td>
                      {c.workedCall}
                      {c.handEntered && <span className="field__hint"> (added by hand)</span>}
                    </td>
                    {countryColumn && <td>{c.country ? <CountryName {...c.country} /> : 'Not recognised'}</td>}
                    <td>{formatUtc(c.qsoAt)}</td>
                    <td>{c.band}</td>
                    <td>{c.mode}</td>
                    <td className="num">{r.points ?? '–'}</td>
                    <td>
                      <p className={`result result--${r.counted ? 'counted' : 'not-counted'}`}>
                        <span aria-hidden="true">{r.counted ? '✓ ' : '✗ '}</span>
                        {r.counted ? 'Counted' : `Not counted: ${r.reason ?? ''}`}
                      </p>
                      {r.letters && tiles && (
                        <p className="result__tiles">
                          <CallsignTiles callsign={c.workedCall} tiles={tiles} />
                          {r.letters.times > 1 && <BonusBadge times={r.letters.times} />}
                          {r.letters.bonus && <span className="result__bonus">{r.letters.bonus.charAt(0).toUpperCase() + r.letters.bonus.slice(1)}</span>}
                          <span className="visually-hidden">
                            {`${c.workedCall}'s letters${r.letters.times > 1 ? `, ×${r.letters.times}` : ''}: ${r.points ?? 0} points.`}
                          </span>
                        </p>
                      )}
                      {r.lines.length > 0 && (r.counted || r.lines.length > 1) && (
                        <details className="result__how">
                          <summary>
                            How? <span className="visually-hidden">({c.workedCall})</span>
                          </summary>
                          {r.lines.map((l) => (
                            <p key={l}>{l}</p>
                          ))}
                        </details>
                      )}
                      {c.missing.length > 0 && (
                        <Missing
                          contestId={contestId}
                          c={c}
                          onDone={(msg) => {
                            setSaved(msg);
                            void load(null, filter);
                          }}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {next && (
        <button type="button" className="btn" onClick={() => void load(next, filter)}>
          Show more
        </button>
      )}
      <p>
        <Link to="/account">Your account</Link> · <Link to="/upload">Upload a log</Link>
      </p>
    </>
  );
}
