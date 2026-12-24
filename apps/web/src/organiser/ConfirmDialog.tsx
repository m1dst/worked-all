/**
 * 024 (contracts/ui.md "Shared rules"): every organiser action that changes something goes through
 * this dialog: a reason for the audit trail and, for weighty actions, the target typed again
 * (a contest id or a callsign). A native <dialog> with a labelled heading; focus returns to the
 * button that opened it; Escape cancels. Refusals from the server show inside the dialog.
 */
import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ErrorSummary, Field } from '../frame/forms.js';
import { api } from '../lib/site.js';

export interface ConfirmDialogProps {
  /** The button that opens it. */
  label: string;
  /** Read out after the label but not shown, to tell apart buttons with the same label (040). */
  hiddenLabel?: string;
  title: string;
  children?: ReactNode;
  /** Ask for this to be typed (case-insensitive) before the action runs. */
  typed?: string | undefined;
  /** The action's button inside the dialog (default: the opener's label). */
  confirmLabel?: string;
  danger?: boolean;
  small?: boolean;
  disabled?: boolean;
  /** Extra fields, rendered above the reason. */
  fields?: ReactNode;
  onConfirm: (input: { reason: string; confirm: string }) => Promise<unknown>;
}

export function ConfirmDialog({ label, hiddenLabel, title, children, typed, confirmLabel, danger, small, disabled, fields, onConfirm }: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const open = () => {
    setReason('');
    setConfirm('');
    setError(null);
    const d = ref.current;
    if (d && typeof d.showModal === 'function') d.showModal();
    else d?.setAttribute('open', '');
  };
  const close = () => {
    ref.current?.close?.();
    ref.current?.removeAttribute('open');
    opener.current?.focus();
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return setError('Give a reason; it goes in the audit trail.');
    if (typed && confirm.trim().toUpperCase() !== typed.toUpperCase()) return setError(`Type ${typed} to confirm.`);
    setBusy(true);
    try {
      await onConfirm({ reason: reason.trim(), confirm: confirm.trim() });
      close();
    } catch (err) {
      setError(api.errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const btn = `btn${danger ? ' btn--danger' : ''}${small ? ' btn--small' : ''}`;
  return (
    <>
      <button ref={opener} type="button" className={btn} onClick={open} disabled={disabled}>
        {label}
        {hiddenLabel && <span className="visually-hidden"> ({hiddenLabel})</span>}
      </button>
      <dialog ref={ref} className="dialog" aria-labelledby={`${id}-t`} onCancel={() => opener.current?.focus()}>
        <form onSubmit={submit} noValidate>
          <h2 id={`${id}-t`} className="h3">
            {title}
          </h2>
          {children}
          <ErrorSummary message={error} />
          {fields}
          <Field
            label="Reason (for the audit trail)"
            name="reason"
            autoComplete="off"
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {typed && (
            <Field
              label={`Type ${typed} to confirm`}
              name="confirm"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          )}
          <div className="row">
            <button type="submit" className={`btn${danger ? ' btn--danger' : ' btn--primary'}`} disabled={busy}>
              {confirmLabel ?? label}
            </button>
            <button type="button" className="btn" onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
