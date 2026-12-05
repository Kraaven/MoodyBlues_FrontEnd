import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ChevronRight, KeyRound, Share2 } from 'lucide-react';
import { useProject } from '../api/queries';
import { ProjectManage } from './ProjectManage';
import { ProjectNotifications } from './ProjectNotifications';
import { ProjectUsage } from './ProjectUsage';
import { usePrefetchFocus } from '../prefetch/usePrefetchFocus';
import type { ProjectDetail, ProjectScene } from '../api/types';
import { ShareDefaultsDialog } from '../share/ShareDefaultsDialog';
import { ConnectionDialog } from '../shell/ConnectionDialog';
import { ProjectTabs } from '../shell/ProjectTabs';
import { SetupChecklist } from '../shell/SetupGuide';
import { PageBody, PageHeader, WorkspaceLayout } from '../shell/WorkspaceLayout';
import { idleView } from '../stage/store';
import { useStageView } from '../stage/useStageView';
import { Button } from '../ui/Button';
import { versionLabel, VersionStatus } from '../ui/Chip';
import { SnapshotImage } from '../ui/SnapshotImage';
import { EmptyState, ErrorState, Skeleton } from '../ui/States';
import { formatBytes, formatCaptured, plural, sceneTitle } from '../lib/format';
import { useWindowTitle } from '../lib/useWindowTitle';

export function ProjectPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [params, setParams] = useSearchParams();
  const project = useProject(projectId);
  usePrefetchFocus(projectId);
  const [connecting, setConnecting] = useState(false);
  const [editingDefaults, setEditingDefaults] = useState(false);
  const data = project.data;
  useWindowTitle(data?.name ?? 'Project');
  useStageView(idleView('project'));

  // Arriving from "Create project": open the Unity connection straight away.
  useEffect(() => {
    if (params.get('connect') && data) {
      setConnecting(true);
      setParams({}, { replace: true });
    }
  }, [params, data, setParams]);

  const scenes = useMemo(() => (data ? [...data.scenes].sort((a, b) => b.updatedAtUtc.localeCompare(a.updatedAtUtc)) : []), [data]);

  return (
    <WorkspaceLayout crumbs={[{ label: 'Projects', to: '/projects' }, { label: data?.name ?? 'Project', switcher: true }]}>
      <PageBody>
        {project.isError ? (
          <ErrorState error={project.error} title="This project did not load" onRetry={() => project.refetch()} />
        ) : !data ? (
          <div className="space-y-6">
            <Skeleton className="h-10 w-72" />
            <Skeleton className="h-64" />
          </div>
        ) : (
          <>
            <PageHeader
              title={data.name}
              meta={plural(scenes.length, 'scene')}
              actions={
                <>
                  <Button variant="secondary" onClick={() => setEditingDefaults(true)}>
                    <Share2 className="h-4 w-4" />
                    Share defaults
                  </Button>
                  <Button variant="secondary" onClick={() => setConnecting(true)}>
                    <KeyRound className="h-4 w-4" />
                    Unity connection
                  </Button>
                  <ProjectManage project={data} />
                </>
              }
            />

            <ProjectTabs projectId={data.id} className="mt-6" />

            <SetupChecklist projectId={data.id} className="mt-8" />

            <ProjectUsage project={data} />
            <ProjectNotifications projectId={data.id} />

            {scenes.length === 0 ? (
              <EmptyState className="mt-10" title="No scenes yet">
                Upload a scene from the Unity Editor and it appears here by itself. The checklist above shows what is left to do.
              </EmptyState>
            ) : (
              <ul aria-label="Scenes" className="mt-8 divide-y divide-rule overflow-hidden rounded-[var(--radius-card)] border border-rule bg-ink-1">
                {scenes.map((scene) => (
                  <SceneRow key={scene.sceneId} project={data} scene={scene} />
                ))}
              </ul>
            )}

            <ConnectionDialog project={data} open={connecting} onOpenChange={setConnecting} />
            {editingDefaults && <ShareDefaultsDialog project={data} onClose={() => setEditingDefaults(false)} />}
          </>
        )}
      </PageBody>
    </WorkspaceLayout>
  );
}

function SceneRow({ project, scene }: { project: ProjectDetail; scene: ProjectScene }) {
  return (
    <li>
      <Link to={`/projects/${project.id}/scenes/${encodeURIComponent(scene.sceneId)}`} className="group flex items-center gap-4 p-3 pr-4 transition-colors duration-[140ms] hover:bg-ink-3/60">
        <SnapshotImage hash={scene.latestHash} seed={scene.sceneId} className="h-[56px] w-[96px] shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] text-fg transition-colors group-hover:text-accent" title={sceneTitle(scene)}>
            {sceneTitle(scene)}
          </p>
          <p className="mt-0.5 truncate text-[13px] text-fg-3">
            {versionLabel(scene.currentVersion)} · {formatCaptured(scene.updatedAtUtc)} · {formatBytes(scene.sizeBytes)}
          </p>
        </div>
        {scene.processingStatus !== 'Ready' && (
          <span className="hidden sm:inline-flex">
            <VersionStatus status={scene.processingStatus} />
          </span>
        )}
        <ChevronRight className="h-4 w-4 text-fg-3 transition-transform duration-[140ms] group-hover:translate-x-0.5 group-hover:text-fg" />
      </Link>
    </li>
  );
}
