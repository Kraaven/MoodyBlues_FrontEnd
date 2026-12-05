import { Navigate, Outlet } from 'react-router-dom';
import { Mark } from '../ui/Logo';
import { adminAccess } from './adminGuard';
import { useAuth } from './useAuth';

/** Inside ProtectedRoute: lets administrators through and sends everyone else home. */
export function AdminRoute() {
  const { user, isLoading } = useAuth();
  const access = adminAccess(isLoading, user);

  if (access === 'wait') {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Mark className="animate-pulse text-[40px]" />
      </div>
    );
  }
  if (access === 'deny') return <Navigate to="/projects" replace />;
  return <Outlet />;
}
