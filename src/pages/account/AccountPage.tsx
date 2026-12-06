import { useAccount } from '../../account/accountApi';
import { PageBody, PageHeader, WorkspaceLayout } from '../../shell/WorkspaceLayout';
import { idleView } from '../../stage/store';
import { useStageView } from '../../stage/useStageView';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { ErrorState, Skeleton } from '../../ui/States';
import { SettingsGrid } from '../../ui/SettingsGrid';
import { DeleteCard, EmailCard, ExportCard, PasswordCard, ProfileCard, SessionsCard, UsageCard } from './AccountSections';

/** /account: who you are, what you use, and the self-service actions (password, email, devices, export, delete). */
export function AccountPage() {
  useWindowTitle('Account');
  useStageView(idleView('account'));
  const account = useAccount();

  return (
    <WorkspaceLayout crumbs={[{ label: 'Account' }]}>
      <PageBody>
        <PageHeader title="Account" meta="Your sign-in, usage and data." />
        <div className="mt-8">
          {account.isPending ? (
            <div className="grid gap-6 lg:grid-cols-2">
              <Skeleton className="h-64" />
              <Skeleton className="h-64" />
            </div>
          ) : account.isError ? (
            <ErrorState error={account.error} title="Your account did not load" onRetry={() => void account.refetch()} />
          ) : (
            <SettingsGrid
              left={
                <>
                  <ProfileCard account={account.data} />
                  <UsageCard account={account.data} />
                </>
              }
              right={
                <>
                  <PasswordCard />
                  <EmailCard account={account.data} />
                  <SessionsCard />
                  <ExportCard />
                </>
              }
              danger={<DeleteCard account={account.data} />}
            />
          )}
        </div>
      </PageBody>
    </WorkspaceLayout>
  );
}
