/**
 * 021 (FR-005): the navy page banner of the club website's competition pages: a small frosted label,
 * the page's single h1 (focusable, so navigation can move focus to it) and an optional subtitle.
 */
import type { ReactNode } from 'react';

export function PageBanner({ pill, title, subtitle, children }: { pill: string; title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <section className="hero" aria-labelledby="page-title">
      <div className="hero__inner">
        <p className="hero__pill">{pill}</p>
        <h1 id="page-title" tabIndex={-1}>
          {title}
        </h1>
        {subtitle ? <p className="hero__sub">{subtitle}</p> : null}
        {children}
      </div>
    </section>
  );
}
