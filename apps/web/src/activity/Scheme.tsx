/**
 * 030 `/organiser/activity/schemes/:id` (contracts/ui.md "Scheme page"; US2): one scheme's figures
 * and its weeks, as a grouped chart with a table version.
 */
import { useEffect, useState } from 'react';
import { ApiClientError, Link } from '@sdarc/radio-kit/web';
import { ErrorSummary, Notice } from '../frame/forms.js';
import { PageBanner } from '../frame/PageBanner.js';
import { useRequireSignIn } from '../lib/require-sign-in.js';
import { api } from '../lib/site.js';
import { ChartTable, GroupedBars, weekLabel } from './charts.js';
import type { SchemeFigures, WeekFigures } from './Overview.js';
import './activity.css';

export interface SchemeView extends SchemeFigures {
  weeks: (WeekFigures & { improved: number })[];
}

const n = (x: number) => x.toLocaleString('en-GB');
const SERIES = ['Uploads', 'Members uploading', 'Contacts accepted', 'Scores went up'] as const;

function Figures({ s }: { s: SchemeView }) {
  const items: [string, number, string][] = [
    ['Entrants', s.entrants, 'Members with an entry.'],
    ['Uploaded', s.uploaded, 'Entrants with at least one finished upload.'],
    ['Never uploaded', s.neverUploaded, "Entrants who haven't uploaded yet."],
    ['Uploads, last 30 days', s.uploads30, 'Finished uploads in the weeks of the last 30 days.'],
    ['Contacts, last 30 days', s.accepted30, 'New contacts those uploads added.'],
  ];
  return (
    <section className="card activity-section" aria-labelledby="activity-scheme">
      <h2 id="activity-scheme">This scheme</h2>
      <dl className="activity-figures">
        {items.map(([term, value, says]) => (
          <div key={term} className="activity-figure">
            <dt>{term}</dt>
            <dd className="activity-figure-value">{n(value)}</dd>
            <dd className="activity-figure-says">{says}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Weekly({ weeks }: { weeks: SchemeView['weeks'] }) {
  const total = weeks.reduce((t, w) => t + w.uploads, 0);
  const improved = weeks.reduce((t, w) => t + w.improved, 0);
  return (
    <section className="card activity-section" aria-labelledby="activity-scheme-weeks">
      <h2 id="activity-scheme-weeks">Each week</h2>
      {weeks.length === 0 ? (
        <p>No weeks to show yet.</p>
      ) : (
        <>
          <p>
            {n(total)} upload{total === 1 ? '' : 's'} over {weeks.length} week{weeks.length === 1 ? '' : 's'}; scores went up {n(improved)} time
            {improved === 1 ? '' : 's'}. Each series is drawn to its own scale.
          </p>
          <ul className="activity-legend">
            {SERIES.map((label, i) => (
              <li key={label}>
                <span className={`activity-key activity-key--${i + 1}`} aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>
          <GroupedBars groups={weeks.map((w) => [w.uploads, w.uploaders, w.accepted, w.improved])} series={SERIES.length} />
          <ChartTable
            caption="Each week"
            head={['Week of', 'Uploads', 'Members uploading', 'Contacts accepted', 'Scores went up', 'Contacts removed', 'Added by hand']}
            rows={weeks.map((w) => [weekLabel(w.week), w.uploads, w.uploaders, w.accepted, w.improved, w.removed, w.hand])}
          />
        </>
      )}
    </section>
  );
}

interface Nearly {
  kind: 'sets' | 'none';
  items: { callsign: string; target: string; needed: number; missing: { label: string; flag?: string }[] }[];
}

/** US5: who is 1 or 2 short of a whole set or a full card, and what they still need. */
function NearlyThere({ schemeId }: { schemeId: string }) {
  const [nearly, setNearly] = useState<Nearly | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.get<Nearly>(`/organiser/activity/schemes/${encodeURIComponent(schemeId)}/nearly`).then(setNearly, (e) => setError(api.errorText(e)));
  }, [schemeId]);
  return (
    <section className="card activity-section" aria-labelledby="activity-nearly">
      <h2 id="activity-nearly">Nearly there</h2>
      {error && <ErrorSummary message={error} />}
      {!nearly && !error && <p>Loading…</p>}
      {nearly?.kind === 'none' && <p>Nothing to show for this scheme: it has no complete-the-set bonus or bingo card.</p>}
      {nearly?.kind === 'sets' && nearly.items.length === 0 && <p>No one is within 2 yet.</p>}
      {nearly?.kind === 'sets' && nearly.items.length > 0 && (
        <ul className="activity-nearly">
          {nearly.items.map((i) => (
            <li key={`${i.callsign}|${i.target}`}>
              <strong>{i.callsign}</strong> needs {i.needed} more for {i.target}:{' '}
              {i.missing.map((m, k) => (
                <span key={m.label}>
                  {k > 0 && ', '}
                  {m.flag && (
                    <span className="activity-flag" aria-hidden="true">
                      {m.flag}
                    </span>
                  )}
                  {m.label}
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Scheme({ schemeId }: { schemeId: string }) {
  const redirecting = useRequireSignIn();
  const [s, setS] = useState<SchemeView | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'none' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (redirecting) return;
    api.get<SchemeView>(`/organiser/activity/schemes/${encodeURIComponent(schemeId)}`).then(
      (r) => {
        setS(r);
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
  }, [redirecting, schemeId]);
  if (redirecting) return null;
  return (
    <>
      <PageBanner pill="Organisers" title={s?.title ?? 'Scheme activity'} subtitle="Activity in one scheme" art="book" />
      <div className="organiser-page activity-page">
        <p>
          <Link to="/organiser/activity">Back to Activity</Link>
        </p>
        {state === 'loading' && <p role="status">Loading…</p>}
        {state === 'none' && <Notice tone="warn">There's no such scheme here, or this page is only for the club's organisers.</Notice>}
        {state === 'error' && <ErrorSummary message={error} />}
        {s && state === 'ok' && (
          <>
            <Figures s={s} />
            <Weekly weeks={s.weeks} />
            <NearlyThere schemeId={schemeId} />
          </>
        )}
      </div>
    </>
  );
}
