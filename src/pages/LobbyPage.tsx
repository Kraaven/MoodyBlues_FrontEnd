import { Link, Navigate } from 'react-router-dom';
import { Hourglass, Plus, TriangleAlert, XCircle } from 'lucide-react';
import { PageBody, PageHeader, Panel, WorkspaceLayout } from '../shell/WorkspaceLayout';
import { useDemoBackdrop } from '../stage/useProjectBackdrop';
import { LinkButton } from '../ui/Button';
import { SnapshotImage } from '../ui/SnapshotImage';
import { ErrorState, Skeleton } from '../ui/States';
import { formatAgo, formatCaptured, plural, sceneTitle } from '../lib/format';
import { useWindowTitle } from '../lib/useWindowTitle';
import { ACTIVITY_PROJECTS, useRecentActivity, type ActivityItem } from './useRecentActivity';

/**
 * The page you land on: your projects, with anything that is recording or broken above them. A
 * single project is opened straight away.
 */
export function LobbyPage() {
  useDemoBackdrop();
  useWindowTitle('Projects');
  const { projects, details, now, attention } = useRecentActivity();
  const list = [...(projects.data ?? [])].sort((a, b) => b.createdAtUtc.localeCompare(a.createdAtUtc));
  const activity = [...now, ...attention];

  if (list.length === 1) return <Navigate to={`/projects/${list[0]!.id}`} replace />;

  return (
    <WorkspaceLayout backdrop crumbs={[{ label: 'Projects' }]}>
      <PageBody className="max-w-[800px]">
        <PageHeader
          title="Projects"
          meta={projects.data ? plural(list.length, 'project') : undefined}
          actions={
            list.length > 0 && (
              <LinkButton to="/projects/new">
                <Plus className="h-4 w-4" />
                New project
              </LinkButton>
            )
          }
        />

        {projects.isError ? (
          <ErrorState className="mt-10" error={projects.error} title="Projects did not load" onRetry={() => projects.refetch()} />
        ) : projects.isPending ? (
          <Panel className="mt-10 divide-y divide-rule">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-4 p-3">
                <Skeleton className="h-10 w-16 rounded-[var(--radius-control)]" />
                <Skeleton className="h-4 w-40" />
              </div>
            ))}
          </Panel>
        ) : list.length === 0 ? (
          <Panel className="mt-10 px-6 py-10 text-center">
            <h2 className="display text-[20px] text-fg">No projects yet</h2>
            <p className="mx-auto mt-2 max-w-[44ch] text-[14px] text-fg-2">
              A project holds the scenes and recordings of one Unity game. Create it first, then paste its record key and upload key into Unity.
            </p>
            <LinkButton to="/projects/new" className="mt-6">
              <Plus className="h-4 w-4" />
              Create a project
            </LinkButton>
          </Panel>
        ) : (
          <>
            {activity.length > 0 && (
              <section aria-label="Needs a look" className="mt-10">
                <Panel>
                  <ul className="divide-y divide-rule overflow-hidden rounded-[inherit]">
                    {activity.slice(0, 6).map((item) => (
                      <ActivityRow key={item.id} item={item} />
                    ))}
                  </ul>
                </Panel>
                {list.length > ACTIVITY_PROJECTS && <p className="mt-2 text-[12px] text-fg-3">Checked for your {ACTIVITY_PROJECTS} newest projects.</p>}
              </section>
            )}

            <Panel className="mt-10">
              <ul aria-label="Projects" className="divide-y divide-rule overflow-hidden rounded-[inherit]">
                {list.map((project) => {
                  const detail = details.get(project.id);
                  const latest = detail ? [...detail.scenes].sort((a, b) => b.updatedAtUtc.localeCompare(a.updatedAtUtc))[0] : undefined;
                  return (
                    <li key={project.id}>
                      <Link to={`/projects/${project.id}`} className="group flex items-center gap-4 px-3 py-3 transition-colors duration-[140ms] hover:bg-ink-3/60">
                        <SnapshotImage hash={latest?.latestHash} seed={latest?.sceneId ?? project.id} className="h-10 w-16 shrink-0 rounded-[var(--radius-control)]" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-medium text-fg transition-colors group-hover:text-accent">{project.name}</p>
                          <p className="truncate text-[13px] text-fg-3">
                            {plural(project.sceneCount, 'scene')}
                            {latest && <> · {sceneTitle(latest)}</>}
                          </p>
                        </div>
                        {latest && <p className="hidden shrink-0 text-[13px] text-fg-3 sm:block">{formatAgo(latest.updatedAtUtc)}</p>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          </>
        )}
      </PageBody>
    </WorkspaceLayout>
  );
}

function ActivityRow({ item }: { item: ActivityItem }) {
  const { project, scene, session } = item;
  const sceneBase = scene ? `/projects/${project.id}/scenes/${encodeURIComponent(scene.sceneId)}` : `/projects/${project.id}`;
  // Scenes have no page of their own: the project home lists their recordings, filtered by `scene`.
  const filtered = scene ? `/projects/${project.id}?scene=${encodeURIComponent(scene.sceneId)}` : `/projects/${project.id}`;
  const where = scene ? `${project.name} / ${sceneTitle(scene)}` : project.name;

  let to = filtered;
  let icon = <TriangleAlert className="h-4 w-4 text-caution" />;
  let label = '';
  let detail: string | null = null;
  switch (item.kind) {
    case 'recording':
      to = `${sceneBase}/sessions/${encodeURIComponent(session!.id)}`;
      icon = <span className="h-2 w-2 animate-pulse-live rounded-full bg-live" />;
      label = 'Recording';
      detail = `Started ${formatAgo(session!.createdAtUtc)}`;
      break;
    case 'failed':
      to = `${sceneBase}/sessions/${encodeURIComponent(session!.id)}`;
      icon = <XCircle className="h-4 w-4 text-danger" />;
      label = 'Replay failed';
      detail = `${formatCaptured(session!.createdAtUtc)}${session!.errorMessage ? ` · ${session!.errorMessage}` : ''}`;
      break;
    case 'waiting':
      icon = <Hourglass className="h-4 w-4 text-wait" />;
      label = 'Waiting for scene';
      detail = `${plural(item.count ?? 0, 'recording')} recorded in a version that was never uploaded`;
      break;
    case 'optimize-failed':
      label = 'Scene not optimized';
      detail = 'Replays use the unoptimized upload';
      break;
  }

  return (
    <li>
      <Link to={to} className="flex items-center gap-3 px-4 py-2.5 transition-colors duration-[140ms] hover:bg-ink-3/60">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center">{icon}</span>
        <p className="min-w-0 flex-1 truncate text-[14px] text-fg">
          {label}
          <span className="text-fg-3"> · </span>
          <span className="text-fg-2">{where}</span>
        </p>
        {detail && <p className="hidden min-w-0 max-w-[45%] truncate text-[13px] text-fg-3 md:block">{detail}</p>}
      </Link>
    </li>
  );
}
