import { useAccount } from '../../account/accountApi';
import { PageBody, PageHeader, WorkspaceLayout } from '../../shell/WorkspaceLayout';
import { idleView } from '../../stage/store';
import { useStageView } from '../../stage/useStageView';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { ErrorState, Skeleton } from '../../ui/States';
import { AccountInfo, DeleteCard, EmailCard, ExportCard, PasswordCard, SessionsCard } from './AccountSections';

/** /account: who you are, what you use, and the self-service actions (password, email, devices, export, delete). */
export function AccountPage() {
  useWindowTitle('Account');
  useStageView(idleView('account'));
  const account = useAccount();

  return (
    <WorkspaceLayout crumbs={[{ label: 'Account' }]}>
      <PageBody width="narrow">
        <PageHeader title="Account" meta="Your sign-in, usage and data." />
        <div className="mt-8 space-y-5">
          {account.isPending ? (
            <>
              <Skeleton className="h-40" />
              <Skeleton className="h-64" />
            </>
          ) : account.isError ? (
            <ErrorState error={account.error} title="Your account did not load" onRetry={() => void account.refetch()} />
          ) : (
            <>
              <AccountInfo account={account.data} />
              <PasswordCard />
              <EmailCard account={account.data} />
              <SessionsCard />
              <ExportCard />
              <DeleteCard account={account.data} />
            </>
          )}
        </div>
      </PageBody>
    </WorkspaceLayout>
  );
}
