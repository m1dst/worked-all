/**
 * Site-wide state (004 T030): the installation's config and who is signed in. On start it loads
 * `/config` and `/auth/me`; with no session but a key remembered on this device it signs in with it
 * (forgetting the key if the server refuses it). Hooks are all called before any conditional return
 * (War Machines' profile page broke this; research R13).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiClientError } from '@sdarc/radio-kit/web';
import { api, keyStore, type PublicPrincipal, type SiteConfig } from './site.js';

/** 024: whether the signed-in entrant is an organiser, and how many things are waiting. */
export interface Roles {
  organiser: boolean;
  waiting?: number;
  /** 027: the signed-in entrant's approved photo version, for the header (null: their badge). */
  avatar?: number | null;
}

const ROLES_EVERY_MS = 5 * 60_000;

interface AppState {
  config: SiteConfig | null;
  principal: PublicPrincipal | null;
  roles: Roles | null;
  refreshRoles: () => Promise<void>;
  loading: boolean;
  error: string | null;
  sessionLost: boolean;
  setPrincipal: (p: PublicPrincipal | null) => void;
  refresh: () => Promise<void>;
  dismissSessionLost: () => void;
}

const Ctx = createContext<AppState | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<SiteConfig | null>(null);
  const [principal, setPrincipalState] = useState<PublicPrincipal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sessionLost, setSessionLost] = useState(false);
  const [roles, setRoles] = useState<Roles | null>(null);
  // Counts sign-ins and sign-outs made on this page. A session check that started before one of them
  // (the first `/auth/me` on load, say) is stale by the time it answers, so its answer is dropped:
  // otherwise a quick sign-in is overwritten by "signed out" and the next page sends the visitor back.
  const principalChanges = useRef(0);

  const signInWithRememberedKey = useCallback(async (): Promise<PublicPrincipal | null> => {
    const remembered = keyStore.load();
    if (!remembered) return null;
    try {
      const r = await api.post<{ principal: PublicPrincipal }>('/auth/login', { callsign: remembered.callsign, accessKey: remembered.accessKey });
      return r.principal;
    } catch (e) {
      if (e instanceof ApiClientError && e.code === 'INVALID_CREDENTIALS') keyStore.forget();
      return null;
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    const changes = principalChanges.current;
    try {
      const [cfg, me] = await Promise.all([api.get<SiteConfig>('/config'), api.get<{ authenticated: boolean; principal: PublicPrincipal | null }>('/auth/me')]);
      setConfig(cfg);
      const p = me.principal ?? (await signInWithRememberedKey());
      if (principalChanges.current === changes) setPrincipalState(p);
      setError(null);
    } catch (e) {
      setError(api.errorText(e));
    } finally {
      setLoading(false);
    }
  }, [signInWithRememberedKey]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(
    () =>
      api.onSessionLost(() => {
        const changes = principalChanges.current;
        void signInWithRememberedKey().then((p) => {
          if (principalChanges.current !== changes) return;
          setPrincipalState(p);
          if (!p) setSessionLost(true);
        });
      }),
    [signInWithRememberedKey],
  );

  // 024: the organiser link and its count, read after sign-in and every five minutes while visible.
  const refreshRoles = useCallback(async () => {
    if (!principal) {
      setRoles(null);
      return;
    }
    try {
      setRoles(await api.get<Roles>('/me/roles'));
    } catch {
      setRoles(null);
    }
  }, [principal]);
  useEffect(() => {
    void refreshRoles();
    if (!principal) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void refreshRoles();
    }, ROLES_EVERY_MS);
    return () => clearInterval(t);
  }, [principal, refreshRoles]);

  // 040 (research R2): a key remembered under a callsign that is now one of this account's aliases
  // (the old primary after a switch) is relabelled to the primary. A key remembered for another
  // account on this device is left alone.
  useEffect(() => {
    if (!principal) return;
    const remembered = keyStore.load();
    if (remembered && remembered.callsign !== principal.callsign && principal.aliases.includes(remembered.callsign))
      keyStore.remember(principal.callsign, remembered.accessKey);
  }, [principal]);

  const setPrincipal = useCallback((p: PublicPrincipal | null) => {
    principalChanges.current++;
    setPrincipalState(p);
    if (p) setSessionLost(false);
  }, []);
  const dismissSessionLost = useCallback(() => setSessionLost(false), []);

  const value = useMemo(
    () => ({ config, principal, roles, refreshRoles, loading, error, sessionLost, setPrincipal, refresh, dismissSessionLost }),
    [config, principal, roles, refreshRoles, loading, error, sessionLost, setPrincipal, refresh, dismissSessionLost],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** 033: the site's config where there is one (null before it loads, or outside the app). */
export function useConfig(): SiteConfig | null {
  return useContext(Ctx)?.config ?? null;
}

export function useApp(): AppState {
  const s = useContext(Ctx);
  if (!s) throw new Error('useApp outside AppStateProvider');
  return s;
}
