/**
 * 032: QRZ keys kept on this device only (data-model.md "Browser storage"; FR-003). One entry per
 * link, `wa.qrz.<registered callsign>.<link id>`, holding the key and how far this device has pulled.
 * 040: the owner is the callsign the account registered with (`fingerprintCallsign`), which a
 * primary switch never changes; before 040 it was the primary, the same value. The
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
export const deviceKeyName = (owner: string | number, linkId: number) => `${PREFIX}${owner}.${linkId}`;

export function readDeviceKey(owner: string | number, linkId: number): DeviceKey | null {
  try {
    const raw = localStorage.getItem(deviceKeyName(owner, linkId));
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
export function saveDeviceKey(owner: string | number, linkId: number, value: DeviceKey): { remembered: boolean } {
  try {
    localStorage.setItem(deviceKeyName(owner, linkId), JSON.stringify(value));
    return { remembered: true };
  } catch {
    return { remembered: false };
  }
}

/** After a pull: moves this device's position on, if the key is remembered here. */
export function savePosition(owner: string | number, linkId: number, lastLogid: number, lastPullAt: number): void {
  const d = readDeviceKey(owner, linkId);
  if (d) saveDeviceKey(owner, linkId, { ...d, lastLogid: Math.max(d.lastLogid, lastLogid), lastPullAt });
}

/** On Remove, and when the site says the link is gone (404). */
export function forgetDeviceKey(owner: string | number, linkId: number): void {
  try {
    localStorage.removeItem(deviceKeyName(owner, linkId));
  } catch {
    /* nothing kept */
  }
}

/**
 * 040 (research R10): moves any key this device keeps under another of the account's callsigns
 * (its primary or aliases) to the registered callsign, without overwriting one already there.
 * Idempotent, so pages call it before reading keys.
 */
export function adoptDeviceKeys(owner: string, others: readonly string[]): void {
  try {
    const moves: [string, string][] = [];
    for (const other of others) {
      if (other === owner) continue;
      const from = `${PREFIX}${other}.`;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        const id = k?.startsWith(from) ? k.slice(from.length) : null;
        if (k && id && /^\d+$/.test(id)) moves.push([k, `${PREFIX}${owner}.${id}`]);
      }
    }
    for (const [from, to] of moves) {
      const v = localStorage.getItem(from);
      if (v !== null && localStorage.getItem(to) === null) localStorage.setItem(to, v);
      localStorage.removeItem(from);
    }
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

/** Whether this browser lets the site keep anything (a private window or blocked storage won't). */
export function deviceStorageWorks(): boolean {
  try {
    const k = `${PREFIX}probe`;
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}
