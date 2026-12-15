/**
 * 027 T019 (US2; contracts/pages.md): the account page's "Your photo": the current avatar, choosing
 * a photo, the editor, and a photo waiting for approval (which can be withdrawn).
 */
import { useId, useRef, useState, type ChangeEvent } from 'react';
import { ErrorSummary, Notice } from '../frame/forms.js';
import { api, formatUtc } from '../lib/site.js';
import { Avatar } from './Avatar.js';
import { AvatarEditor } from './AvatarEditor.js';
import { loadPhoto } from './load.js';

export interface AvatarStateView {
  approved: number | null;
  waiting: { id: number; submittedAt: string } | null;
  notice: { kind: 'rejected' | 'removed'; reason: string; at: string } | null;
}

export function YourPhoto({ callsign, state, onChanged }: { callsign: string; state: AvatarStateView; onChanged: () => Promise<void> | void }) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const close = () => {
    picture?.close?.();
    setPicture(null);
    if (input.current) input.current.value = '';
  };
  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setError(null);
    setMessage(null);
    if (!file) return;
    try {
      setPicture(await loadPhoto(file));
    } catch (err) {
      setError(api.errorText(err));
      if (input.current) input.current.value = '';
    }
  };
  const save = async (r: { large: string; small: string }) => {
    await api.post('/me/avatar', { large: r.large, small: r.small });
    close();
    setMessage('Saved. Your photo is waiting for an organiser to approve it.');
    await onChanged();
  };
  const dismiss = async () => {
    setError(null);
    try {
      await api.post('/me/avatar/notice/dismiss', {});
      await onChanged();
    } catch (err) {
      setError(api.errorText(err));
    }
  };
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post('/me/avatar/remove', {});
      setConfirming(false);
      setMessage('Your photo has been removed. Your badge shows instead.');
      await onChanged();
    } catch (err) {
      setError(api.errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const withdraw = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post('/me/avatar/withdraw', {});
      setMessage('Your waiting photo has been withdrawn.');
      await onChanged();
    } catch (err) {
      setError(api.errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="acc-photo">
      <h2 id="acc-photo">Your photo</h2>
      <ErrorSummary message={error} />
      {message && <Notice tone="ok">{message}</Notice>}
      {state.notice && (
        <Notice tone="warn">
          An organiser {state.notice.kind === 'rejected' ? 'rejected' : 'removed'} your photo on {formatUtc(state.notice.at)}: {state.notice.reason}{' '}
          <button type="button" className="btn btn--small" onClick={() => void dismiss()}>
            Dismiss
          </button>
        </Notice>
      )}
      {/* Owner, 2026-12-15: the photo beside its text and controls, not stacked under it. */}
      <div className="your-photo">
        <Avatar callsign={callsign} size="large" version={state.approved} />
        <div className="your-photo__body">
          <p>
            {state.approved
              ? 'This is your photo. It shows beside your callsign across the site.'
              : 'You have no photo, so the site shows your badge: the last three characters of your callsign.'}
          </p>
          {!picture && (
            <div className="field">
              <label htmlFor={inputId}>{state.approved || state.waiting ? 'Change photo' : 'Choose a photo'}</label>
              <p className="field__hint" id={`${inputId}-hint`}>
                A photo of yourself, PNG, JPEG or WebP. An organiser approves it before others see it. Details such as where it was taken are removed.
              </p>
              <input
                ref={input}
                id={inputId}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/*"
                aria-describedby={`${inputId}-hint`}
                onChange={(e) => void choose(e)}
              />
            </div>
          )}
          {state.approved &&
            (confirming ? (
              <div className="notice notice--warn" role="group" aria-label="Remove your photo?">
                <p>Remove your photo? It is deleted from the site and everyone sees your badge instead.</p>
                <div className="row">
                  <button type="button" className="btn btn--danger btn--small" disabled={busy} onClick={() => void remove()}>
                    Yes, remove it
                  </button>
                  <button type="button" className="btn btn--small" disabled={busy} onClick={() => setConfirming(false)}>
                    Keep it
                  </button>
                </div>
              </div>
            ) : (
              <p>
                <button type="button" className="btn btn--small" onClick={() => setConfirming(true)}>
                  Remove photo
                </button>
              </p>
            ))}
        </div>
      </div>

      {state.waiting && (
        <div className="entrant-head">
          <img
            className="avatar avatar--large avatar--photo"
            src={`/api/v1/me/avatar/waiting?size=large&id=${state.waiting.id}`}
            alt="Your new photo, waiting for approval"
            width={96}
            height={96}
          />
          <p>
            Waiting for approval since {formatUtc(state.waiting.submittedAt)}. Until an organiser approves it, everyone sees your current{' '}
            {state.approved ? 'photo' : 'badge'}.{' '}
            <button type="button" className="btn btn--small" disabled={busy} onClick={() => void withdraw()}>
              Withdraw this photo
            </button>
          </p>
        </div>
      )}

      {picture && <AvatarEditor picture={picture} onSave={save} onCancel={close} onError={(e) => setError(api.errorText(e))} />}
    </section>
  );
}
