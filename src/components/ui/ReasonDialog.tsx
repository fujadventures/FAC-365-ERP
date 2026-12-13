'use client';

import { useEffect, useState } from 'react';
import { Modal } from './Modal';

export interface ReasonDialogProps {
  open: boolean;
  title: string;
  /** Prompt above the textarea, e.g. "Reason for rejecting this expense". */
  label: string;
  /** Blocks submission when the textarea is blank. */
  required?: boolean;
  confirmLabel?: string;
  /** Tone of the confirm button; rejections use 'danger'. */
  tone?: 'primary' | 'danger';
  onClose: () => void;
  onSubmit: (reason: string) => void;
}

/**
 * The sanctioned replacement for `window.prompt()` in approval flows: the
 * reason is captured in the app, trimmed, and can be made mandatory so a
 * rejection always carries an audit note.
 */
export function ReasonDialog({
  open, title, label, required = true, confirmLabel = 'Confirm', tone = 'danger', onClose, onSubmit,
}: ReasonDialogProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setValue('');
    setError('');
  }, [open]);

  const submit = () => {
    const reason = value.trim();
    if (required && !reason) {
      setError('Please enter a reason before continuing.');
      return;
    }
    onSubmit(reason);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className={tone === 'danger' ? 'btn-danger' : 'btn-primary'}
            onClick={submit}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }} htmlFor="reason-dialog-input">
        {label}
      </label>
      <textarea
        id="reason-dialog-input"
        className="form-input"
        rows={4}
        value={value}
        onChange={e => { setValue(e.target.value); setError(''); }}
        autoFocus
      />
      {error && <p role="alert" style={{ color: 'var(--danger, #A32A22)', fontSize: 12, marginTop: 6 }}>{error}</p>}
    </Modal>
  );
}

export default ReasonDialog;
