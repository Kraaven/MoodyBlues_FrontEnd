import { useId, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ACCOUNT_KEY,
  deleteAccount,
  emailMatches,
  newEmailProblem,
  startExportDownload,
  signOutEverywhere,
  useChangePassword,
  useStartEmailChange,
  useVerifyEmailChange,
} from '../../account/accountApi';
import { perItemLimits, usageRows } from '../../account/usage';
import { errorText } from '../../api/client';
import type { AccountResponse } from '../../api/types';
import { useAuth } from '../../auth/useAuth';
import { formatDateTime } from '../../lib/format';
import { Button } from '../../ui/Button';
import { CodeField } from '../../ui/CodeField';
import { ConfirmDialog, Dialog } from '../../ui/Dialog';
import { Field, FormError } from '../../ui/Field';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { ResendCode } from '../auth/ResendCode';

/** One titled block of the account page. */
export function Card({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-[var(--radius-card)] border border-rule bg-ink-1 p-5 sm:p-6">
      <h2 id={id} className="text-[16px] font-semibold text-fg">
        {title}
      </h2>
      {description && <p className="mt-1 text-[13px] text-fg-3">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

// ---- Account and usage -----------------------------------------------------------------------

export function AccountInfo({ account }: { account: AccountResponse }) {
  const rows = usageRows(account);
  return (
    <>
      <Card title="Account">
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-[12px] text-fg-3">Email</dt>
            <dd className="mt-0.5 break-all text-[14px] text-fg">{account.email}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-fg-3">Role</dt>
            <dd className="mt-0.5 text-[14px] text-fg">{account.isAdmin ? 'Administrator' : 'Member'}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-fg-3">Created</dt>
            <dd className="mt-0.5 text-[14px] text-fg">{formatDateTime(account.createdAtUtc)}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-fg-3">Terms accepted</dt>
            <dd className="mt-0.5 text-[14px] text-fg">{account.termsAcceptedAtUtc ? formatDateTime(account.termsAcceptedAtUtc) : 'Not recorded'}</dd>
          </div>
        </dl>
      </Card>

      <Card title="Usage" description="What this account uses against its limits. Ask the administrator if you need more.">
        <ul aria-label="Usage against limits" className="space-y-4">
          {rows.map((r) => (
            <li key={r.label}>
              <div className="flex items-baseline justify-between gap-3 text-[14px]">
                <span className="text-fg">{r.label}</span>
                <span className="tabular text-fg-2">{r.limit ? `${r.used} / ${r.limit}` : `${r.used} · no limit`}</span>
              </div>
              <div
                role="meter"
                aria-label={r.label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={r.fraction === null ? undefined : Math.round(r.fraction * 100)}
                className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-4"
              >
                <div
                  className={cn('h-full rounded-full', r.fraction !== null && r.fraction >= 1 ? 'bg-danger' : r.fraction !== null && r.fraction >= 0.85 ? 'bg-caution' : 'bg-accent')}
                  style={{ width: `${Math.round((r.fraction ?? 0) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
        <dl className="mt-6 grid gap-x-6 gap-y-3 border-t border-rule pt-4 sm:grid-cols-2">
          {perItemLimits(account.limits).map((l) => (
            <div key={l.label}>
              <dt className="text-[12px] text-fg-3">{l.label}</dt>
              <dd className="tabular mt-0.5 text-[14px] text-fg">{l.value}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </>
  );
}

// ---- Password --------------------------------------------------------------------------------

export function PasswordCard() {
  const change = useChangePassword();
  const { adoptSession } = useAuth();
  const notify = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const mismatch = again !== '' && again !== next ? 'The passwords do not match.' : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (next !== again) return;
    change.mutate(
      { currentPassword: current, newPassword: next },
      {
        onSuccess: (user) => {
          adoptSession(user);
          setCurrent('');
          setNext('');
          setAgain('');
          notify('Password changed. Your other devices were signed out.');
        },
      },
    );
  };

  return (
    <Card title="Change password" description="Changing it signs out every other device.">
      <form onSubmit={submit} className="space-y-5">
        <Field label="Current password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} inputClassName="h-11 text-[14px]" />
        <Field label="New password" type="password" autoComplete="new-password" required minLength={8} hint="At least 8 characters." value={next} onChange={(e) => setNext(e.target.value)} inputClassName="h-11 text-[14px]" />
        <Field label="Repeat new password" type="password" autoComplete="new-password" required error={mismatch} value={again} onChange={(e) => setAgain(e.target.value)} inputClassName="h-11 text-[14px]" />
        <FormError>{change.isError ? errorText(change.error) : null}</FormError>
        <Button type="submit" loading={change.isPending} disabled={!current || next.length < 8 || next !== again}>
          Change password
        </Button>
      </form>
    </Card>
  );
}

// ---- Email -----------------------------------------------------------------------------------

export function EmailCard({ account }: { account: AccountResponse }) {
  const start = useStartEmailChange();
  const verify = useVerifyEmailChange();
  const { adoptSession } = useAuth();
  const client = useQueryClient();
  const notify = useToast();
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState<{ email: string; resendAfterSeconds: number } | null>(null);
  const [code, setCode] = useState('');
  const problem = newEmail === '' ? null : newEmailProblem(newEmail, account.email);

  if (account.isAdmin) {
    return (
      <Card title="Email address">
        <p className="text-[14px] text-fg-2">
          The administrator&rsquo;s email address is set by the server configuration and cannot be changed here.
        </p>
      </Card>
    );
  }

  const request = (e: FormEvent) => {
    e.preventDefault();
    start.mutate(
      { newEmail: newEmail.trim(), password },
      { onSuccess: (r) => setPending({ email: r.email, resendAfterSeconds: r.resendAfterSeconds }) },
    );
  };

  const confirm = (e: FormEvent) => {
    e.preventDefault();
    if (!pending) return;
    verify.mutate(
      { newEmail: pending.email, code },
      {
        onSuccess: (user) => {
          adoptSession(user);
          void client.invalidateQueries({ queryKey: ACCOUNT_KEY });
          setPending(null);
          setCode('');
          setNewEmail('');
          setPassword('');
          notify('Email address changed.');
        },
      },
    );
  };

  if (pending) {
    return (
      <Card title="Confirm your new email">
        <p className="mb-5 text-[14px] text-fg-2">
          We sent an 8-digit code to <span className="break-all text-fg">{pending.email}</span>. Your email changes once you enter it.
        </p>
        <form onSubmit={confirm} className="space-y-5">
          <CodeField autoFocus value={code} onChange={setCode} />
          <FormError>{verify.isError ? errorText(verify.error) : null}</FormError>
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
            <Button type="submit" loading={verify.isPending} disabled={code.length < 8}>
              Confirm new email
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setPending(null);
                setCode('');
                verify.reset();
              }}
            >
              Use a different address
            </Button>
          </div>
        </form>
        <div className="mt-5">
          <ResendCode
            initialSeconds={pending.resendAfterSeconds}
            onResend={async () => (await start.mutateAsync({ newEmail: pending.email, password })).resendAfterSeconds}
          />
        </div>
      </Card>
    );
  }

  return (
    <Card title="Change email" description="A code is sent to the new address. Your sign-in email changes only after you enter it.">
      <form onSubmit={request} className="space-y-5">
        <Field label="New email address" type="email" autoComplete="email" required value={newEmail} error={problem} onChange={(e) => setNewEmail(e.target.value)} inputClassName="h-11 text-[14px]" />
        <Field label="Current password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} inputClassName="h-11 text-[14px]" />
        <FormError>{start.isError ? errorText(start.error) : null}</FormError>
        <Button type="submit" loading={start.isPending} disabled={!newEmail || problem !== null || !password}>
          Send code
        </Button>
      </form>
    </Card>
  );
}

// ---- Sessions, export, delete ----------------------------------------------------------------

export function SessionsCard() {
  const { endSession } = useAuth();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  return (
    <Card title="Devices" description="Sign out everywhere, including this browser. Use it if a device is lost or you shared a password.">
      <Button variant="secondary" onClick={() => setAsking(true)}>
        Sign out of all devices
      </Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Sign out of all devices?"
        confirmLabel="Sign out everywhere"
        destructive={false}
        body={<p>Every browser signed in to this account, including this one, is signed out. You can sign in again at any time.</p>}
        onConfirm={async () => {
          await signOutEverywhere();
          endSession();
          navigate('/login', { replace: true, state: { notice: 'You were signed out of all devices.' } });
        }}
      />
    </Card>
  );
}

export function ExportCard() {
  const [started, setStarted] = useState(false);

  return (
    <Card title="Export my data" description="A zip with your projects, scenes and recordings: metadata, scene files and replays. Large accounts take a while to prepare.">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          onClick={() => {
            startExportDownload();
            setStarted(true);
          }}
        >
          <Download className="h-4 w-4" />
          Download export
        </Button>
        <span role="status" aria-live="polite" className="max-w-md text-[13px] text-fg-3">
          {started ? 'Your browser is downloading it now; it begins once the server has the zip ready. If a tab opens with an error, another export is still being prepared. Try again in a few minutes.' : ''}
        </span>
      </div>
    </Card>
  );
}

export function DeleteCard({ account }: { account: AccountResponse }) {
  const [open, setOpen] = useState(false);
  return (
    <Card title="Delete account" description="Removes your projects, scenes, recordings and files for good. Export your data first if you need it.">
      {account.isAdmin ? (
        <p className="text-[14px] text-fg-2">The administrator account cannot be deleted.</p>
      ) : (
        <Button variant="danger" onClick={() => setOpen(true)}>
          Delete my account…
        </Button>
      )}
      {open && <DeleteAccountDialog email={account.email} onClose={() => setOpen(false)} />}
    </Card>
  );
}

function DeleteAccountDialog({ email, onClose }: { email: string; onClose: () => void }) {
  const { endSession } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = password !== '' && emailMatches(typed, email);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(password, typed.trim());
      endSession();
      navigate('/login', { replace: true, state: { notice: 'Your account and its data were deleted.' } });
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => !next && !busy && onClose()}
      title="Delete your account?"
      description="Every project, scene, recording and file is deleted and cannot be recovered."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" type="submit" form="delete-account-form" loading={busy} disabled={!ok}>
            Delete account
          </Button>
        </>
      }
    >
      <form id="delete-account-form" onSubmit={(e) => void submit(e)} className="space-y-4 pb-4">
        <Field label="Password" type="password" autoComplete="current-password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} inputClassName="h-11 text-[14px]" />
        <Field
          label={`Type ${email} to confirm`}
          type="text"
          autoComplete="off"
          spellCheck={false}
          required
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          inputClassName="h-11 text-[14px]"
        />
        <FormError>{error}</FormError>
      </form>
    </Dialog>
  );
}

