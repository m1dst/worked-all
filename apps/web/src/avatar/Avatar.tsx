/**
 * 027 (FR-001, FR-021–FR-023; research R6, R10): an entrant's avatar beside their callsign: the
 * approved photo when there is one (its version in the address, so a change shows at the next load
 * and an unchanged one comes from the browser's cache), otherwise the callsign badge. A photo that
 * fails to load becomes the badge. Always decorative: the callsign is shown as text next to it.
 */
import { useEffect, useState } from 'react';
import { badgeOf } from './badge.js';

const COLOURS = ['blue', 'green', 'purple', 'red', 'teal', 'orange', 'slate', 'pink'] as const;
const PIXELS = { large: 96, small: 28 } as const;
export type AvatarSize = keyof typeof PIXELS;

export function avatarUrl(callsign: string, version: number, size: AvatarSize): string {
  return `/api/v1/avatars/${encodeURIComponent(callsign)}?v=${encodeURIComponent(String(version))}&size=${size}`;
}

export function Avatar({ callsign, size, version }: { callsign: string; size: AvatarSize; version: number | null | undefined }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [callsign, version]);
  if (version != null && !failed) {
    const px = PIXELS[size];
    return (
      <img
        className={`avatar avatar--${size} avatar--photo`}
        src={avatarUrl(callsign, version, size)}
        alt=""
        aria-hidden="true"
        width={px}
        height={px}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
      />
    );
  }
  const b = badgeOf(callsign);
  return (
    <span className={`avatar avatar--${size} avatar--${COLOURS[b.colour]}`} aria-hidden="true">
      {b.text}
    </span>
  );
}
