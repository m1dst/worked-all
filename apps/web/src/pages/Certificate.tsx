/**
 * Certificates (007 US5; contracts/pages.md; FR-026–FR-029): the verification page and an
 * entrant's own list. The certificate itself and the fun print-all page are in CertificateView.tsx,
 * loaded as their own chunk.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useRouter } from '@sdarc/radio-kit/web';
import { ErrorSummary } from '../frame/forms.js';
import { api } from '../lib/site.js';
import { ordinal } from './Entrant.js';

type VerifyData =
  | { ref: string; valid: false }
  | {
      ref: string;
      valid: true;
      kind: 'award' | 'participation' | 'fun';
      contest: string;
      callsign: string;
      award: string | null;
      place: number | null;
      score: number | null;
      boards: { title: string; rank: number; total: number }[] | null;
      revision: number;
      current: { revision: number; same: boolean; result?: string };
      figure?: string;
      joint?: boolean;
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
            {data.kind === 'fun' ? (
              <>
                <p>
                  Valid: unofficial fun award, {data.award}, for <strong>{data.callsign}</strong> in {data.contest}: {data.figure}
                  {data.joint ? ' (joint winner)' : ''}.
                </p>
                <p>Unofficial fun awards are for fun and don’t affect the results.</p>
              </>
            ) : (
              <p>
                Valid: {data.kind === 'award' ? 'certificate of achievement' : 'certificate of participation'} for <strong>{data.callsign}</strong> in{' '}
                {data.contest}
                {data.kind === 'award' && data.place !== null
                  ? `: ${data.award}, ${ordinal(data.place)}${data.score !== null ? ` (${data.score} points)` : ''}`
                  : ''}
                .
              </p>
            )}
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
    // Fits the account page's entry card (owner, 2026-12-13): the card names the contest, so the
    // heading's and the fun award's extra words are for screen readers only; one link a line.
    <div className="your-certs">
      <h4>
        Your certificates <span className="visually-hidden">in {title}</span>
      </h4>
      <ul className="entry-links">
        {list.map((c) => (
          <li key={c.ref}>
            <Link to={`/certificates/${c.ref}`} {...(c.kind === 'fun' ? { 'aria-label': `${c.award ?? 'Fun award'} (unofficial fun award)` } : {})}>
              {c.kind === 'fun'
                ? `${c.award ?? 'Fun award'} (fun award)`
                : c.kind === 'award'
                  ? `${c.award ?? 'Award'}${c.place !== null ? `, ${ordinal(c.place)}` : ''}`
                  : 'Certificate of participation'}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
