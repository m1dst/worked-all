/**
 * 030 `/organiser/activity` (contracts/ui.md "Overview"): how the season is going. Every figure says
 * in words what it counts and every chart has a table version (FR-007). Anyone who isn't an
 * organiser gets "not available" (the API answers 404).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { ApiClientError, Link } from '@sdarc/radio-kit/web';
import { ErrorSummary, Notice } from '../frame/forms.js';
import { PageBanner } from '../frame/PageBanner.js';
import { useRequireSignIn } from '../lib/require-sign-in.js';
import { api } from '../lib/site.js';
import { Bars, ChartTable, shortDate, Sparkline, UsageBars, weekLabel } from './charts.js';
import './activity.css';

export interface WeekFigures {
  week: string;
  uploads: number;
  uploaders: number;
  accepted: number;
  removed: number;
  hand: number;
}

export interface SchemeFigures {
  id: string;
  title: string;
  status: string;
  entrants: number;
  uploaded: number;
  neverUploaded: number;
  uploads30: number;
  accepted30: number;
  trend: number[];
}

export interface ActivityOverview {
  season: { kind: 'open' | 'recent'; endedAt?: string; schemes: { id: string; title: string; status: string }[] };
  quietDays: number;
  headline: {
    takingPart: number;
    uploaded7: number;
    uploaded30: number;
    enteredNeverUploaded: number;
    newMembersThisMonth: number;
    thisWeek: { week: string; uploads: number; accepted: number };
    lastWeek: { week: string; uploads: number; accepted: number };
  };
  weeks: WeekFigures[];
  schemes: SchemeFigures[];
  usage: {
    today: { rowsWritten: number; stopAt: number; resetsAt: string };
    days: { day: string; rowsWritten: number; paused: boolean }[];
  };
}

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const n = (x: number) => x.toLocaleString('en-GB');
const DAY = 86_400;

/** Week on week in words, never by colour alone: "Up 12 on last week (40 → 52)". */
export function changeText(last: number, now: number): string {
  if (now === last) return `The same as last week (${n(now)})`;
  return `${now > last ? 'Up' : 'Down'} ${n(Math.abs(now - last))} on last week (${n(last)} → ${n(now)})`;
}

function Change({ last, now }: { last: number; now: number }) {
  const arrow = now > last ? '↑' : now < last ? '↓' : '→';
  return (
    <span className="activity-change">
      <span aria-hidden="true">{arrow} </span>
      {changeText(last, now)}
    </span>
  );
}

function seasonLabel(s: ActivityOverview['season']): string {
  if (!s.schemes.length) return 'No schemes are open, and none has finished yet.';
  if (s.kind === 'recent' && s.endedAt) {
    const d = new Date(s.endedAt);
    return `The most recent season, ended ${d.getUTCDate()} ${MONTHS_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  }
  return `Open schemes: ${s.schemes.map((x) => x.title).join(', ')}`;
}

function Figure({ term, value, children }: { term: string; value: number; children: ReactNode }) {
  return (
    <div className="activity-figure">
      <dt>{term}</dt>
      <dd className="activity-figure-value">{n(value)}</dd>
      <dd className="activity-figure-says">{children}</dd>
    </div>
  );
}

function Headline({ o }: { o: ActivityOverview }) {
  const h = o.headline;
  const now = Date.now() / 1000;
  const scheme = o.season.kind === 'open' ? 'an open scheme' : 'a scheme of the most recent season';
  return (
    <section className="card activity-section" aria-labelledby="activity-season">
      <h2 id="activity-season">This season</h2>
      <p>{seasonLabel(o.season)}</p>
      <dl className="activity-figures">
        <Figure term="Members taking part" value={h.takingPart}>
          Members with an entry in {scheme}.
        </Figure>
        <Figure term="Uploaded in the last 7 days" value={h.uploaded7}>
          Members taking part with a finished upload since {shortDate(now - 7 * DAY)}.
        </Figure>
        <Figure term="Uploaded in the last 30 days" value={h.uploaded30}>
          Members taking part with a finished upload since {shortDate(now - 30 * DAY)}.
        </Figure>
        <Figure term="Entered, never uploaded" value={h.enteredNeverUploaded}>
          Members who entered but haven't uploaded to any of these schemes yet.
        </Figure>
        <Figure term="Uploads this week, so far" value={h.thisWeek.uploads}>
          Finished uploads since Monday {weekLabel(h.thisWeek.week)}. <Change last={h.lastWeek.uploads} now={h.thisWeek.uploads} />
        </Figure>
        <Figure term="Contacts accepted this week, so far" value={h.thisWeek.accepted}>
          New contacts those uploads added. <Change last={h.lastWeek.accepted} now={h.thisWeek.accepted} />
        </Figure>
        <Figure term="New members this month" value={h.newMembersThisMonth}>
          Members who registered since the 1st.
        </Figure>
      </dl>
    </section>
  );
}

function Weekly({ weeks }: { weeks: WeekFigures[] }) {
  const total = weeks.reduce((s, w) => s + w.uploads, 0);
  const busiest = weeks.reduce<WeekFigures | null>((b, w) => (!b || w.uploads > b.uploads ? w : b), null);
  return (
    <section className="card activity-section" aria-labelledby="activity-weekly">
      <h2 id="activity-weekly">Uploads each week</h2>
      {weeks.length === 0 || !busiest ? (
        <p>No weeks to show yet.</p>
      ) : (
        <>
          <p>
            {n(total)} upload{total === 1 ? '' : 's'} over {weeks.length} week{weeks.length === 1 ? '' : 's'}
            {busiest.uploads > 0 ? `; the busiest was the week of ${weekLabel(busiest.week)}, with ${n(busiest.uploads)}.` : '.'}
          </p>
          <Bars values={weeks.map((w) => w.uploads)} />
          <ChartTable
            caption="Uploads each week"
            head={['Week of', 'Uploads', 'Members uploading', 'Contacts accepted', 'Contacts removed', 'Added by hand']}
            rows={weeks.map((w) => [weekLabel(w.week), w.uploads, w.uploaders, w.accepted, w.removed, w.hand])}
          />
        </>
      )}
    </section>
  );
}

const dayDate = (day: string) => shortDate(Date.parse(`${day}T00:00:00Z`) / 1000);

/** US4: today's rows written against the point where uploads pause, and the last 30 days. */
function FreePlan({ usage }: { usage: ActivityOverview['usage'] }) {
  const { today, days } = usage;
  const share = Math.round((today.rowsWritten / today.stopAt) * 100);
  const paused = days.filter((d) => d.paused);
  return (
    <section className="card activity-section" aria-labelledby="activity-free-plan">
      <h2 id="activity-free-plan">Free plan</h2>
      <p>
        Today: {n(today.rowsWritten)} of {n(today.stopAt)} rows ({share}%) before uploads pause. Resets at 00:00 UTC.
      </p>
      <p>
        {paused.length === 0
          ? `Uploads weren't paused on any of the last ${days.length} days.`
          : `Uploads paused on ${paused.length} of the last ${days.length} days: ${paused.map((d) => dayDate(d.day)).join(', ')}.`}
      </p>
      <p className="muted">The dashed line is the stop point; paused days are striped.</p>
      <UsageBars days={days} stopAt={today.stopAt} />
      <ChartTable
        caption="Rows written each day"
        head={['Day', 'Rows written', 'Uploads']}
        rows={days.map((d) => [dayDate(d.day), d.rowsWritten, d.paused ? 'paused' : 'open'])}
      />
    </section>
  );
}

