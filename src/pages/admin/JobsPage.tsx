import { useAdminJobs, useRetryScene, useRetrySession } from '../../api/admin';
import { errorText } from '../../api/client';
import { formatAgo, formatBytes, formatCount, formatDateTime, sessionHandle } from '../../lib/format';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorState, Skeleton } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { Panel, Stat, TableWrap, td, th } from './parts';

export function JobsPage() {
  useWindowTitle('Jobs');
  const jobs = useAdminJobs();
  const retrySession = useRetrySession();
  const retryScene = useRetryScene();
  const notify = useToast();

  if (jobs.isPending) return <Skeleton className="h-64" />;
  if (jobs.isError) return <ErrorState error={jobs.error} title="The jobs did not load" onRetry={() => void jobs.refetch()} />;
  const { queue, failedSessions, failedScenes } = jobs.data;
  const failed = (err: unknown) => notify(errorText(err, 'Could not retry.'), 'error');

  return (
    <div className="space-y-5">
      <Panel title="Queue">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4 lg:grid-cols-7">
          <Stat label="Queued" value={queue.queued} />
          <Stat label="Compiling" value={queue.compiling} />
          <Stat label="Waiting for scene" value={queue.waitingForScene} />
          <Stat label="Scenes pending" value={queue.scenesPending} />
          <Stat label="Scenes processing" value={queue.scenesProcessing} />
          <Stat label="Failed recordings" value={formatCount(queue.failedSessions)} tone={queue.failedSessions > 0 ? 'bad' : undefined} />
          <Stat label="Failed scenes" value={formatCount(queue.scenesFailed)} tone={queue.scenesFailed > 0 ? 'bad' : undefined} />
        </dl>
      </Panel>

      <Panel title="Failed recordings" aside={failedSessions.length === 100 ? 'First 100' : undefined}>
        {failedSessions.length === 0 ? (
          <EmptyState title="No failed recordings">Every recording has compiled.</EmptyState>
        ) : (
          <TableWrap label="Failed recordings">
            <thead>
              <tr>
                <th className={th}>Recording</th>
                <th className={th}>Project</th>
                <th className={th}>Owner</th>
                <th className={th}>Created</th>
                <th className={`${th} text-right`}>Raw log</th>
                <th className={th}>Error</th>
                <th className={th}>
                  <span className="sr-only">Retry</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {failedSessions.map((j) => (
                <tr key={j.sessionId}>
                  <td className={`${td} font-mono text-[12px] text-fg`}>{sessionHandle(j.sessionId)}</td>
                  <td className={td}>{j.projectName}</td>
                  <td className={`${td} break-all`}>{j.ownerEmail}</td>
                  <td className={`${td} whitespace-nowrap`} title={formatDateTime(j.createdAtUtc)}>
                    {formatAgo(j.createdAtUtc)}
                  </td>
                  <td className={`${td} tabular text-right`}>{formatBytes(j.rawLogSizeBytes)}</td>
                  <td className={`${td} max-w-[320px] break-words text-danger-soft`}>{j.errorMessage ?? 'No message'}</td>
                  <td className={td}>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={retrySession.isPending && retrySession.variables === j.sessionId}
                      onClick={() => retrySession.mutate(j.sessionId, { onSuccess: () => notify('Queued to compile again.'), onError: failed })}
                    >
                      Retry
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Panel>

      <Panel title="Failed scenes" aside={failedScenes.length === 100 ? 'First 100' : undefined}>
        {failedScenes.length === 0 ? (
          <EmptyState title="No failed scenes">Every uploaded scene has processed.</EmptyState>
        ) : (
          <TableWrap label="Failed scenes">
            <thead>
              <tr>
                <th className={th}>Scene</th>
                <th className={th}>Project</th>
                <th className={th}>Owner</th>
                <th className={`${th} text-right`}>Version</th>
                <th className={th}>Uploaded</th>
                <th className={th}>Error</th>
                <th className={th}>
                  <span className="sr-only">Retry</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {failedScenes.map((j) => {
                const id = `${j.projectId}/${j.sceneId}/${j.hash}`;
                return (
                  <tr key={id}>
                    <td className={`${td} break-all font-mono text-[12px] text-fg`}>{j.sceneId}</td>
                    <td className={td}>{j.projectName}</td>
                    <td className={`${td} break-all`}>{j.ownerEmail}</td>
                    <td className={`${td} tabular text-right`}>{j.version}</td>
                    <td className={`${td} whitespace-nowrap`} title={formatDateTime(j.createdAtUtc)}>
                      {formatAgo(j.createdAtUtc)}
                    </td>
                    <td className={`${td} max-w-[320px] break-words text-danger-soft`}>{j.errorMessage ?? 'No message'}</td>
                    <td className={td}>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={retryScene.isPending && retryScene.variables?.hash === j.hash && retryScene.variables?.sceneId === j.sceneId}
                        onClick={() => retryScene.mutate({ projectId: j.projectId, sceneId: j.sceneId, hash: j.hash }, { onSuccess: () => notify('Queued to process again.'), onError: failed })}
                      >
                        Retry
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Panel>
    </div>
  );
}
