import { useState } from 'react';
import { useRotateKey } from '../../api/queries';
import type { ProjectKeyKind } from '../../api/queries';
import type { ProjectDetail } from '../../api/types';
import { ConfirmDialog } from '../../ui/Dialog';
import { useToast } from '../../ui/Toast';
import { KeyBlock, keyCopy } from '../../shell/projectKeys';

/**
 * Unity connection: two keys link a Unity project to this dashboard. The record key ships in builds
 * and only records; the upload key stays with the developers and uploads scenes. Each is shown
 * masked, copied in full, and can be rotated, which locks out whatever still holds the old one, so
 * it asks first.
 */
export function ProjectKeys({ project }: { project: ProjectDetail }) {
  const [confirming, setConfirming] = useState<ProjectKeyKind | null>(null);
  return (
    <>
      <div className="space-y-7">
        <KeyBlock copy={keyCopy(project, 'record')} onRotate={() => setConfirming('record')} />
        <KeyBlock copy={keyCopy(project, 'upload')} onRotate={() => setConfirming('upload')} />
      </div>
      {(['record', 'upload'] as const).map((kind) => (
        <RotateConfirm key={kind} project={project} kind={kind} open={confirming === kind} onOpenChange={(o) => setConfirming(o ? kind : null)} />
      ))}
    </>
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
