import { useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, Download, Hourglass, Layers, MoreHorizontal, Pencil, Trash2, TriangleAlert } from 'lucide-react';
import { errorText } from '../../api/client';
import { sceneFilePath, saveDownload, useDeleteScene, useRenameScene, useScene, useSessions } from '../../api/queries';
import type { ProjectDetail, ProjectScene, SceneDetail, SessionSummary } from '../../api/types';
import { isPlainClick, leaveHome } from '../../stage/handoff';
import { Panel } from '../../shell/WorkspaceLayout';
import { Button, IconButton, LinkButton } from '../../ui/Button';
import { versionLabel, VersionStatus } from '../../ui/Chip';
import { ConfirmDialog } from '../../ui/Dialog';
import { Input } from '../../ui/Field';
import { Menu } from '../../ui/Menu';
import { SnapshotImage } from '../../ui/SnapshotImage';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { formatBytes, plural, safeFilename, sceneTitle } from '../../lib/format';
import { VersionsDialog } from './VersionsDialog';

/**
 * The project's scenes, compact. Choosing one filters the recordings below to it; its menu holds
 * what used to be a page of its own: open it in 3D, rename, download, older versions, delete.
 */
export function ScenesPanel({
  project,
  scenes,
  selectedId,
  onSelect,
  onShowWaiting,
}: {
  project: ProjectDetail;
  scenes: ProjectScene[];
  selectedId: string;
  onSelect: (sceneId: string) => void;
  /** Shows the recordings of a scene that are waiting for a version of it. */
  onShowWaiting: (sceneId: string) => void;
}) {
  return (
    <Panel className="overflow-hidden">
      <h2 className="sr-only">Scenes</h2>
      <ul aria-label="Scenes" className="divide-y divide-rule">
        {scenes.map((scene) => (
          <SceneRow key={scene.sceneId} project={project} scene={scene} selected={selectedId === scene.sceneId} onSelect={onSelect} onShowWaiting={onShowWaiting} />
        ))}
      </ul>
    </Panel>
  );
}

function SceneRow({
  project,
  scene,
  selected,
  onSelect,
  onShowWaiting,
}: {
  project: ProjectDetail;
  scene: ProjectScene;
  selected: boolean;
  onSelect: (sceneId: string) => void;
  onShowWaiting: (sceneId: string) => void;
}) {
  const detail = useScene(project.id, scene.sceneId);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [managing, setManaging] = useState(false);
  const notify = useToast();
  const navigate = useNavigate();
  const full = detail.data;
  const name = sceneTitle(full ?? scene);
  const base = `/projects/${project.id}/scenes/${encodeURIComponent(scene.sceneId)}`;
  const recordings = full ? (full.current?.sessionCount ?? 0) + full.archived.reduce((n, v) => n + v.sessionCount, 0) + full.awaitingSceneSessionCount : null;

  // The version "Open in 3D" shows is the current one; the backdrop shows the latest ready one.
  const target = scene.latestHash ? { url: sceneFilePath(project.id, scene.sceneId, scene.latestHash), hash: scene.latestHash } : null;
  // A plain click fades the page and carries the Stage's scene over; a new tab or a modified click is the browser's.
  const openIn3D = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    leaveHome(() => navigate(`${base}/view`), target);
  };

  const download = async () => {
    if (!full?.current) return;
    try {
      await saveDownload(sceneFilePath(project.id, scene.sceneId, full.current.hash), safeFilename(`${name}-${versionLabel(full.current.version)}`, '.glb'));
    } catch (err) {
      notify(errorText(err), 'error');
    }
  };
  const copyGuid = async () => {
    try {
      await navigator.clipboard.writeText(scene.sceneId);
      notify('Scene GUID copied.');
    } catch {
      notify('Could not copy the GUID.', 'error');
    }
  };

  return (
    <li className={cn('relative transition-colors duration-[140ms]', selected ? 'bg-accent/8' : 'focus-within:bg-ink-3/60 hover:bg-ink-3/60')}>
      <div className="flex items-center gap-4 p-3 pr-3">
        <SnapshotImage hash={scene.latestHash} seed={scene.sceneId} className="h-[48px] w-[84px] shrink-0" />
        <div className="min-w-0 flex-1">
          {renaming && full ? (
            <RenameField project={project} scene={full} onDone={() => setRenaming(false)} />
          ) : (
            <>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(scene.sceneId)}
                title={selected ? 'Showing its recordings. Select again to show all.' : `Show the recordings in ${name}`}
                className="block max-w-full truncate rounded-[var(--radius-control)] text-left text-[15px] text-fg outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-accent focus-visible:after:ring-inset"
              >
                {name}
              </button>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-fg-3">
                <span>{versionLabel(scene.currentVersion)}</span>
                {scene.processingStatus !== 'Ready' && <VersionStatus status={scene.processingStatus} />}
                {recordings !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{plural(recordings, 'recording')}</span>
                  </>
                )}
              </p>
            </>
          )}
        </div>
        <div className="relative z-10 flex shrink-0 items-center gap-1">
          <LinkButton to={`${base}/view`} variant="ghost" size="sm" className="hidden sm:inline-flex" onClick={openIn3D}>
            Open in 3D
          </LinkButton>
          <Menu
            trigger={
              <IconButton label={`Actions for ${name}`} tooltip={false}>
                <MoreHorizontal className="h-5 w-5" />
              </IconButton>
            }
            items={[
              { label: 'Open in 3D', onSelect: () => leaveHome(() => navigate(`${base}/view`), target) },
              { label: 'Rename', icon: Pencil, separated: true, disabled: !full, onSelect: () => setRenaming(true) },
              { label: 'Copy scene GUID', icon: Copy, onSelect: () => void copyGuid() },
              { label: 'Download .glb', icon: Download, disabled: !full?.current, onSelect: () => void download() },
              ...(full && full.archived.length > 0 ? [{ label: 'Manage versions', icon: Layers, separated: true, onSelect: () => setManaging(true) }] : []),
              { label: 'Delete scene', icon: Trash2, danger: true, separated: true, disabled: !full, onSelect: () => setDeleting(true) },
            ]}
          />
        </div>
      </div>

      {full && <SceneWarnings scene={full} onShowWaiting={() => onShowWaiting(scene.sceneId)} />}

      {full && (
        <>
          <VersionsDialog open={managing} onOpenChange={setManaging} project={project} scene={full} base={base} onOpen={(href) => navigate(href)} />
          <DeleteSceneDialog open={deleting} onOpenChange={setDeleting} project={project} scene={full} />
        </>
      )}
    </li>
  );
}

