/** 029 (contracts/ui.md "The player"): the last card's links and "Copy my link". */
import { useState } from 'react';
import { Link } from '@sdarc/radio-kit/web';

export function StoryActions({ year, callsign, viewer, onShareYear }: { year: number; callsign: string; viewer: string | null; onShareYear?: () => void }) {
  const own = viewer === callsign;
  const [copied, setCopied] = useState<'yes' | 'manual' | null>(null);
  const url = `${window.location.origin}/wrapped/${year}/${callsign}`;
  const copy = async () => {
    try {
      if (!navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(url);
      setCopied('yes');
    } catch {
      setCopied('manual');
    }
  };
  return (
    <div className="wrap-actions">
      {own && (
        <>
          {onShareYear && (
            <button type="button" className="btn btn--primary wrap-button" onClick={onShareYear}>
              Share my year
            </button>
          )}
          <button type="button" className="btn wrap-button" onClick={() => void copy()}>
            Copy my link
          </button>
          {copied === 'manual' && (
            <label className="wrap-copy">
              Your link
              <input type="text" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
            </label>
          )}
          <p role="status" className="wrap-line">
            {copied === 'yes' ? 'Link copied.' : ''}
          </p>
        </>
      )}
      {!own && <Link to={`/wrapped/${year}`}>See the club's year</Link>}
      {!own && viewer && <Link to={`/wrapped/${year}/${viewer}`}>See your own</Link>}
    </div>
  );
}
