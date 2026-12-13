/**
 * 021 (FR-005): the navy page banner of the club website's competition pages: the page's single h1
 * (focusable, so navigation can move focus to it) and an optional subtitle, over a faint
 * locator-grid texture with a line drawing for the page (HeroArt). No label above the title
 * (owner, 2026-12-13).
 */
import type { ReactNode } from 'react';
import { HeroArt, type HeroArtKind } from './HeroArt.js';

export function PageBanner({ title, subtitle, art = 'globe', children }: { title: ReactNode; subtitle?: ReactNode; art?: HeroArtKind; children?: ReactNode }) {
  return (
    <section className="hero" aria-labelledby="page-title">
      <HeroArt kind={art} />
      <div className="hero__inner">
        <h1 id="page-title" tabIndex={-1}>
          {title}
        </h1>
        {subtitle ? <p className="hero__sub">{subtitle}</p> : null}
        {children}
      </div>
    </section>
  );
}
