import { useEffect } from 'react';
import { useRouter } from '@sdarc/radio-kit/web';
import { useApp } from './app-state.js';

/** Sends a signed-out visitor to sign in, coming back to `path` afterwards. Returns true while redirecting. */
export function useRequireSignIn(): boolean {
  const { principal, loading } = useApp();
  const { path, search, navigate } = useRouter();
  const redirect = !loading && !principal;
  useEffect(() => {
    if (redirect) {
      const q = search.toString();
      navigate(`/signin?next=${encodeURIComponent(path + (q ? `?${q}` : ''))}`, { replace: true });
    }
  }, [redirect, path, search, navigate]);
  return loading || redirect;
}
