/**
 * A certificate itself (007 US5; FR-026–FR-028) and the print-all page for fun certificates (026),
 * laid out for one A4 landscape page each when printed: the design's artwork, the club logo, a QR
 * code for the verify page, and for classic the world map. Loads as its own chunk (App.tsx), so the
 * artwork, map and QR encoder don't weigh on other pages.
 */
import { useEffect, useState } from 'react';
import { Link } from '@sdarc/radio-kit/web';
import { qrMatrix } from '@sdarc/radio-kit/qr';
import { CallsignTiles } from '../frame/CallsignTiles.js';
import { ErrorSummary } from '../frame/forms.js';
import { useApp } from '../lib/app-state.js';
import { api } from '../lib/site.js';
import { CertificateBackdrop, CertificateOverlay, WordTiles, WorldMap, type CertificateTheme } from './CertificateArt.js';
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

/** The verification address as a QR code, with its quiet zone, in the certificate's ink on white. */
function VerifyQr({ url }: { url: string }) {
  const m = qrMatrix(url);
  const n = m.length + 8;
  const d = m.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x + 4} ${y + 4}h1v1h-1z`] : []))).join('');
  return (
    <svg className="certificate__qr-code" viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" role="img" aria-label="QR code for the verification page">
      <rect className="cert-qr-ground" width={n} height={n} />
      <path className="cert-qr-dark" d={d} />
    </svg>
  );
}

/** The club's logo from the site's settings, or its name when there is none or it fails to load. */
function ClubBrand({ club, logo }: { club: string; logo: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="certificate__brand">
      {logo && !failed && <img className="certificate__logo" src={logo} alt="" onError={() => setFailed(true)} />}
      <p className="certificate__club">{club}</p>
    </div>
  );
}

/** One certificate, laid out for one A4 landscape page when printed. */
export function CertificateCard({ c, logo = null }: { c: CertificateData; logo?: string | null }) {
  const theme: CertificateTheme = c.theme ?? { name: 'classic' };
  const verifyAt = `${window.location.origin}/verify/${c.ref}`;
  const fun = c.kind === 'fun';
  return (
    <article
      className={`certificate certificate--${theme.name} certificate--${c.kind} certificate--art${fun ? ' certificate--fun' : ''}`}
      aria-label={`${KIND_TITLE[c.kind]} for ${c.callsign}`}
    >
      <CertificateBackdrop theme={theme} />
      {fun && <p className="certificate__ribbon">Unofficial · just for fun</p>}
      <div className="certificate__panel">
        {theme.name === 'classic' && <WorldMap continents={theme.continents ?? []} />}
        <ClubBrand club={c.club} logo={logo} />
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
        <div className="certificate__foot">
          <div className="certificate__foot-text">
            <p className="certificate__meta">
              Results published {day(c.publishedAt)}
              {c.revision > 1 ? ` (revision ${c.revision})` : ''}
            </p>
            <p className="certificate__verify">Verify at {verifyAt}</p>
          </div>
          <figure className="certificate__qr">
            <VerifyQr url={verifyAt} />
            <figcaption>Scan to verify</figcaption>
          </figure>
        </div>
      </div>
      <CertificateOverlay theme={theme} kind={c.kind} place={c.place} />
    </article>
  );
}

export function Certificate({ certRef }: { certRef: string }) {
  const { config } = useApp();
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
      <CertificateCard c={c} logo={config?.clubLogoUrl ?? null} />
    </>
  );
}

/** 026 (US3, FR-010): every fun certificate of a final contest, to print all at once, one to a page. */
export function FunCertificates({ contestId }: { contestId: string }) {
  const { config } = useApp();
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
          <CertificateCard key={c.ref} c={c} logo={config?.clubLogoUrl ?? null} />
        ))}
      </div>
    </>
  );
}
