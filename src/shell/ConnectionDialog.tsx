import { useState } from 'react';
import { ChevronRight, KeyRound, RotateCw } from 'lucide-react';
import { useRotateKey } from '../api/queries';
import type { ProjectKeyKind } from '../api/queries';
import type { ProjectDetail } from '../api/types';
import { Button } from '../ui/Button';
import { CopyField } from '../ui/CopyField';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { useToast } from '../ui/Toast';
import { formatDateTime, maskConnection } from '../lib/format';
import { SetupChecklist } from './SetupGuide';

interface KeyCopy {
  title: string;
  guidance: string;
  prefix: string;
  createdAtUtc: string;
  connectionString: string | null;
  /** What stops working when this key is replaced. */
  consequence: string;
  done: string;
}

function keyCopy(project: ProjectDetail, kind: ProjectKeyKind): KeyCopy {
  return kind === 'record'
    ? {
        title: 'Record key',
        guidance: 'Goes in Unity > MoodyBlues > Settings. Ships inside builds; safe to commit. It can only record sessions.',
        prefix: project.recordKeyPrefix,
        createdAtUtc: project.recordKeyCreatedAtUtc,
        connectionString: project.recordConnectionString,
        consequence: 'Every build and Editor that still has the old record key can no longer record sessions until it has the new connection string, and builds must be rebuilt.',
        done: 'New record key ready. Paste it into MoodyBlues > Settings in Unity, then rebuild.',
      }
    : {
        title: 'Upload key',
        guidance:
          'Keep it out of version control. Unity stores it in UserSettings/MoodyBluesUploadKey.txt; in CI set MOODYBLUES_UPLOAD_KEY. Used by the Editor to upload scenes.',
        prefix: project.uploadKeyPrefix,
        createdAtUtc: project.uploadKeyCreatedAtUtc,
        connectionString: project.uploadConnectionString,
        consequence: 'Every Editor and CI job that still has the old upload key can no longer upload scenes until it has the new connection string.',
        done: 'New upload key ready. Paste it into MoodyBlues > Settings in the Unity Editor, and update MOODYBLUES_UPLOAD_KEY in CI.',
      };
}

/**
 * Unity connection: two keys link a Unity project to this dashboard. The record key ships in builds
 * and only records; the upload key stays with the developers and uploads scenes. Each is shown
 * masked, copied in full, and can be rotated, which locks out whatever still holds the old one, so
 * it asks first.
 */
export function ConnectionDialog({ project, open, onOpenChange }: { project: ProjectDetail; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [confirming, setConfirming] = useState<ProjectKeyKind | null>(null);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange} title="Unity connection" context={project.name} width="md">
        <div className="space-y-7">
          <KeyBlock copy={keyCopy(project, 'record')} onRotate={() => setConfirming('record')} />
          <KeyBlock copy={keyCopy(project, 'upload')} onRotate={() => setConfirming('upload')} />
        </div>

        <details className="group mt-6 border-t border-rule pt-4">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[14px] text-fg-2 transition-colors hover:text-fg [&::-webkit-details-marker]:hidden">
            <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" />
            Getting started
          </summary>
          <div className="mt-5">
            <SetupChecklist projectId={project.id} />
          </div>
        </details>

        <div className="mt-6 flex justify-end">
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </div>
      </Dialog>

      {(['record', 'upload'] as const).map((kind) => (
        <RotateConfirm key={kind} project={project} kind={kind} open={confirming === kind} onOpenChange={(o) => setConfirming(o ? kind : null)} />
      ))}
    </>
  );
}

function KeyBlock({ copy, onRotate }: { copy: KeyCopy; onRotate: () => void }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-medium text-fg">{copy.title}</h3>
        <Button variant="ghost" size="sm" onClick={onRotate}>
          <RotateCw className="h-3.5 w-3.5" />
          Rotate
        </Button>
      </div>
      <p className="text-[13px] text-fg-2">{copy.guidance}</p>
      {copy.connectionString ? (
        <>
          <CopyField value={copy.connectionString} display={maskConnection(copy.connectionString)} label={`${copy.title.toLowerCase()} connection string`} size="lg" />
          <p className="text-[13px] text-fg-3">Created {formatDateTime(copy.createdAtUtc)}.</p>
        </>
      ) : (
        <div className="flex items-start gap-3 rounded-[var(--radius-card)] border border-caution/30 bg-caution/8 p-4">
          <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-caution" />
          <p className="text-[14px] text-fg-2">
            The server can no longer read this key, so it cannot show the connection string. Rotate the key to get a new one.
          </p>
        </div>
      )}
    </section>
  );
}

function RotateConfirm({ project, kind, open, onOpenChange }: { project: ProjectDetail; kind: ProjectKeyKind; open: boolean; onOpenChange: (open: boolean) => void }) {
  const rotate = useRotateKey(project.id, kind);
  const notify = useToast();
  const copy = keyCopy(project, kind);

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Rotate the ${copy.title.toLowerCase()}?`}
      confirmLabel="Rotate key"
      destructive
      body={
        <>
          <p>
            The current key (<span className="font-mono text-fg">{copy.prefix}…</span>) stops working at once. {copy.consequence}
          </p>
          <p>Only do this if the key leaked. Recordings and scenes already on the server are not affected.</p>
        </>
      }
      onConfirm={async () => {
        await rotate.mutateAsync();
        notify(copy.done);
      }}
    />
  );
}
