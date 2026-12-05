import { useMemo, useState, type ReactNode } from 'react';
import { Collapsible } from 'radix-ui';
import { ChevronDown } from 'lucide-react';
import { useProject, useResetShare, useSession, useSetShareDefaults, useSetShareSettings, useSetSharing } from '../api/queries';
import { errorText } from '../api/client';
import type { SharingResponse } from '../api/types';
import { embedSnippet, shareUrl } from '../lib/shareLink';
import { sessionHandle } from '../lib/format';
import { listCameras } from '../studio/cameras';
import { useStudio } from '../studio/studioStore';
import { Button } from '../ui/Button';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { CopyField } from '../ui/CopyField';
import { FormNotice, Toggle } from '../ui/Field';
import { useToast } from '../ui/Toast';
import { EXPIRY_CHOICES, expiryChoiceFor, expiryText, isLinkLive, shareState, type ShareExpiryDays, type ShareFlags } from './shareExpiry';
import { parseShareSettings, shareSummary, toTemplate, type ShareSettings } from './shareSettings';
import { ShareSettingsEditor } from './ShareSettingsEditor';
import { SaveStatus } from './SaveStatus';
import { useAutosave } from './useAutosave';

/** What the dialog needs of a session: both the list rows and the detail carry it. */
interface ShareTarget {
  id: string;
  isPublic: boolean;
  shareToken: string | null;
  shareExpiresAtUtc: string | null;
  /** Present on a session's detail; a list row does not carry them, and the dialog then reads them from the detail. */
  shareIncludeNotes?: boolean;
  shareAllowEmbed?: boolean;
}

/** New links last 30 days unless the owner picks otherwise. */
const DEFAULT_EXPIRY: ShareExpiryDays = 30;

/**
 * Makes one session public or private, shows its link, and sets what its visitors start with and
 * may change. Mount it while it is open: it starts from the target's state and then follows what
 * the server answers. `time` (seconds) is given when it is opened from the studio, which has the
 * scene loaded: the cameras can then be picked from, and the start time set to the moment being
 * watched.
 */
