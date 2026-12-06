import { useParams } from 'react-router-dom';
import { useProject } from '../../api/queries';
import { usePrefetchFocus } from '../../prefetch/usePrefetchFocus';
import { ShareDefaultsEditor } from '../../share/ShareDefaultsEditor';
import { PageBody, PageHeader, WorkspaceLayout } from '../../shell/WorkspaceLayout';
import { idleView } from '../../stage/store';
import { useStageView } from '../../stage/useStageView';
import { SettingsGrid, SettingsTile } from '../../ui/SettingsGrid';
import { ErrorState, Skeleton } from '../../ui/States';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { ProjectDanger } from './ProjectDanger';
import { ProjectKeys } from './ProjectKeys';
import { ProjectNotifications } from './ProjectNotifications';
import { ProjectUsage } from './ProjectUsage';

/** Everything about a project that is not its recordings: Unity keys, share defaults, emails, quotas, rename and delete. Laid out as a tile grid. */
export function ProjectSettingsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const project = useProject(projectId);
  usePrefetchFocus(projectId);
  const data = project.data;
  useWindowTitle(data ? `Settings · ${data.name}` : 'Settings');
  useStageView(idleView('project-settings'));

  return (
    <WorkspaceLayout
      crumbs={[
        { label: 'Projects', to: '/projects' },
        { label: data?.name ?? 'Project', to: `/projects/${projectId}`, switcher: true },
        { label: 'Settings' },
      ]}
    >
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
            <PageHeader title="Settings" meta={data.name} />
            <div className="mt-8">
              <SettingsGrid
                left={
                  <>
                    <SettingsTile title="Unity keys" lead="Two keys link a Unity project to this dashboard.">
                      <ProjectKeys project={data} />
                    </SettingsTile>
                    <SettingsTile title="Notifications">
                      <ProjectNotifications projectId={data.id} />
                    </SettingsTile>
                    <SettingsTile title="Recording and usage">
                      <ProjectUsage project={data} />
                    </SettingsTile>
                  </>
                }
                right={
                  <SettingsTile title="Share defaults" lead="New share links start with these settings. Links that are already shared keep their own.">
                    <ShareDefaultsEditor project={data} />
                  </SettingsTile>
                }
                danger={
                  <SettingsTile title="Danger zone" tone="danger">
                    <ProjectDanger project={data} />
                  </SettingsTile>
                }
              />
            </div>
          </>
        )}
      </PageBody>
    </WorkspaceLayout>
  );
}
