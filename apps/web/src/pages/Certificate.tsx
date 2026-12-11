/**
 * Certificates (007 US5; contracts/pages.md; FR-026–FR-029): the certificate itself, laid out for
 * one A4 landscape page when printed, the verification page, and an entrant's own list. 026 adds
 * unofficial fun certificates, the print-all page for them, and designs that match the contest.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useRouter } from '@sdarc/radio-kit/web';
import { CallsignTiles } from '../frame/CallsignTiles.js';
import { ErrorSummary } from '../frame/forms.js';
import { api } from '../lib/site.js';
import { CertificateArt, WordTiles, type CertificateTheme } from './CertificateArt.js';
import { ordinal } from './Entrant.js';

interface CertificateData {
  ref: string;
  kind: 'award' | 'participation' | 'fun';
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
  /** 026: a fun award's one line, whether it is shared, and that it is unofficial. */
  figure?: string;
  joint?: boolean;
  unofficial?: true;
  /** 026 (US6): the design that matches the contest; older responses have none. */
  theme?: CertificateTheme;
}

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const day = (iso: string) => DATE.format(new Date(iso));

const KIND_TITLE = { award: 'Certificate of achievement', participation: 'Certificate of participation', fun: 'Unofficial fun award' } as const;

/** The callsign, in tiles on a tiles certificate (the plain callsign stays for screen readers). */
function Callsign({ callsign, theme }: { callsign: string; theme: CertificateTheme }) {
  if (theme.name !== 'tiles' || !theme.tiles) return <p className="certificate__callsign">{callsign}</p>;
  return (
    <p className="certificate__callsign">
      <CallsignTiles callsign={callsign} tiles={theme.tiles} />
      <span className="visually-hidden">{callsign}</span>
      <span className="certificate__rack" aria-hidden="true" />
    </p>
  );
}

/** One certificate, laid out for one A4 landscape page when printed. */
export function CertificateCard({ c }: { c: CertificateData }) {
  const theme: CertificateTheme = c.theme ?? { name: 'classic' };
  const verifyAt = `${window.location.origin}/verify/${c.ref}`;
  const fun = c.kind === 'fun';
  return (
    <article
      className={`certificate certificate--${theme.name}${theme.name !== 'classic' ? ' certificate--art' : ''}${fun ? ' certificate--fun' : ''}`}
      aria-label={`${KIND_TITLE[c.kind]} for ${c.callsign}`}
    >
      <CertificateArt theme={theme} />
      {fun && <p className="certificate__ribbon">Unofficial · just for fun</p>}
      <p className="certificate__club">{c.club}</p>
      {fun ? (
        <p className="certificate__fun-label">{theme.name === 'tiles' && theme.tiles ? <WordTiles text={c.award ?? ''} tiles={theme.tiles} /> : c.award}</p>
      ) : (
        <p className="certificate__kind">{KIND_TITLE[c.kind]}</p>
      )}
      <p className="certificate__contest">{c.contest.title}</p>
      <Callsign callsign={c.callsign} theme={theme} />
      {fun ? (
        <>
          <p className="certificate__figure">{c.figure}</p>
          {c.joint && <p className="certificate__joint">Joint winner</p>}
        </>
      ) : c.kind === 'award' ? (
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
  );
}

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
      <CertificateCard c={c} />
    </>
  );
}

/** 026 (US3, FR-010): every fun certificate of a final contest, to print all at once, one to a page. */
export function FunCertificates({ contestId }: { contestId: string }) {
  const [data, setData] = useState<{ contest: { id: string; title: string }; certificates: CertificateData[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setData(null);
    setError(null);
    api.get<NonNullable<typeof data>>(`/contests/${encodeURIComponent(contestId)}/fun-certificates`).then(setData, (e) => setError(api.errorText(e)));
  }, [contestId]);
  if (!data)
    return (
      <>
        <h1 tabIndex={-1}>Fun certificates</h1>
        <ErrorSummary message={error} />
        {!error && <p>Loading…</p>}
      </>
    );
  return (
    <>
      <div className="no-print">
        <p className="crumbs">
          <Link to={`/contests/${encodeURIComponent(data.contest.id)}/results`}>{data.contest.title} results</Link>
        </p>
        <h1 tabIndex={-1}>Fun certificates: {data.contest.title}</h1>
        <p>Unofficial awards, just for fun: they don’t affect the results.</p>
        {data.certificates.length ? (
          <>
            <p className="row">
              <button type="button" className="btn btn--primary" onClick={() => window.print()}>
                Print all
              </button>
            </p>
            <p className="field__hint">Each certificate prints on its own A4 landscape page. To keep copies, choose Save as PDF in the print dialog.</p>
          </>
        ) : (
          <p>This contest has no fun certificates.</p>
        )}
      </div>
      <div className="fun-certificates">
        {data.certificates.map((c) => (
          <CertificateCard key={c.ref} c={c} />
        ))}
      </div>
    </>
  );
}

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
    <div>
      <h4>Your certificates in {title}</h4>
      <ul>
        {list.map((c) => (
          <li key={c.ref}>
            <Link to={`/certificates/${c.ref}`}>
              {c.kind === 'fun'
                ? `${c.award ?? 'Fun award'} (unofficial fun award)`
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
