import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { errorText } from '../../api/client';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Field, FormError, Input } from '../../ui/Field';

/**
 * Asks the administrator for their own password before something that cannot be undone or that changes
 * everyone's limits. `typeToConfirm`, when given, must also be typed. A wrong password is answered with a 403
 * by the server (not a 401), so it shows here and never signs anyone out.
 */
export function PasswordDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  typeToConfirm,
  destructive = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  typeToConfirm?: string;
  destructive?: boolean;
  onConfirm: (password: string) => Promise<unknown>;
}) {
  const [password, setPassword] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = !typeToConfirm || typed.trim() === typeToConfirm;

  const change = (next: boolean) => {
    if (busy) return;
    if (!next) {
      setPassword('');
      setTyped('');
      setError(null);
    }
    onOpenChange(next);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onConfirm(password);
      setPassword('');
      setTyped('');
      onOpenChange(false);
    } catch (err) {
      setError(errorText(err, 'That did not work. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={change}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={() => change(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="admin-password-form" variant={destructive ? 'danger' : 'primary'} loading={busy} disabled={!matches || password === ''}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <form id="admin-password-form" onSubmit={submit} className="space-y-4 text-[14px] text-fg-2">
        <div className="space-y-2.5">{body}</div>
        {typeToConfirm && (
          <div className="space-y-2">
            <label className="block text-[13px] text-fg-2" htmlFor="admin-confirm-text">
              Type <span className="font-mono text-fg">{typeToConfirm}</span> to confirm.
            </label>
            <Input id="admin-confirm-text" className="h-10 text-[14px]" autoComplete="off" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} />
          </div>
        )}
        <Field label="Your password" type="password" autoComplete="current-password" required autoFocus inputClassName="h-10 text-[14px]" value={password} onChange={(e) => setPassword(e.target.value)} />
        <FormError>{error}</FormError>
      </form>
    </Dialog>
  );
}
