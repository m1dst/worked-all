/**
 * The site frame (004 FR-036, US3): skip link, navy header with the installation's club name and
 * navigation, the page, and a footer. The session-lost banner offers sign-in and returns the
 * entrant to the same page.
 */
import { useState, type ReactNode } from 'react';
import { Link, useRouter } from '@sdarc/radio-kit/web';
import { useApp } from '../lib/app-state.js';
import { applyThemeChoice, loadThemeChoice, type ThemeChoice } from './theme-choice.js';

function ThemeSwitch() {
  const [choice, setChoice] = useState<ThemeChoice>(loadThemeChoice);
  return (
    <label className="theme-switch">
      <span>Colours</span>
      <select
        value={choice}
        onChange={(e) => {
          const c = e.target.value as ThemeChoice;
          setChoice(c);
          applyThemeChoice(c);
        }}
      >
        <option value="system">Match my device</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}

function Header() {
  const { config, principal } = useApp();
  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link to="/" className="brand">
          <span className="brand__club">{config?.clubName ?? 'Club'}</span>
          <span className="brand__name">Worked All</span>
        </Link>
        <nav aria-label="Main" className="site-nav">
          <ul>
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
              </>
            ) : (
              <>
                <li>
                  <Link to="/signin">Sign in</Link>
                </li>
                <li>
                  <Link to="/register">Register</Link>
                </li>
              </>
            )}
          </ul>
        </nav>
        <ThemeSwitch />
      </div>
    </header>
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
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header />
      <SessionLostBanner />
      <main id="main" tabIndex={-1} className="page">
        {children}
      </main>
      <footer className="site-footer">
        <p>Worked All is open-source software (MIT licence). Scores are calculated from the contest's published rules.</p>
        <p>
          <Link to="/playground">Rules playground</Link>
        </p>
      </footer>
    </>
  );
}
