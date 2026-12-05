/**
 * 021 (FR-005): the navy page banner of the club website's competition pages: a small frosted label,
 * the page's single h1 (focusable, so navigation can move focus to it) and an optional subtitle, over
 * a faint locator-grid texture with a line drawing for the page (HeroArt).
 */
import type { ReactNode } from 'react';
import { HeroArt, type HeroArtKind } from './HeroArt.js';

export function PageBanner({
  pill,
  title,
  subtitle,
  art = 'globe',
  children,
}: {
  pill: string;
  title: ReactNode;
  subtitle?: ReactNode;
  art?: HeroArtKind;
  children?: ReactNode;
}) {
  return (
    <section className="hero" aria-labelledby="page-title">
      <HeroArt kind={art} />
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
