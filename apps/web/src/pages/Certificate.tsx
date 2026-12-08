/**
 * Certificates (007 US5; contracts/pages.md; FR-026–FR-029): the certificate itself, laid out for
 * one A4 landscape page when printed, the verification page, and an entrant's own list.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useRouter } from '@sdarc/radio-kit/web';
import { ErrorSummary } from '../frame/forms.js';
import { api } from '../lib/site.js';
import { ordinal } from './Entrant.js';

interface CertificateData {
  ref: string;
  kind: 'award' | 'participation';
  club: string;
  contest: { id: string; title: string };
  callsign: string;
  award: string | null;
  place: number | null;
  score: number | null;
  boards: { title: string; rank: number; total: number }[] | null;
  revision: number;
  publishedAt: string;
  supersededIn: number | null;
}

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const day = (iso: string) => DATE.format(new Date(iso));

export function Certificate({ certRef }: { certRef: string }) {
  const [c, setC] = useState<CertificateData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setC(null);
    setError(null);
    api.get<CertificateData>(`/certificates/${encodeURIComponent(certRef)}`).then(setC, (e) => setError(api.errorText(e)));
  }, [certRef]);
  if (!c)
    return (
      <>
        <h1 tabIndex={-1}>Certificate</h1>
        <ErrorSummary message={error} />
        {!error && <p>Loading…</p>}
      </>
    );
  const verifyAt = `${window.location.origin}/verify/${c.ref}`;
  return (
    <>
      <h1 tabIndex={-1} className="visually-hidden">
        Certificate for {c.callsign}
      </h1>
      <div className="no-print">
        <p className="crumbs">
          <Link to={`/contests/${encodeURIComponent(c.contest.id)}/results`}>{c.contest.title} results</Link>
        </p>
        {c.supersededIn !== null && (
          <p className="notice notice--info">
            Revision {c.supersededIn} of the results changed this certificate. <Link to={`/verify/${c.ref}`}>See the current result</Link>.
          </p>
        )}
        <p className="row">
          <button type="button" className="btn btn--primary" onClick={() => window.print()}>
            Print
          </button>
        </p>
        <p className="field__hint">To keep a copy, choose Save as PDF in the print dialog.</p>
      </div>
      <article className="certificate" aria-label={`${c.kind === 'award' ? 'Certificate of achievement' : 'Certificate of participation'} for ${c.callsign}`}>
        <p className="certificate__club">{c.club}</p>
        <p className="certificate__kind">{c.kind === 'award' ? 'Certificate of achievement' : 'Certificate of participation'}</p>
        <p className="certificate__contest">{c.contest.title}</p>
        <p className="certificate__callsign">{c.callsign}</p>
        {c.kind === 'award' ? (
          <p className="certificate__award">
            {c.award}: {c.place !== null ? ordinal(c.place) : ''}
            {c.score !== null ? ` with ${c.score} points` : ''}
          </p>
        ) : (
          <ul className="certificate__boards">
            {(c.boards ?? []).map((b) => (
              <li key={b.title}>
                {b.title}: {ordinal(b.rank)}, {b.total} points
              </li>
            ))}
          </ul>
        )}
        <p className="certificate__meta">
          Results published {day(c.publishedAt)}
          {c.revision > 1 ? ` (revision ${c.revision})` : ''}
        </p>
        <p className="certificate__verify">Verify at {verifyAt}</p>
      </article>
    </>
  );
}

type VerifyData =
  | { ref: string; valid: false }
  | {
      ref: string;
      valid: true;
      kind: 'award' | 'participation';
      contest: string;
      callsign: string;
      award: string | null;
      place: number | null;
      score: number | null;
      boards: { title: string; rank: number; total: number }[] | null;
      revision: number;
      current: { revision: number; same: boolean; result?: string };
    };

export function Verify({ certRef }: { certRef?: string }) {
  const { navigate } = useRouter();
  const [input, setInput] = useState(certRef ?? '');
  const [data, setData] = useState<VerifyData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setData(null);
    setError(null);
    if (certRef) api.get<VerifyData>(`/verify/${encodeURIComponent(certRef)}`).then(setData, (e) => setError(api.errorText(e)));
  }, [certRef]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const ref = input.trim();
    if (ref) navigate(`/verify/${encodeURIComponent(ref)}`);
  };
  return (
    <>
      <h1 tabIndex={-1}>Verify a certificate</h1>
      <form className="form form--inline" onSubmit={submit}>
        <div className="field">
          <label htmlFor="verify-ref">Certificate reference</label>
          <input id="verify-ref" value={input} onChange={(e) => setInput(e.target.value)} autoComplete="off" spellCheck={false} />
        </div>
        <button type="submit" className="btn btn--primary">
          Verify
        </button>
      </form>
      <ErrorSummary message={error} />
      <div role="status">
        {data && !data.valid && <p>No certificate has this reference.</p>}
        {data && data.valid && (
          <div className="card">
            <p>
              Valid: {data.kind === 'award' ? 'certificate of achievement' : 'certificate of participation'} for <strong>{data.callsign}</strong> in{' '}
              {data.contest}
              {data.kind === 'award' && data.place !== null
                ? `: ${data.award}, ${ordinal(data.place)}${data.score !== null ? ` (${data.score} points)` : ''}`
                : ''}
              .
            </p>
            {data.boards && (
              <ul>
                {data.boards.map((b) => (
                  <li key={b.title}>
                    {b.title}: {ordinal(b.rank)}, {b.total} points
                  </li>
                ))}
              </ul>
            )}
            <p>
              Issued with revision {data.revision} of the results.{' '}
              {data.current.same ? 'It matches the current results.' : `Revision ${data.current.revision} changed it: ${data.current.result ?? ''}`}
            </p>
          </div>
        )}
      </div>
    </>
  );
}

/** An entrant's own certificates in one contest (account page); nothing when there are none. */
export function YourCertificates({ contestId, title }: { contestId: string; title: string }) {
  const [list, setList] = useState<{ ref: string; kind: string; award: string | null; place: number | null }[]>([]);
  useEffect(() => {
    api.get<{ certificates: typeof list }>(`/contests/${encodeURIComponent(contestId)}/certificates/mine`).then(
      (r) => setList(r.certificates),
      () => setList([]),
    );
  }, [contestId]);
  if (!list.length) return null;
  return (
    <div>
      <h4>Your certificates in {title}</h4>
      <ul>
        {list.map((c) => (
          <li key={c.ref}>
            <Link to={`/certificates/${c.ref}`}>
              {c.kind === 'award' ? `${c.award ?? 'Award'}${c.place !== null ? `, ${ordinal(c.place)}` : ''}` : 'Certificate of participation'}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
