/** 031 (contracts/http.md): the newsletter overview as the organiser pages read it, and its wording. */
import { useApp } from '../lib/app-state.js';

export type IssueState = 'preparing' | 'prepared' | 'held' | 'sent' | 'failed' | 'skipped';

export interface NewsletterOverview {
  email: { available: boolean };
  address: { set: boolean; masked: string | null; status: 'ok' | 'unverified' | 'failed' | null };
  quiet: 'skip' | 'short';
  note: { week: string; text: string } | null;
  noteWeek: string;
  issue: {
    week: string;
    state: IssueState;
    gatheredAt: string | null;
    subject: string | null;
    sentAt: string | null;
    heldBy: string | null;
    reason: string | null;
    failure: string | null;
  } | null;
  last: { week: string; state: IssueState; sentAt: string | null } | null;
  nextSend: string;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Monday 8 March at 07:00 UTC". */
export function longUtc(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} at ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}

/** The issue's state in a line (contracts/ui.md). */
export function stateLine(o: NewsletterOverview): string {
  const i = o.issue;
  if (!i || i.state === 'sent') {
    const sent = i?.state === 'sent' && i.sentAt ? `Sent ${longUtc(i.sentAt)}. ` : '';
    return `${sent}Next issue: ${longUtc(o.nextSend)}.`;
  }
  switch (i.state) {
    case 'preparing':
      return 'This week’s issue is being gathered.';
    case 'prepared':
      return `This week’s issue is ready and goes out ${longUtc(o.nextSend)}.`;
    case 'held':
      return `Held by ${i.heldBy?.replace(/^organiser:/, '') ?? 'an organiser'}: ${i.reason ?? ''}`;
    case 'failed':
      return `Sending failed: ${i.failure ?? 'unknown error'}.`;
    case 'skipped':
      return `A quiet week: nothing was sent. Next issue: ${longUtc(o.nextSend)}.`;
  }
}

/** Where the newsletter's setup guide is, when the site names its source. */
export function useGuideUrl(anchor = 'weekly-newsletter'): string | null {
  const { config } = useApp();
  const source = config?.sourceUrl?.replace(/\/+$/, '') ?? null;
  return source && /^https:\/\/github\.com\//.test(source) ? `${source}/blob/main/docs/OPERATIONS.md#${anchor}` : null;
}
