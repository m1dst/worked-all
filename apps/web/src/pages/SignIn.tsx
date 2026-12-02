/** Sign in with callsign and access key (004 US1, FR-004). Failures never say which part was wrong. */
import { useState, type FormEvent } from 'react';
import { ApiClientError, Link, RememberKeyCheckbox, useRouter } from '@sdarc/radio-kit/web';
import { ErrorSummary, Field } from '../frame/forms.js';
import { useApp } from '../lib/app-state.js';
import { api, keyStore, type PublicPrincipal } from '../lib/site.js';
import { fieldOf, nextPath, retryText } from './keys.js';

export function SignIn() {
  const { setPrincipal } = useApp();
  const { search, navigate } = useRouter();
  const [callsign, setCallsign] = useState('');
  const [accessKey, setAccessKey] = useState('');
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ callsign?: string; accessKey?: string; form?: string }>({});

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const missing: typeof errors = {};
    if (!callsign.trim()) missing.callsign = 'Enter your callsign.';
    if (!accessKey.trim()) missing.accessKey = 'Enter your access key.';
    setErrors(missing);
    if (missing.callsign || missing.accessKey) return;
    setBusy(true);
    try {
      const r = await api.post<{ principal: PublicPrincipal }>('/auth/login', { callsign, accessKey });
      if (remember) keyStore.remember(r.principal.callsign, accessKey);
      setPrincipal(r.principal);
      navigate(nextPath(search));
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'INVALID_CREDENTIALS' && err.details?.wrongProduct)
        setErrors({ accessKey: "That key belongs to another site (it doesn't start with WA-). Use your Worked All access key." });
      else if (fieldOf(err) === 'callsign') setErrors({ callsign: api.errorText(err) });
      else setErrors({ form: retryText(err) ?? api.errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1 tabIndex={-1}>Sign in</h1>
      <ErrorSummary message={errors.form} />
      <form onSubmit={submit} noValidate className="form">
        <Field
          label="Callsign"
          name="username"
          autoComplete="username"
          autoCapitalize="characters"
          spellCheck={false}
          value={callsign}
          onChange={(e) => setCallsign(e.target.value)}
          error={errors.callsign}
          required
        />
        <Field
          label="Access key"
          name="password"
          type="password"
          autoComplete="current-password"
          spellCheck={false}
          value={accessKey}
          onChange={(e) => setAccessKey(e.target.value)}
          hint="It starts WA- and was shown when you registered. Capitals and dashes don't matter."
          error={errors.accessKey}
          required
        />
        <RememberKeyCheckbox id="signin-remember" checked={remember} onChange={setRemember} />
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p>
        Lost your key? Ask the organiser for a recovery code, then <Link to="/recover">use it here</Link>.
      </p>
      <p>
        New here? <Link to={`/register${search.toString() ? `?${search.toString()}` : ''}`}>Register your callsign</Link>.
      </p>
    </>
  );
}
