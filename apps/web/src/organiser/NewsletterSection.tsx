/** 031 (contracts/ui.md "On the Organiser page"): the weekly newsletter's section. */
import { useEffect, useState } from 'react';
import { Link } from '@sdarc/radio-kit/web';
import { ErrorSummary } from '../frame/forms.js';
import { api } from '../lib/site.js';
import { stateLine, useGuideUrl, type NewsletterOverview } from './newsletter-api.js';

export function NewsletterSection() {
  const [o, setO] = useState<NewsletterOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const guide = useGuideUrl();
  useEffect(() => {
    api.get<NewsletterOverview>('/organiser/newsletter').then(setO, (e) => setError(api.errorText(e)));
  }, []);
  return (
    <section className="card organiser-section organiser-section--half" aria-labelledby="org-newsletter" id="newsletter">
      <h2 id="org-newsletter">Weekly newsletter</h2>
      <ErrorSummary message={error} />
      {!o && !error && <p role="status">Loading…</p>}
      {o && !o.email.available && (
        <p>
          Email isn't set up on this site, so the newsletter can't be sent.{' '}
          {guide ? <a href={guide}>How to set it up</a> : 'The organiser guide explains how to set it up.'}
        </p>
      )}
      {o && o.email.available && !o.address.set && (
        <p>
          No newsletter is sent until you set the mailing list's address. <Link to="/organiser/newsletter">Set it up</Link>
        </p>
      )}
      {o && o.email.available && o.address.set && (
        <>
          <dl className="facts">
            <dt>Goes to</dt>
            <dd>{o.address.masked}</dd>
            <dt>When</dt>
            <dd>Every Monday at 07:00 UTC</dd>
            <dt>This week</dt>
            <dd>{stateLine(o)}</dd>
          </dl>
          <p>
            <Link to="/organiser/newsletter" className="btn btn--small">
              Preview and settings
            </Link>
          </p>
        </>
      )}
    </section>
  );
}
