/**
 * 021 (US3, FR-022–FR-026): a link to a callsign's QRZ.com page. Portable and prefix parts are
 * dropped the way scoring drops them (radio-kit `baseCallsign`); a value that isn't a callsign gets
 * no link. Opens in a new tab and tells QRZ.com nothing about this site. The site never fetches
 * anything from QRZ.com itself.
 */
import { baseCallsign } from '@sdarc/radio-kit/ham';

export function qrzUrl(callsign: string): string | null {
  const base = baseCallsign(callsign);
  return base ? `https://www.qrz.com/db/${encodeURIComponent(base)}` : null;
}

/**
 * `compact`: a small "QRZ" link to sit beside a callsign that already links within the site.
 * Otherwise the visible text is `children`, or the callsign as shown.
 */
export function QrzLink({ callsign, compact, children }: { callsign: string; compact?: boolean; children?: string }) {
  const base = baseCallsign(callsign);
  const text = compact ? 'QRZ' : (children ?? callsign);
  if (!base) return <>{compact ? null : text}</>;
  // WCAG 2.5.3: the spoken name starts with the visible text.
  const label = compact
    ? `QRZ.com page for ${base} (opens in a new tab)`
    : /QRZ/.test(text)
      ? `${text} (opens in a new tab)`
      : `${text} on QRZ.com (opens in a new tab)`;
  return (
    <a
      className={compact ? 'qrz qrz--compact' : 'qrz'}
      href={`https://www.qrz.com/db/${encodeURIComponent(base)}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
    >
      {text}
    </a>
  );
}
