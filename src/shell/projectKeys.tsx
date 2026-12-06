import { KeyRound, RotateCw } from 'lucide-react';
import type { ProjectKeyKind } from '../api/queries';
import type { ProjectDetail } from '../api/types';
import { Button } from '../ui/Button';
import { CopyField } from '../ui/CopyField';
import { formatDateTime, maskConnection } from '../lib/format';

export interface KeyCopy {
  title: string;
  guidance: string;
  prefix: string;
  createdAtUtc: string;
  connectionString: string | null;
  /** What stops working when this key is replaced. */
  consequence: string;
  done: string;
}

/** The words and values for one of a project's two keys, shared by the connection dialog and the setup flow. */
export function keyCopy(project: ProjectDetail, kind: ProjectKeyKind): KeyCopy {
  return kind === 'record'
    ? {
        title: 'Record key',
        guidance: 'Goes in Unity > MoodyBlues > Settings. Ships inside builds; safe to commit. It can only record.',
        prefix: project.recordKeyPrefix,
        createdAtUtc: project.recordKeyCreatedAtUtc,
        connectionString: project.recordConnectionString,
        consequence: 'Every build and Editor that still has the old record key can no longer record until it has the new record key, and builds must be rebuilt.',
        done: 'New record key ready. Paste it into MoodyBlues > Settings in Unity, then rebuild.',
      }
    : {
        title: 'Upload key',
        guidance:
          'Keep it out of version control. Unity stores it in UserSettings/MoodyBluesUploadKey.txt; in CI set MOODYBLUES_UPLOAD_KEY. Used by the Editor to upload scenes.',
        prefix: project.uploadKeyPrefix,
        createdAtUtc: project.uploadKeyCreatedAtUtc,
        connectionString: project.uploadConnectionString,
        consequence: 'Every Editor and CI job that still has the old upload key can no longer upload scenes until it has the new upload key.',
        done: 'New upload key ready. Paste it into MoodyBlues > Settings in the Unity Editor, and update MOODYBLUES_UPLOAD_KEY in CI.',
      };
}

/** One key: its guidance, the masked connection string with a copy button, and (when `onRotate` is given) a Rotate button. */
export function KeyBlock({ copy, onRotate }: { copy: KeyCopy; onRotate?: () => void }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-medium text-fg">{copy.title}</h3>
        {onRotate && (
          <Button variant="ghost" size="sm" onClick={onRotate}>
            <RotateCw className="h-3.5 w-3.5" />
            Rotate
          </Button>
        )}
      </div>
      <p className="text-[13px] text-fg-2">{copy.guidance}</p>
      {copy.connectionString ? (
        <>
          <CopyField value={copy.connectionString} display={maskConnection(copy.connectionString)} label={`${copy.title.toLowerCase()} key`} size="lg" />
          <p className="text-[13px] text-fg-3">Created {formatDateTime(copy.createdAtUtc)}.</p>
        </>
      ) : (
        <div className="flex items-start gap-3 rounded-[var(--radius-card)] border border-caution/30 bg-caution/8 p-4">
          <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-caution" />
          <p className="text-[14px] text-fg-2">The server can no longer read this key, so it cannot show it. Rotate the key to get a new one.</p>
        </div>
      )}
    </section>
  );
}
