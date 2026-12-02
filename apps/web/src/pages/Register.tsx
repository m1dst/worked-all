/** Register a callsign (004 US1, FR-001–FR-003, FR-039): the key is shown once, then the entrant carries on. */
import { useCallback, useState, type FormEvent } from 'react';
import { KeyDialog, Link, useRouter } from '@sdarc/radio-kit/web';
import { ErrorSummary, Field } from '../frame/forms.js';
import { Turnstile } from '../frame/Turnstile.js';
import { useApp } from '../lib/app-state.js';
import { api, keyStore, type PublicPrincipal } from '../lib/site.js';
import { fieldOf, keyDownload, nextPath, retryText } from './keys.js';

export function Register() {
  const { config, setPrincipal } = useApp();
  const { search, navigate } = useRouter();
  const [callsign, setCallsign] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [issued, setIssued] = useState<{ principal: PublicPrincipal; accessKey: string } | null>(null);
  const onToken = useCallback((t: string | null) => setToken(t), []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFieldError(null);
    setFormError(null);
    if (!callsign.trim()) {
      setFieldError('Enter your callsign.');
      return;
    }
    setBusy(true);
    try {
      const r = await api.post<{ principal: PublicPrincipal; accessKey: string }>('/auth/register', { callsign, ...(token ? { turnstileToken: token } : {}) });
      setIssued(r);
    } catch (err) {
      const text = retryText(err) ?? api.errorText(err);
      if (fieldOf(err) === 'callsign') setFieldError(text);
      else setFormError(text);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1 tabIndex={-1}>Register</h1>
      <p>
        Claim your callsign once. You'll get an access key, shown only once, which you use with your callsign to sign in on any device. There's no password and
        no email.
      </p>
      {config?.registrationMode === 'closed' && <p className="notice notice--warn">Registration is closed at the moment. Please contact the organiser.</p>}
      <ErrorSummary message={formError} />
      <form onSubmit={submit} noValidate className="form">
        <Field
          label="Your callsign"
          name="callsign"
          autoComplete="username"
          autoCapitalize="characters"
          spellCheck={false}
          value={callsign}
          onChange={(e) => setCallsign(e.target.value)}
          hint="For example G4ABC. A /P or /M suffix is removed. Check you've typed a zero (0), not the letter O."
          error={fieldError}
          required
        />
        <Turnstile siteKey={config?.turnstileSiteKey} onToken={onToken} />
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? 'Registering…' : 'Register'}
        </button>
      </form>
      <p>
        Already registered? <Link to={`/signin${search.toString() ? `?${search.toString()}` : ''}`}>Sign in</Link>.
      </p>
      {issued && (
        <KeyDialog
          callsign={issued.principal.callsign}
          accessKey={issued.accessKey}
          store={keyStore}
          download={keyDownload(issued.principal.callsign)}
          passwordManager
          onConfirm={() => {
            setPrincipal(issued.principal);
            navigate(nextPath(search));
          }}
        />
      )}
    </>
  );
}