type SortKey = 'title' | 'entrants' | 'uploaded' | 'uploads30' | 'accepted30' | 'neverUploaded';
const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'title', label: 'Scheme' },
  { key: 'entrants', label: 'Entrants' },
  { key: 'uploaded', label: 'Uploaded' },
  { key: 'uploads30', label: 'Uploads, last 30 days' },
  { key: 'accepted30', label: 'Contacts, last 30 days' },
  { key: 'neverUploaded', label: 'Never uploaded' },
];

/** US2: the schemes as a sortable table. A number column sorts busiest first, then flips. */
export function SchemesTable({ schemes }: { schemes: SchemeFigures[] }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 'ascending' | 'descending' }>({ key: 'title', dir: 'ascending' });
  const by = (k: SortKey) =>
    setSort((s) =>
      s.key === k ? { key: k, dir: s.dir === 'ascending' ? 'descending' : 'ascending' } : { key: k, dir: k === 'title' ? 'ascending' : 'descending' },
    );
  const rows = [...schemes].sort((a, b) => {
    const d = sort.key === 'title' ? a.title.localeCompare(b.title) : a[sort.key] - b[sort.key];
    return (sort.dir === 'ascending' ? d : -d) || a.title.localeCompare(b.title);
  });
  return (
    <section className="card activity-section" aria-labelledby="activity-schemes">
      <h2 id="activity-schemes">Schemes</h2>
      {schemes.length === 0 ? (
        <p>No schemes to show.</p>
      ) : (
        <div className="table-wrap" role="region" aria-label="Schemes, as a table" tabIndex={0}>
          <table className="table">
            <caption className="visually-hidden">Schemes, sortable by each column</caption>
            <thead>
              <tr>
                {COLUMNS.map((c) => (
                  <th key={c.key} scope="col" aria-sort={sort.key === c.key ? sort.dir : undefined}>
                    <button type="button" className="activity-sort" onClick={() => by(c.key)}>
                      {c.label}
                      {sort.key === c.key && <span aria-hidden="true">{sort.dir === 'ascending' ? ' ▲' : ' ▼'}</span>}
                    </button>
                  </th>
                ))}
                <th scope="col">Trend</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <th scope="row">
                    <Link to={`/organiser/activity/schemes/${encodeURIComponent(s.id)}`}>{s.title}</Link>
                  </th>
                  <td>{n(s.entrants)}</td>
                  <td>{n(s.uploaded)}</td>
                  <td>{n(s.uploads30)}</td>
                  <td>{n(s.accepted30)}</td>
                  <td>{n(s.neverUploaded)}</td>
                  <td>
                    <Sparkline values={s.trend} />
                    <span className="visually-hidden">Uploads each week: {s.trend.join(', ')}</span>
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

export default function Overview() {
  const redirecting = useRequireSignIn();
  const [o, setO] = useState<ActivityOverview | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'none' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (redirecting) return;
    api.get<ActivityOverview>('/organiser/activity').then(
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
  }, [redirecting]);
  if (redirecting) return null;
  return (
    <>
      <PageBanner pill="Organisers" title="Activity" subtitle="How the season is going" art="book" />
      <div className="organiser-page activity-page">
        <p>
          <Link to="/organiser">Back to Organisers</Link>
        </p>
        {state === 'loading' && <p role="status">Loading…</p>}
        {state === 'none' && <Notice tone="warn">This page is for the club's organisers. If you should be one, ask an organiser to add you.</Notice>}
        {state === 'error' && <ErrorSummary message={error} />}
        {o && state === 'ok' && (
          <>
            <Headline o={o} />
            <Weekly weeks={o.weeks} />
            <SchemesTable schemes={o.schemes} />
            <p>
              <Link to="/organiser/activity/members">Members</Link>: who's active, who has gone quiet, and who entered but never uploaded.
            </p>
            {o.usage && <FreePlan usage={o.usage} />}
          </>
        )}
      </div>
    </>
  );
}