function RenameField({ project, scene, onDone }: { project: ProjectDetail; scene: SceneDetail; onDone: () => void }) {
  const [value, setValue] = useState(scene.displayName ?? '');
  const rename = useRenameScene(project.id, scene.sceneId);
  const notify = useToast();

  // An empty name clears the one given here, so the scene is called by its Unity name again.
  const save = async (name = value.trim()) => {
    try {
      await rename.mutateAsync(name);
      onDone();
    } catch (err) {
      notify(errorText(err), 'error');
    }
  };

  return (
    <form
      className="relative z-10 flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Input
        autoFocus
        value={value}
        maxLength={200}
        placeholder={scene.unityName ?? scene.sceneId}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onDone()}
        aria-label="Scene display name"
        className="h-10 min-w-[12rem] flex-1 text-[15px]"
      />
      <Button type="submit" size="sm" loading={rename.isPending}>
        Save
      </Button>
      <Button variant="ghost" size="sm" onClick={onDone}>
        Cancel
      </Button>
      {scene.displayName && scene.unityName && (
        <Button variant="ghost" size="sm" disabled={rename.isPending} onClick={() => void save('')}>
          Reset to Unity name
        </Button>
      )}
    </form>
  );
}

/** What needs attention in a scene: an export that could not be optimized, and recordings still waiting for a version of it. */
function SceneWarnings({ scene, onShowWaiting }: { scene: SceneDetail; onShowWaiting: () => void }) {
  const current = scene.current;
  const failed = current?.processingStatus === 'Failed';
  const waiting = scene.awaitingSceneSessionCount;
  if (!failed && waiting === 0) return null;
  return (
    <div className="relative z-10 space-y-2 px-3 pb-3 pl-[112px]">
      {failed && current && (
        <div className="flex items-start gap-3 text-[13px] leading-5">
          <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-caution" />
          <p className="min-w-0 text-fg-2">
            <span className="font-medium text-fg">This version could not be optimized. </span>
            {current.errorMessage ? `${current.errorMessage}. ` : ''}Replays use the unoptimized upload, which is larger and slower to open.
          </p>
        </div>
      )}
      {waiting > 0 && (
        <div className="flex items-start gap-3 text-[13px] leading-5">
          <Hourglass aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-wait" />
          <p className="min-w-0 text-fg-2">
            <span className="font-medium text-fg">{plural(waiting, 'recording is', 'recordings are')} waiting for a scene version. </span>
            Upload this scene from Unity with MoodyBlues &gt; Export This Scene.{' '}
            <button type="button" onClick={onShowWaiting} className="text-accent underline-offset-2 hover:underline">
              Show {waiting === 1 ? 'it' : 'them'}
            </button>
          </p>
        </div>
      )}
    </div>
  );
}

function DeleteSceneDialog({ open, onOpenChange, project, scene }: { open: boolean; onOpenChange: (open: boolean) => void; project: ProjectDetail; scene: SceneDetail }) {
  const remove = useDeleteScene(project.id, scene.sceneId);
  const notify = useToast();
  const current = useSessions(project.id, scene.sceneId, open && scene.current ? { version: scene.current.version } : null);
  const live = (current.data ?? []).filter((s: SessionSummary) => s.status === 'Recording').length;

  const versions = (scene.current ? 1 : 0) + scene.archived.length;
  const sessions = (scene.current?.sessionCount ?? 0) + scene.archived.reduce((n, v) => n + v.sessionCount, 0) + scene.awaitingSceneSessionCount;
  const name = sceneTitle(scene);

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Delete ${name}?`}
      confirmLabel="Delete scene"
      typeToConfirm={name}
      body={
        <>
          <p>
            This deletes {plural(versions, 'version')}, {plural(sessions, 'recording')} and <span className="text-fg">{formatBytes(scene.totalBytes)}</span> of files. It
            cannot be undone.
          </p>
          {live > 0 && <p className="text-caution">{plural(live, 'recording is', 'recordings are')} recording right now. They will be stopped.</p>}
          <p>The next upload of this scene from Unity starts again at v.001.</p>
        </>
      }
      onConfirm={async () => {
        const result = await remove.mutateAsync();
        notify(`Deleted ${plural(result.deletedVersions, 'version')} and ${plural(result.deletedSessions, 'recording')}, freed ${formatBytes(result.freedBytes)}.`);
      }}
    />
  );
}
