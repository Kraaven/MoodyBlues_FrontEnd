import { useAuth } from '../auth/useAuth';
import { useWindowTitle } from '../lib/useWindowTitle';
import { PublicLayout } from '../shell/PublicLayout';
import { LinkButton } from '../ui/Button';
import { EmptyState } from '../ui/States';

/** Any address the app does not have. It says so, instead of sending the visitor somewhere else. */
export function NotFoundPage() {
  const { user, isLoading } = useAuth();
  useWindowTitle('Page not found');
  return (
    <PublicLayout>
      <div className="mx-auto w-full max-w-[640px] px-5 py-16 sm:py-24">
        <EmptyState
          title="This page does not exist"
          action={
            isLoading ? null : (
              <div className="flex flex-wrap gap-2">
                {user ? (
                  <LinkButton to="/projects">Go to your projects</LinkButton>
                ) : (
                  <>
                    <LinkButton to="/login">Sign in</LinkButton>
                    <LinkButton to="/" variant="secondary">
                      Home
                    </LinkButton>
                  </>
                )}
                <LinkButton to="/docs" variant="ghost">
                  Read the docs
                </LinkButton>
              </div>
            )
          }
        >
          The address may be mistyped, or the page may have moved. A shared recording link that does not work was probably made private or reset by its owner.
        </EmptyState>
      </div>
    </PublicLayout>
  );
}
