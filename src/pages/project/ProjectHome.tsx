import { useCallback, useEffect, useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Settings } from 'lucide-react';
import { errorText } from '../../api/client';
import { hasLiveSessions, sceneFilePath, useProject, useProjectSessions, useScene } from '../../api/queries';
import { usePrefetchFocus } from '../../prefetch/usePrefetchFocus';
import { SetupBanner } from '../../shell/SetupGuide';
import { PageBody, PageHeader, WorkspaceLayout } from '../../shell/WorkspaceLayout';
import { loadStudio } from '../../studio/studioChunk';
import type { SceneRef } from '../../stage/store';
import { useProjectBackdrop } from '../../stage/useProjectBackdrop';
import { LinkButton } from '../../ui/Button';
import { EmptyState, ErrorState, Skeleton } from '../../ui/States';
import { plural } from '../../lib/format';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { Filters, Results } from './RecordingsList';
import { SceneBar } from './SceneBar';
import { DEFAULT_FILTER, defaultVersion, filterToParams, isFiltered, isValidVersion, parseFilter, versionHash, WAITING, type RecordingsFilter } from './recordingsFilter';

/**
 * The project home: the recordings of one version of one scene, picked with two dropdowns above the list.
 * What is shown lives in the URL (`?scene=…&v=3&tag=smoke&page=2`; `v=waiting` is the recordings still waiting for an upload),
 * so a view can be linked and survives a reload. While any recording is live the list refreshes itself.
 */
export function ProjectHome() {
  const { projectId } = useParams<{ projectId: string }>();
  const [params, setParams] = useSearchParams();
  const urlFilter = useMemo(() => parseFilter(params), [params]);
  const project = useProject(projectId);
  const detail = project.data;
  useWindowTitle(detail?.name ?? 'Project');

  const newestFirst = useMemo(() => (detail ? [...detail.scenes].sort((a, b) => b.updatedAtUtc.localeCompare(a.updatedAtUtc)) : []), [detail]);
  // No or an unknown scene (a stale link, a deleted scene) falls back to the most recently updated one.
  const scene = newestFirst.find((s) => s.sceneId === urlFilter.sceneId) ?? newestFirst[0] ?? null;
  const sceneId = scene?.sceneId ?? '';
  const sceneQuery = useScene(projectId, sceneId);
  const sceneDetail = sceneQuery.data;
  // Likewise for the version; it can only be checked once the scene's detail is here.
  const sceneChanged = urlFilter.sceneId !== sceneId;
  const version = sceneDetail ? (isValidVersion(sceneDetail, urlFilter.version) ? urlFilter.version : defaultVersion(sceneDetail)) : sceneChanged ? '' : urlFilter.version;
  const filter = useMemo<RecordingsFilter>(() => ({ ...urlFilter, sceneId, version }), [urlFilter, sceneId, version]);
  usePrefetchFocus(projectId, sceneId || null);
  const list = useProjectSessions(projectId, filter, sceneDetail);
  const data = list.data;

  // The selected version's scene file. The current version is known from the project itself, so the backdrop never waits for the scene's detail.
  const ref = useMemo<SceneRef | null>(() => {
    if (!detail || !scene) return null;
    const hash = versionHash(sceneDetail, version);
    const useHash = hash ?? scene.latestHash;
    return useHash ? { url: sceneFilePath(detail.id, scene.sceneId, useHash), hash: useHash, sceneId: scene.sceneId } : null;
  }, [detail, scene, sceneDetail, version]);
  useProjectBackdrop(detail, ref);

  // Write the corrected scene and version into the URL, without a history entry.
  const corrected = Boolean(detail && scene && (sceneChanged || (sceneDetail && urlFilter.version !== version)));
  useEffect(() => {
    if (corrected) setParams(filterToParams({ ...filter, page: sceneChanged ? 0 : filter.page }), { replace: true });
  }, [corrected, filter, sceneChanged, setParams]);

  // Opening a recording goes straight to the studio: fetch its code (the page and the Stage's part of it) once the page has settled, so no route fallback flashes in between.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 300));
    idle(() => void loadStudio());
  }, []);

  const update = useCallback(
    (patch: Partial<RecordingsFilter>) => {
      // A new scene starts on its default version (resolved once its detail has loaded).
      const next = { ...filter, ...patch, version: patch.sceneId !== undefined ? '' : (patch.version ?? filter.version), page: patch.page ?? 0 };
      setParams(filterToParams(next), { replace: patch.page === undefined && patch.sceneId === undefined && patch.version === undefined });
    },
    [filter, setParams],
  );
  const clear = () => setParams(filterToParams({ ...DEFAULT_FILTER, sceneId: filter.sceneId, version: filter.version, sort: filter.sort, dir: filter.dir }), { replace: true });

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  // A shared link or a delete can leave the page past the end: step back to the last one.
  useEffect(() => {
    if (data && !list.isPlaceholderData && data.items.length === 0 && data.total > 0 && filter.page > pages - 1) update({ page: pages - 1 });
  }, [data, list.isPlaceholderData, filter.page, pages, update]);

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

            <section aria-label="Recordings" className="mt-8">
              {scene && (
                <SceneBar
                  project={detail}
                  scenes={newestFirst}
                  scene={scene}
                  detail={sceneDetail}
                  version={version}
                  onScene={(next) => update({ sceneId: next })}
                  onVersion={(next) => update({ version: next })}
                />
              )}
              {scene && (
                <div className="mt-6">
                  <Filters filter={filter} update={update} clear={clear} />
                </div>
              )}
              <div className="mt-6">
                {!scene ? (
                  <EmptyState title="No recordings yet">Press Play in Unity with recording on, and the recording appears here.</EmptyState>
                ) : sceneQuery.isError && !sceneDetail ? (
                  <ErrorState error={sceneQuery.error} title="This scene did not load" onRetry={() => sceneQuery.refetch()} />
                ) : list.isError && !data ? (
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
                    target={version === WAITING ? null : ref}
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
