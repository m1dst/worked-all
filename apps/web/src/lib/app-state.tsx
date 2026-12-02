/**
 * Site-wide state (004 T030): the installation's config and who is signed in. On start it loads
 * `/config` and `/auth/me`; with no session but a key remembered on this device it signs in with it
 * (forgetting the key if the server refuses it). Hooks are all called before any conditional return
 * (War Machines' profile page broke this; research R13).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiClientError } from '@sdarc/radio-kit/web';
import { api, keyStore, type PublicPrincipal, type SiteConfig } from './site.js';

interface AppState {
  config: SiteConfig | null;
  principal: PublicPrincipal | null;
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
    try {
      const [cfg, me] = await Promise.all([api.get<SiteConfig>('/config'), api.get<{ authenticated: boolean; principal: PublicPrincipal | null }>('/auth/me')]);
      setConfig(cfg);
      setPrincipalState(me.principal ?? (await signInWithRememberedKey()));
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
        void signInWithRememberedKey().then((p) => {
          setPrincipalState(p);
          if (!p) setSessionLost(true);
        });
      }),
    [signInWithRememberedKey],
  );

  const setPrincipal = useCallback((p: PublicPrincipal | null) => {
    setPrincipalState(p);
    if (p) setSessionLost(false);
  }, []);
  const dismissSessionLost = useCallback(() => setSessionLost(false), []);

  const value = useMemo(
    () => ({ config, principal, loading, error, sessionLost, setPrincipal, refresh, dismissSessionLost }),
    [config, principal, loading, error, sessionLost, setPrincipal, refresh, dismissSessionLost],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const s = useContext(Ctx);
  if (!s) throw new Error('useApp outside AppStateProvider');
  return s;
}