export function ShareDialog({ target, time, onClose }: { target: ShareTarget; time?: number; onClose: () => void }) {
  const notify = useToast();
  const setSharing = useSetSharing(target.id);
  const reset = useResetShare(target.id);
  const [sharing, setState] = useState<Pick<SharingResponse, 'isPublic' | 'shareToken' | 'shareExpiresAtUtc'>>({ isPublic: target.isPublic, shareToken: target.shareToken, shareExpiresAtUtc: target.shareExpiresAtUtc });
  const [expiry, setExpiry] = useState<ShareExpiryDays>(target.isPublic ? expiryChoiceFor(target) : DEFAULT_EXPIRY);
  const [confirmReset, setConfirmReset] = useState(false);
  // What the server last said about the two flags; until it has, the session's own detail (a list row does not carry them).
  const detail = useSession(target.id);
  const [flags, setFlags] = useState<Required<ShareFlags> | null>(null);
  const includeNotes = flags?.includeNotes ?? detail.data?.shareIncludeNotes ?? target.shareIncludeNotes ?? false;
  const allowEmbed = flags?.allowEmbed ?? detail.data?.shareAllowEmbed ?? target.shareAllowEmbed ?? false;
  const flagsKnown = flags !== null || detail.data !== undefined || target.shareIncludeNotes !== undefined;

  const state = shareState(sharing);
  const live = isLinkLive(sharing);
  const link = live && sharing.shareToken ? shareUrl(window.location.origin, sharing.shareToken) : null;

  const apply = async (isPublic: boolean, days: ShareExpiryDays, message: string, change: ShareFlags = {}) => {
    try {
      const saved = await setSharing.mutateAsync({ isPublic, expiresInDays: days, ...change });
      setState(saved);
      setFlags({ includeNotes: saved.includeNotes, allowEmbed: saved.allowEmbed });
      notify(message);
    } catch (err) {
      notify(errorText(err), 'error');
    }
  };

  const toggle = (isPublic: boolean) =>
    apply(isPublic, expiry, isPublic ? 'Anyone with the link can now view this recording.' : 'This recording is private again.');
  // Sending the choice again while public restarts the countdown from now.
  // The flags ride on the same request, which carries the expiry too, so the countdown restarts as well.
  const setFlag = (change: ShareFlags, message: string) => apply(true, expiry, message, change);
  const pick = (days: ShareExpiryDays) => {
    setExpiry(days);
    if (sharing.isPublic) void apply(true, days, days === null ? 'The link no longer expires.' : `The link now expires in ${days} days.`);
  };

  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => !open && onClose()}
        title="Share this recording"
        context={sessionHandle(target.id)}
        description="Anyone with the link can watch the replay and inspect the scene, without signing in. They cannot change or download anything."
        width="md"
        footer={
          <Button variant="ghost" onClick={onClose}>
            Done
          </Button>
        }
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="share-public" className="min-w-0 text-[14px] text-fg">
              {state === 'private' ? 'Private' : state === 'expired' ? 'Link expired' : 'Public'}
              <span className="block text-[13px] text-fg-3">
                {state === 'private' ? 'Only you can open it.' : state === 'expired' ? 'Visitors see a not-found page.' : 'Anyone with the link can view it.'}
              </span>
            </label>
            <span className={setSharing.isPending ? 'pointer-events-none opacity-50' : undefined}>
              <Toggle id="share-public" label="Public link" checked={sharing.isPublic} onChange={(next) => void toggle(next)} />
            </span>
          </div>

          {sharing.isPublic && (
            <fieldset disabled={setSharing.isPending} className="space-y-2">
              <legend className="text-[14px] text-fg">Link expires</legend>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Link expires">
                {EXPIRY_CHOICES.map((c) => (
                  <label
                    key={String(c.days)}
                    className="cursor-pointer rounded-[var(--radius-control)] border border-rule bg-ink-1 px-3 py-1.5 text-[13px] text-fg-2 transition-colors hover:border-rule-strong has-[:checked]:border-accent/70 has-[:checked]:bg-accent/10 has-[:checked]:text-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent"
                  >
                    <input type="radio" name="share-expiry" className="sr-only" checked={expiry === c.days} onChange={() => pick(c.days)} />
                    {c.label}
                  </label>
                ))}
              </div>
              <p className="text-[13px] text-fg-3">{expiryText(sharing)}. Changing this restarts the countdown from today.</p>
            </fieldset>
          )}

          {state === 'expired' && (
            <div className="space-y-3">
              <FormNotice>This link has expired and no longer works. Renew it to share this recording again with the same link.</FormNotice>
              <Button size="sm" loading={setSharing.isPending} onClick={() => void apply(true, expiry, 'The link was renewed.')}>
                Renew link
              </Button>
            </div>
          )}

          {link && (
            <div className="space-y-3">
              <CopyField value={link} label="link" className="h-11 w-full" />
              <Button variant="secondary" size="sm" onClick={() => setConfirmReset(true)}>
                Reset link
              </Button>
            </div>
          )}

          {live && (
            <fieldset disabled={setSharing.isPending || !flagsKnown} className="space-y-4 border-t border-rule pt-4">
              <legend className="sr-only">What the link includes</legend>
              <FlagRow
                id="share-notes"
                title="Include notes"
                body="Visitors see your notes on the timeline and in a Notes window. They cannot change them."
                checked={includeNotes}
                onChange={(next) => void setFlag({ includeNotes: next }, next ? 'Notes are now shared with the link.' : 'Notes are private again.')}
              />
              <FlagRow
                id="share-embed"
                title="Allow embedding"
                body="Lets the recording be shown in an iframe on another website."
                checked={allowEmbed}
                onChange={(next) => void setFlag({ allowEmbed: next }, next ? 'The recording can be embedded.' : 'Embedding is turned off.')}
              />
              {allowEmbed && sharing.shareToken && (
                <div className="space-y-2">
                  <p className="text-[13px] text-fg-2">Paste this into the page that should show the replay.</p>
                  <CopyField value={embedSnippet(window.location.origin, sharing.shareToken)} label="embed code" className="h-11 w-full" />
                </div>
              )}
            </fieldset>
          )}

          {live && <ViewerSettings sessionId={target.id} time={time} />}
        </div>
      </Dialog>

      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset the link?"
        confirmLabel="Reset link"
        body={<p>A new link replaces this one. The old link stops working for everyone who has it.</p>}
        onConfirm={async () => {
          setState(await reset.mutateAsync());
          notify('The link was reset.');
        }}
      />
    </>
  );
}

function FlagRow({ id, title, body, checked, onChange }: { id: string; title: string; body: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <label htmlFor={id} className="min-w-0 cursor-pointer text-[14px] text-fg">
        {title}
        <span className="block text-[13px] text-fg-3">{body}</span>
      </label>
      <Toggle id={id} label={title} checked={checked} onChange={onChange} />
    </div>
  );
}

