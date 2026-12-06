import type { ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { useProject } from '../../api/queries';
import { usePrefetchFocus } from '../../prefetch/usePrefetchFocus';
import { ShareDefaultsEditor } from '../../share/ShareDefaultsEditor';
import { PageBody, PageHeader, Panel, WorkspaceLayout } from '../../shell/WorkspaceLayout';
import { useProjectBackdrop } from '../../stage/useProjectBackdrop';
import { ErrorState, Skeleton } from '../../ui/States';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { ProjectDanger } from './ProjectDanger';
import { ProjectKeys } from './ProjectKeys';
import { ProjectNotifications } from './ProjectNotifications';
import { ProjectUsage } from './ProjectUsage';

/** Everything about a project that is not its recordings: Unity keys, share defaults, emails, quotas, rename and delete. One quiet column. */
export function ProjectSettingsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const project = useProject(projectId);
  usePrefetchFocus(projectId);
  const data = project.data;
  useWindowTitle(data ? `Settings · ${data.name}` : 'Settings');
  useProjectBackdrop(data);

  return (
    <WorkspaceLayout
      backdrop
      crumbs={[
        { label: 'Projects', to: '/projects' },
        { label: data?.name ?? 'Project', to: `/projects/${projectId}`, switcher: true },
        { label: 'Settings' },
      ]}
    >
      <PageBody width="narrow">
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
            <div className="mt-8 space-y-6">
              <Section title="Unity keys" lead="Two keys link a Unity project to this dashboard.">
                <ProjectKeys project={data} />
              </Section>
              <Section title="Share defaults" lead="New share links start with these settings. Links that are already shared keep their own.">
                <ShareDefaultsEditor project={data} />
              </Section>
              <Section title="Notifications">
                <ProjectNotifications projectId={data.id} />
              </Section>
              <Section title="Recording and usage">
                <ProjectUsage project={data} />
              </Section>
              <Section title="Danger zone">
                <ProjectDanger project={data} />
              </Section>
            </div>
          </>
        )}
      </PageBody>
    </WorkspaceLayout>
  );
}

function Section({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  const id = `settings-${title.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <Panel className="p-5 sm:p-6">
      <section aria-labelledby={id}>
      <h2 id={id} className="display text-[20px] text-fg">
        {title}
      </h2>
      {lead && <p className="mt-1 text-[13px] text-fg-2">{lead}</p>}
      <div className="mt-5">{children}</div>
      </section>
    </Panel>
  );
}
