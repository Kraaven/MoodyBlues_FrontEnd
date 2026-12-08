import { useCallback, useEffect, useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Settings } from 'lucide-react';
import { errorText } from '../../api/client';
import { hasLiveSessions, useProject, useProjectSessions } from '../../api/queries';
import { usePrefetchFocus } from '../../prefetch/usePrefetchFocus';
import { SetupBanner } from '../../shell/SetupGuide';
import { PageBody, PageHeader, WorkspaceLayout } from '../../shell/WorkspaceLayout';
import { loadStudio } from '../../studio/studioChunk';
import { useProjectBackdrop } from '../../stage/useProjectBackdrop';
import { LinkButton } from '../../ui/Button';
import { ErrorState, Skeleton } from '../../ui/States';
import { plural, sceneTitle } from '../../lib/format';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { Filters, Results } from './RecordingsList';
import { ScenesPanel } from './ScenesPanel';
import { DEFAULT_FILTER, filterToParams, isFiltered, parseFilter, type RecordingsFilter } from './recordingsFilter';

/**
 * The project home: its recordings, across every scene, with the scenes in a compact strip above.
 * Choosing a scene filters the list. What is filtered lives in the URL (`?scene=…&status=Failed&tag=smoke&page=2`),
 * so a view can be linked and survives a reload. While any recording is live the list refreshes itself.
 */
export function ProjectHome() {
  const { projectId } = useParams<{ projectId: string }>();
  const [params, setParams] = useSearchParams();
  const filter = useMemo(() => parseFilter(params), [params]);
  const project = useProject(projectId);
  usePrefetchFocus(projectId);
  const list = useProjectSessions(projectId, filter);
  const data = list.data;
  const detail = project.data;
  useWindowTitle(detail?.name ?? 'Project');
  useProjectBackdrop(detail);

  // Opening a recording goes straight to the studio: fetch its code (the page and the Stage's part of it) once the page has settled, so no route fallback flashes in between.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 300));
    idle(() => void loadStudio());
  }, []);

  const update = useCallback(
    (patch: Partial<RecordingsFilter>) => {
      const next = { ...filter, ...patch, page: patch.page ?? 0 };
      setParams(filterToParams(next), { replace: patch.page === undefined });
    },
    [filter, setParams],
  );
  const clear = () => setParams(filterToParams({ ...DEFAULT_FILTER, sort: filter.sort, dir: filter.dir }), { replace: true });

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  // A shared link or a delete can leave the page past the end: step back to the last one.
  useEffect(() => {
    if (data && !list.isPlaceholderData && data.items.length === 0 && data.total > 0 && filter.page > pages - 1) update({ page: pages - 1 });
  }, [data, list.isPlaceholderData, filter.page, pages, update]);

  // A scene that was deleted (or a stale link) no longer narrows anything.
  const missingScene = Boolean(detail && filter.sceneId && !detail.scenes.some((s) => s.sceneId === filter.sceneId));
  useEffect(() => {
    if (missingScene) update({ sceneId: '' });
  }, [missingScene, update]);

  const newestFirst = useMemo(() => (detail ? [...detail.scenes].sort((a, b) => b.updatedAtUtc.localeCompare(a.updatedAtUtc)) : []), [detail]);
  const sceneOptions = useMemo(
    () => [...(detail?.scenes ?? [])].map((s) => ({ value: s.sceneId, label: sceneTitle(s) })).sort((a, b) => a.label.localeCompare(b.label)),
    [detail],
  );

  return (
    <WorkspaceLayout backdrop crumbs={[{ label: 'Projects', to: '/projects' }, { label: detail?.name ?? 'Project', switcher: true }]}>
      <PageBody>
        {project.isError ? (
          <ErrorState error={project.error} title="This project did not load" onRetry={() => project.refetch()} />
        ) : !detail ? (
          <div className="space-y-6">
            <Skeleton className="h-10 w-72" />
            <Skeleton className="h-64" />
          </div>
        ) : (
          <>
            <PageHeader
              title={detail.name}
              meta={`${data ? plural(data.total, 'recording') + (isFiltered(filter) ? ' match' : '') : 'Recordings'} · ${plural(detail.scenes.length, 'scene')}`}
              actions={
                <LinkButton to={`/projects/${detail.id}/settings`} variant="secondary">
                  <Settings className="h-4 w-4" />
                  Settings
                </LinkButton>
              }
            />

            <SetupBanner projectId={detail.id} />

            {newestFirst.length > 0 && (
              <section aria-label="Scenes" className="mt-8">
                <ScenesPanel
                  project={detail}
                  scenes={newestFirst}
                  selectedId={filter.sceneId}
                  onSelect={(sceneId) => update({ sceneId: filter.sceneId === sceneId ? '' : sceneId })}
                  onShowWaiting={(sceneId) => update({ sceneId, status: 'WaitingForScene' })}
                />
              </section>
            )}

            <section aria-label="Recordings" className="mt-8">
              <Filters filter={filter} update={update} clear={clear} scenes={sceneOptions} />
              <div className="mt-6">
                {list.isError && !data ? (
                  <ErrorState error={list.error} title="Recordings did not load" onRetry={() => list.refetch()} />
                ) : !data ? (
                  <div className="space-y-2" aria-busy="true" aria-label="Loading recordings">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <Skeleton key={i} className="h-16" />
                    ))}
                  </div>
                ) : (
                  <Results
                    projectId={detail.id}
                    filter={filter}
                    items={data.items}
                    total={data.total}
                    pages={pages}
                    stale={list.isPlaceholderData}
                    refreshError={list.isError ? errorText(list.error) : null}
                    live={hasLiveSessions(data.items)}
                    update={update}
                    clear={clear}
                  />
                )}
              </div>
            </section>
          </>
        )}
      </PageBody>
    </WorkspaceLayout>
  );
}
