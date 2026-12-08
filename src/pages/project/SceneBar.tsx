import { useEffect, useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, Download, Hourglass, Layers, MoreHorizontal, Pencil, Trash2, TriangleAlert } from 'lucide-react';
import { errorText } from '../../api/client';
import { sceneFilePath, saveDownload, useDeleteScene, useRenameScene, useSessions } from '../../api/queries';
import type { ProjectDetail, ProjectScene, SceneDetail, SceneVersion, SessionSummary } from '../../api/types';
import { isPlainClick, leaveHome } from '../../stage/handoff';
import { Skeleton } from '../../ui/States';
import { Button, IconButton, LinkButton } from '../../ui/Button';
import { versionLabel } from '../../ui/Chip';
import { ConfirmDialog } from '../../ui/Dialog';
import { Input } from '../../ui/Field';
import { Menu } from '../../ui/Menu';
import { SnapshotImage } from '../../ui/SnapshotImage';
import { Panel } from '../../shell/WorkspaceLayout';
import { useToast } from '../../ui/Toast';
import { formatAgo, formatBytes, plural, safeFilename, sceneTitle } from '../../lib/format';
import { ScenePicker } from './ScenePicker';
import { sceneVersions, WAITING } from './recordingsFilter';
import { VersionPicker } from './VersionPicker';
import { VersionsDialog } from './VersionsDialog';

/**
 * The scene and version the recordings below show, as a plate with the scene's snapshot, its name and version pickers and its actions in a menu:
 * open it in 3D, rename, download, older versions, delete. It also flags what needs attention in the selection.
 */
export function SceneBar({
  project,
  scenes,
  scene,
  detail,
  version,
  onScene,
  onVersion,
}: {
  project: ProjectDetail;
  /** Every scene, most recently updated first. */
  scenes: ProjectScene[];
  scene: ProjectScene;
  /** The scene's detail; undefined while it loads. */
  detail: SceneDetail | undefined;
  /** The selected version number, or `WAITING`; empty while the detail loads. */
  version: string;
  onScene: (sceneId: string) => void;
  onVersion: (version: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [managing, setManaging] = useState(false);
  const notify = useToast();
  const navigate = useNavigate();
  const name = sceneTitle(detail ?? scene);
  const base = `/projects/${project.id}/scenes/${encodeURIComponent(scene.sceneId)}`;

  const versions = detail ? sceneVersions(detail) : [];
  const selected = versions.find((v) => String(v.version) === version) ?? null;
  const imageHash = selected?.hash ?? scene.latestHash;
  // The hash still shown underneath: the new version fades in over it, and it is dropped once the fade is done.
  const [under, setUnder] = useState(imageHash);
  useEffect(() => {
    const timer = setTimeout(() => setUnder(imageHash), 200);
    return () => clearTimeout(timer);
  }, [imageHash]);
  const recordings = version === WAITING ? (detail?.awaitingSceneSessionCount ?? 0) : selected?.sessionCount;

  // "Open in 3D" opens the selected version, the one in the background; with the waiting entry selected it falls back to the latest.
  const target = selected
    ? { url: sceneFilePath(project.id, scene.sceneId, selected.hash), hash: selected.hash, sceneId: scene.sceneId }
    : scene.latestHash
      ? { url: sceneFilePath(project.id, scene.sceneId, scene.latestHash), hash: scene.latestHash, sceneId: scene.sceneId }
      : null;
  const view = !selected || selected.isCurrent ? `${base}/view` : `${base}/view?version=${selected.version}`;
  // A plain click fades the page and carries the Stage's scene over; a new tab or a modified click is the browser's.
  const openIn3D = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    leaveHome(() => navigate(view), target);
  };

  const download = async () => {
    const v = detail?.current;
    if (!v) return;
    try {
      await saveDownload(sceneFilePath(project.id, scene.sceneId, v.hash), safeFilename(`${name}-${versionLabel(v.version)}`, '.glb'));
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
    <Panel className="p-4">
      <div className="flex gap-4">
        <div className="relative hidden h-[90px] w-[160px] shrink-0 sm:block">
          {under !== imageHash && <SnapshotImage hash={under} seed={scene.sceneId} className="absolute inset-0 h-full w-full" />}
          {/* Keyed on the hash: the new version fades in over the previous one, which is removed once it has. */}
          <div key={imageHash} className="absolute inset-0 animate-fade">
            <SnapshotImage hash={imageHash} seed={scene.sceneId} className="h-full w-full" />
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-3">
            {renaming && detail ? (
              <RenameField project={project} scene={detail} onDone={() => setRenaming(false)} />
            ) : (
              <div className="min-w-0 flex-1">
                <ScenePicker projectId={project.id} scenes={scenes} sceneId={scene.sceneId} name={name} onScene={onScene} />
              </div>
            )}
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <LinkButton to={view} variant="primary" size="sm" className="hidden sm:inline-flex" onClick={openIn3D}>
                Open in 3D
              </LinkButton>
              <Menu
                trigger={
                  <IconButton label={`Actions for ${name}`} tooltip={false}>
                    <MoreHorizontal className="h-5 w-5" />
                  </IconButton>
                }
                items={[
                  { label: 'Open in 3D', onSelect: () => leaveHome(() => navigate(view), target) },
                  { label: 'Rename', icon: Pencil, separated: true, disabled: !detail, onSelect: () => setRenaming(true) },
                  { label: 'Copy scene GUID', icon: Copy, onSelect: () => void copyGuid() },
                  { label: 'Download .glb', icon: Download, disabled: !detail?.current, onSelect: () => void download() },
                  ...(detail && detail.archived.length > 0 ? [{ label: 'Manage versions', icon: Layers, separated: true, onSelect: () => setManaging(true) }] : []),
                  { label: 'Delete scene', icon: Trash2, danger: true, separated: true, disabled: !detail, onSelect: () => setDeleting(true) },
                ]}
              />
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <VersionPicker projectId={project.id} detail={detail} version={version} selected={selected} onVersion={onVersion} />
            {detail ? (
              <>
                {recordings !== undefined && <span className="text-[13px] tabular-nums text-fg-3">{plural(recordings, 'recording')}</span>}
                {selected && <span className="text-[13px] text-fg-3">uploaded {formatAgo(selected.uploadedAtUtc)}</span>}
              </>
            ) : (
              <Skeleton className="h-4 w-40" />
            )}
          </div>

          {detail && <SceneWarnings scene={detail} version={selected} onShowWaiting={() => onVersion(WAITING)} />}
        </div>
      </div>
      {detail && (
        <>
          <VersionsDialog open={managing} onOpenChange={setManaging} project={project} scene={detail} base={base} onOpen={(href) => navigate(href)} />
          <DeleteSceneDialog open={deleting} onOpenChange={setDeleting} project={project} scene={detail} />
        </>
      )}
    </Panel>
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
      className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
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
function SceneWarnings({ scene, version, onShowWaiting }: { scene: SceneDetail; version: SceneVersion | null; onShowWaiting: () => void }) {
  const failed = version?.processingStatus === 'Failed';
  const waiting = scene.awaitingSceneSessionCount;
  if (!failed && waiting === 0) return null;
  return (
    <div className="mt-3 space-y-2">
      {failed && version && (
        <div className="flex items-start gap-3 text-[13px] leading-5">
          <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-caution" />
          <p className="min-w-0 text-fg-2">
            <span className="font-medium text-fg">This version could not be optimized. </span>
            {version.errorMessage ? `${version.errorMessage}. ` : ''}Replays use the unoptimized upload, which is larger and slower to open.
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
