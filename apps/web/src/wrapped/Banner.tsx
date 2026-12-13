/**
 * 029 (contracts/ui.md "Home banner"): a bright banner while a Year on the Air edition is showing.
 * Part of the main chunk, so it stays small; the story itself loads as its own chunk.
 */
import { useEffect, useState } from 'react';
import { Link } from '@sdarc/radio-kit/web';
import { api } from '../lib/site.js';

const KEY = (year: number) => `wa.wrapped.dismissed.${year}`;

function dismissed(year: number): boolean {
  try {
    return window.sessionStorage.getItem(KEY(year)) === '1';
  } catch {
    return false;
  }
}

export function WrappedBanner({ year, callsign, club }: { year: number; callsign: string | null; club: string }) {
  const [hidden, setHidden] = useState(() => dismissed(year));
  // Whether the signed-in member has a story of their own (null while asking).
  const [own, setOwn] = useState<boolean | null>(callsign ? null : false);
  useEffect(() => {
    if (!callsign) return setOwn(false);
    let live = true;
    api.get<{ status: string }>(`/wrapped/${year}/${encodeURIComponent(callsign)}`).then(
      (r) => live && setOwn(r.status === 'ok' || r.status === 'private'),
      () => live && setOwn(false),
    );
    return () => {
      live = false;
    };
  }, [year, callsign]);
  if (hidden || own === null) return null;
  const dismiss = () => {
    try {
      window.sessionStorage.setItem(KEY(year), '1');
    } catch {
      /* storage unavailable: hidden until the page reloads */
    }
    setHidden(true);
  };
  return (
    <aside className="wrap-banner" aria-label="Year on the Air">
      {own ? (
        <Link to={`/wrapped/${year}/${callsign}`}>Your {year} on the air is here</Link>
      ) : (
        <Link to={`/wrapped/${year}`}>{`${club}'s ${year} on the air`}</Link>
      )}
      <button type="button" className="wrap-banner__close" onClick={dismiss}>
        Dismiss
      </button>
    </aside>
  );
}
