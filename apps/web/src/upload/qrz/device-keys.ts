/**
 * 032: QRZ keys kept on this device only (data-model.md "Browser storage"; FR-003). One entry per
 * link, `wa.qrz.<player id>.<link id>`, holding the key and how far this device has pulled. The
 * site never sees these except as the key sent through the relay for one read. Every access
 * tolerates storage being unavailable: then the key works for this visit and isn't remembered.
 */

export interface DeviceKey {
  key: string;
  /** The highest QRZ log id this device has sent; 0 before the first pull. */
  lastLogid: number;
  lastPullAt: number | null;
}

const PREFIX = 'wa.qrz.';
export const deviceKeyName = (playerId: number, linkId: number) => `${PREFIX}${playerId}.${linkId}`;

export function readDeviceKey(playerId: number, linkId: number): DeviceKey | null {
  try {
    const raw = localStorage.getItem(deviceKeyName(playerId, linkId));
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<DeviceKey>;
    if (typeof d.key !== 'string' || !d.key) return null;
    return {
      key: d.key,
      lastLogid: Number.isSafeInteger(d.lastLogid) && (d.lastLogid as number) >= 0 ? (d.lastLogid as number) : 0,
      lastPullAt: typeof d.lastPullAt === 'number' ? d.lastPullAt : null,
    };
  } catch {
    return null;
  }
}

/** Keeps the key (and position) on this device; `remembered: false` when storage refuses. */
export function saveDeviceKey(playerId: number, linkId: number, value: DeviceKey): { remembered: boolean } {
  try {
    localStorage.setItem(deviceKeyName(playerId, linkId), JSON.stringify(value));
    return { remembered: true };
  } catch {
    return { remembered: false };
  }
}

/** After a pull: moves this device's position on, if the key is remembered here. */
export function savePosition(playerId: number, linkId: number, lastLogid: number, lastPullAt: number): void {
  const d = readDeviceKey(playerId, linkId);
  if (d) saveDeviceKey(playerId, linkId, { ...d, lastLogid: Math.max(d.lastLogid, lastLogid), lastPullAt });
}

/** On Remove, and when the site says the link is gone (404). */
export function forgetDeviceKey(playerId: number, linkId: number): void {
  try {
    localStorage.removeItem(deviceKeyName(playerId, linkId));
  } catch {
    /* nothing kept */
  }
}

/** On sign-out and account deletion: every QRZ key on this device, for any member. */
export function forgetQrzKeys(): void {
  try {
    const names: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) names.push(k);
    }
    for (const k of names) localStorage.removeItem(k);
  } catch {
    /* nothing kept */
  }
}
