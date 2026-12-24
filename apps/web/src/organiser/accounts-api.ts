/** 038: the organiser Accounts API (specs/038-organiser-members/contracts/http.md). */
import { api } from '../lib/site.js';

export type AccountStatus = 'active' | 'suspended' | 'deleted';
export const STATUS_WORDS: Record<AccountStatus, string> = { active: 'Active', suspended: 'Suspended', deleted: 'Deleted' };

export interface AccountRow {
  callsign: string;
  status: AccountStatus;
  organiser: boolean;
  registeredAt: string | null;
  lastSeenAt: string | null;
  matchedAlias: string | null;
}

export interface AccountsList {
  accounts: AccountRow[];
  counts: Record<AccountStatus, number>;
  page: number;
  pageSize: number;
  total: number;
}

export interface AccountsQuery {
  q: string;
  status: AccountStatus | null;
  page: number;
}

/** The query as the address carries it: empty values and page 1 are left out. */
export function accountsSearch(query: Partial<AccountsQuery>): string {
  const s = new URLSearchParams();
  if (query.q) s.set('q', query.q);
  if (query.status) s.set('status', query.status);
  if (query.page && query.page > 1) s.set('page', String(query.page));
  const text = s.toString();
  return text ? `?${text}` : '';
}

export function fetchAccounts(query: AccountsQuery): Promise<AccountsList> {
  return api.get<AccountsList>(`/organiser/accounts${accountsSearch(query)}`);
}

export type ActionRefusal = 'self' | 'target_organiser' | 'not_active' | 'not_suspended' | 'already_deleted';
export type AccountAction = { allowed: true } | { allowed: false; why: ActionRefusal };

export interface AccountDetail {
  account: {
    callsign: string;
    status: AccountStatus;
    organiser: boolean;
    you: boolean;
    registeredAt: string | null;
    lastSeenAt: string | null;
    liveSessions: number;
  };
  aliases: { callsign: string; status: string }[];
  aliasRequests: { callsign: string; status: string; requestedAt: string | null; decidedAt: string | null; reason: string | null }[];
  entries: {
    contestId: string;
    title: string;
    status: string;
    group: string | null;
    declarations: Record<string, unknown>;
  }[];
  uploads: {
    at: string | null;
    completedAt: string | null;
    source: string | null;
    mode: string;
    status: string;
    received: number;
    accepted: number;
    duplicate: number;
    rejected: number;
    removed: number;
  }[];
  history: { at: string | null; action: string; by: string; reason: string | null }[];
  deletion: {
    rescored: { id: string; title: string; status: string }[];
    withdrawn: { id: string; title: string }[];
    kept: { id: string; title: string }[];
  };
  actions: { suspend: AccountAction; restore: AccountAction; delete: AccountAction };
}

const path = (callsign: string) => `/organiser/accounts/${encodeURIComponent(callsign)}`;

export function fetchAccount(callsign: string): Promise<AccountDetail> {
  return api.get<AccountDetail>(path(callsign));
}

export function suspendAccount(callsign: string, reason: string): Promise<unknown> {
  return api.post(`${path(callsign)}/suspend`, { reason });
}

export function restoreAccount(callsign: string, reason: string): Promise<unknown> {
  return api.post(`${path(callsign)}/restore`, { reason });
}

/** 040: make an approved alias the account's main callsign (contracts/api.md). */
export function switchPrimary(account: string, input: { callsign: string; reason: string }): Promise<{ callsign: string; aliases: string[] }> {
  return api.post(`${path(account)}/primary`, input);
}

export function deleteAccount(callsign: string, input: { confirm: string; reason: string }): Promise<unknown> {
  return api.post(`${path(callsign)}/delete`, input);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2 Mar 2027" (UTC), or `fallback` when there's no date. */
export function dayLabel(isoText: string | null, fallback = ''): string {
  if (!isoText) return fallback;
  const d = new Date(isoText);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