/** The "Viewer settings" section: loads the link's settings, then saves every edit by itself. */
function ViewerSettings({ sessionId, time }: { sessionId: string; time?: number }) {
  const session = useSession(sessionId);
  const project = useProject(session.data?.projectId);
  // Both are needed to know what the link starts from: a link without settings of its own follows the project's.
  const ready = session.data !== undefined && (project.data !== undefined || project.isError);

  return (
    <>
      {ready && session.data ? (
        <ViewerSettingsEditor sessionId={sessionId} initial={parseShareSettings(session.data.shareSettings ?? project.data?.shareDefaults ?? null)} projectId={session.data.projectId} defaults={project.data?.shareDefaults ?? null} time={time} />
      ) : session.isError ? (
        <ViewerSettingsSection summary={null}>
          <p className="text-[13px] text-danger-soft">{errorText(session.error)}</p>
        </ViewerSettingsSection>
      ) : (
        <ViewerSettingsSection summary={null}>
          <p className="text-[13px] text-fg-3">Loading…</p>
        </ViewerSettingsSection>
      )}
    </>
  );
}

/** The collapsible frame of the section. It starts collapsed each time the dialog opens, and the state is not remembered. */
function ViewerSettingsSection({ summary, children }: { summary: string | null; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible.Root open={open} onOpenChange={setOpen} className="border-t border-rule pt-4">
      <Collapsible.Trigger className="group flex w-full items-center gap-3 rounded-[var(--radius-control)] py-1 text-left transition-colors hover:text-fg">
        <span className="shrink-0 text-[15px] font-medium text-fg">Viewer settings</span>
        {!open && summary && <span className="min-w-0 flex-1 truncate text-right text-[13px] text-fg-3">{summary}</span>}
        <ChevronDown aria-hidden="true" className="ml-auto h-4 w-4 shrink-0 text-fg-2 transition-transform duration-200 group-data-[state=open]:rotate-180" />
      </Collapsible.Trigger>
      <Collapsible.Content className="overflow-hidden">
        <div className="space-y-4 pt-3">
          <p className="text-[13px] leading-5 text-fg-3">What visitors of this link start with, and what they cannot change. Your own studio is never restricted.</p>
          {children}
        </div>
      </Collapsible.Content>
    </Collapsible.Root>
  );
}

function ViewerSettingsEditor({ sessionId, projectId, initial, defaults, time }: { sessionId: string; projectId: string; initial: ShareSettings; defaults: unknown; time?: number }) {
  const notify = useToast();
  const [settings, setSettings] = useState(initial);
  const [confirmReset, setConfirmReset] = useState(false);
  const saveSettings = useSetShareSettings(sessionId);
  const saveDefaults = useSetShareDefaults(projectId);
  const autosave = useAutosave<ShareSettings>(
    (value) => saveSettings.mutateAsync(value),
    (err) => notify(errorText(err), 'error'),
  );

  // From the studio the scene is loaded and its cameras can be listed; from the recordings table they cannot.
  const root = useStudio((s) => s.root);
  const cameras = useMemo(() => (time !== undefined && root ? listCameras(root).map((c) => ({ id: c.id, name: c.name })) : null), [time, root]);

  const change = (next: ShareSettings) => {
    setSettings(next);
    autosave.schedule(next);
  };

  const saveAsDefault = async () => {
    try {
      await saveDefaults.mutateAsync(toTemplate(settings));
      notify('Saved as the project default for new links.');
    } catch (err) {
      notify(errorText(err), 'error');
    }
  };

  return (
    <ViewerSettingsSection summary={shareSummary(settings)}>
      <ShareSettingsEditor value={settings} onChange={change} cameras={cameras} currentTime={time ?? null} />
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button variant="secondary" size="sm" loading={saveDefaults.isPending} onClick={() => void saveAsDefault()}>
          Save as project default
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setConfirmReset(true)}>
          Reset to project default
        </Button>
        <SaveStatus state={autosave.state} className="ml-auto" />
      </div>
      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset to the project default?"
        confirmLabel="Reset settings"
        destructive={false}
        body={<p>This link&rsquo;s viewer settings are replaced by the project&rsquo;s defaults. The link itself does not change.</p>}
        onConfirm={async () => {
          autosave.cancel();
          const saved = await saveSettings.mutateAsync(defaults ?? null);
          setSettings(parseShareSettings(saved.settings ?? defaults));
          notify('Viewer settings reset to the project default.');
        }}
      />
    </ViewerSettingsSection>
  );
}
