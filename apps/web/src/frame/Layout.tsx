/**
 * The site frame (004 FR-036, US3; 021 restyle): skip link, a white sticky header with the club's
 * logo (or name) and navigation, a menu button at narrow widths, the page, and a dark footer. The
 * session-lost banner offers sign-in and returns the entrant to the same page.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useRouter } from '@sdarc/radio-kit/web';
import { useApp } from '../lib/app-state.js';
import { BrandMark } from './BrandMark.js';
import { api, formatUtc, type SiteConfig } from '../lib/site.js';

/** 021 (US2, FR-020): the club's logo on a light plate, linked to its website; the name when there's no logo or it fails. */
export function BrandLogo({ config }: { config: SiteConfig | null }) {
  const [failed, setFailed] = useState(false);
  const name = config?.clubName ?? 'Club';
  const logo = config?.clubLogoUrl && !failed ? config.clubLogoUrl : null;
  useEffect(() => setFailed(false), [config?.clubLogoUrl]);
  if (!logo) return <span className="brand__club">{name}</span>;
  const img = <img className="brand__logo" src={logo} alt={name} onError={() => setFailed(true)} />;
  return config?.clubUrl ? (
    <a className="brand__plate" href={config.clubUrl} rel="noopener">
      {img}
    </a>
  ) : (
    <span className="brand__plate">{img}</span>
  );
}

function Header() {
  const { config, principal, roles } = useApp();
  const { path } = useRouter();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(true);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  const hasLogo = Boolean(config?.clubLogoUrl);
  return (
    <header className="site-header">
      {/* First in the header, so the sticky header never covers it (WCAG 2.4.11; 021). */}
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="site-header__inner">
        <div className="brand">
          <BrandLogo config={config} />
          <Link to="/" className="brand__name">
            <BrandMark />
            {hasLogo ? <span className="visually-hidden">{config?.clubName} </span> : null}
            Worked All
          </Link>
        </div>
        <button
          ref={button}
          type="button"
          className="menu-button"
          aria-expanded={open}
          aria-controls="site-menu"
          onClick={() => (open ? close(false) : setOpen(true))}
        >
          <span className="menu-button__bars" aria-hidden="true" />
          Menu
        </button>
        <nav id="site-menu" aria-label="Main" className={open ? 'site-nav site-nav--open' : 'site-nav'}>
          <ul onClick={(e) => (e.target as HTMLElement).closest('a') && close(false)}>
            <li>
              <Link to="/">Contests</Link>
            </li>
            <li>
              <Link to="/hall-of-fame">Hall of Fame</Link>
            </li>
            <li>
              <Link to="/help">Help</Link>
            </li>
            {principal ? (
              <>
                <li>
                  <Link to="/upload">Upload a log</Link>
                </li>
                <li>
                  <Link to="/account">
                    Account <span className="nav-call">({principal.callsign})</span>
                  </Link>
                </li>
                {roles?.organiser && (
                  <li>
                    {/* 024: the visible count is part of the name ("Organiser 2 waiting"; label in name). */}
                    <Link to="/organiser">
                      Organiser
                      {roles.waiting ? ' ' : null}
                      {roles.waiting ? (
                        <span className="nav-badge">
                          {roles.waiting}
                          <span className="visually-hidden"> waiting</span>
                        </span>
                      ) : null}
                    </Link>
                  </li>
                )}
              </>
            ) : (
              <>
                <li>
                  <Link to="/signin">Sign in</Link>
                </li>
                <li className="site-nav__cta">
                  <Link to="/register" className="btn btn--cta btn--small">
                    Register
                  </Link>
                </li>
              </>
            )}
          </ul>
        </nav>
      </div>
    </header>
  );
}

interface VersionInfo {
  version: string;
  build: string | null;
  builtAt?: string | null;
}

/** 021 (US4, FR-027–FR-030): the footer, adopted from War Machines and made configurable. */
function Footer() {
  const { config } = useApp();
  const [v, setV] = useState<VersionInfo | null>(null);
  useEffect(() => {
    let live = true;
    api.get<VersionInfo>('/version').then(
      (x) => live && setV(x),
      () => live && setV(null),
    );
    return () => {
      live = false;
    };
  }, []);
  const source = config?.sourceUrl?.replace(/\/+$/, '') ?? null;
  const sha = v?.build ? v.build.split('-')[0]! : null;
  const invite = config?.clubInvite ?? null;
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <section aria-labelledby="footer-club">
          <h2 id="footer-club" className="site-footer__title">
            {config?.clubUrl ? (
              <a href={config.clubUrl} rel="noopener">
                {config.clubName}
              </a>
            ) : (
              (config?.clubName ?? 'Club')
            )}
          </h2>
          <p>Club contests and awards, scored from the published rules.</p>
          {invite ? (
            <p>
              Would your club like to run Worked All?{' '}
              {invite.kind === 'email' ? (
                <>
                  Email <a href={`mailto:${invite.value}?subject=${encodeURIComponent('Worked All for our club')}`}>{invite.value}</a>.
                </>
              ) : (
                <a href={invite.value} rel="noopener">
                  Get in touch
                </a>
              )}
            </p>
          ) : null}
        </section>
        <section aria-labelledby="footer-site">
          <h2 id="footer-site" className="site-footer__title">
            The site
          </h2>
          <ul className="site-footer__links">
            <li>
              <Link to="/help">Help, rules and privacy</Link>
            </li>
            <li>
              <Link to="/hall-of-fame">Hall of Fame</Link>
            </li>
            <li>
              <Link to="/playground">Rules playground</Link>
            </li>
          </ul>
        </section>
        <section aria-labelledby="footer-about">
          <h2 id="footer-about" className="site-footer__title">
            About
          </h2>
          <p>
            {source ? (
              <a href={source} rel="noopener">
                Worked All
              </a>
            ) : (
              'Worked All'
            )}{' '}
            is open-source software (MIT licence).
          </p>
          <p>Times in UTC.</p>
          {v ? (
            <p className="site-footer__version">
              Version {v.version}
              {sha ? (
                <>
                  {' '}
                  (
                  {source ? (
                    <a href={`${source}/commit/${sha}`} rel="noopener">
                      {sha}
                    </a>
                  ) : (
                    sha
                  )}
                  )
                </>
              ) : null}
              {v.builtAt ? <> · built {formatUtc(v.builtAt)}</> : null}
            </p>
          ) : null}
        </section>
      </div>
    </footer>
  );
}

function SessionLostBanner() {
  const { sessionLost, dismissSessionLost } = useApp();
  const { path, navigate } = useRouter();
  if (!sessionLost) return null;
  return (
    <div className="banner banner--warn" role="alert">
      <p>Your session has ended, so you're signed out. Sign in again to carry on where you were.</p>
      <div className="row">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => {
            dismissSessionLost();
            navigate(`/signin?next=${encodeURIComponent(path)}`);
          }}
        >
          Sign in again
        </button>
        <button type="button" className="btn" onClick={dismissSessionLost}>
          Dismiss
        </button>
      </div>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <Header />
      <SessionLostBanner />
      <main id="main" tabIndex={-1} className="page">
        {children}
      </main>
      <Footer />
    </>
  );
}
