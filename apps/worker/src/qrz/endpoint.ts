/**
 * 032: where QRZ requests go (contracts/qrz-api.md). Always QRZ's documented address, except that a
 * request made to this machine (wrangler dev, the e2e server) may use the stand-in in QRZ_API_URL.
 * The scheduled job has no request, so it always calls QRZ.
 */
import { QRZ_LOGBOOK_URL } from '@sdarc/radio-kit/qrz';
import type { WorkerEnv } from '../env.js';

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

export function qrzEndpoint(env: Pick<WorkerEnv, 'QRZ_API_URL'>, requestUrl: string | null): string {
  if (!env.QRZ_API_URL || !requestUrl) return QRZ_LOGBOOK_URL;
  let host: string;
  try {
    host = new URL(requestUrl).hostname;
  } catch {
    return QRZ_LOGBOOK_URL;
  }
  return LOCAL.has(host) ? env.QRZ_API_URL : QRZ_LOGBOOK_URL;
}
