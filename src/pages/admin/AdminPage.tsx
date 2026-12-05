import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { PageBody, PageHeader, WorkspaceLayout } from '../../shell/WorkspaceLayout';
import { idleView } from '../../stage/store';
import { useStageView } from '../../stage/useStageView';
import { cn } from '../../ui/cn';
import { AccountDetailPage } from './AccountDetailPage';
import { AccountsPage } from './AccountsPage';
import { AuditPage } from './AuditPage';
import { JobsPage } from './JobsPage';
import { OverviewPage } from './OverviewPage';
import { SettingsPage } from './SettingsPage';

const SECTIONS = [
  { to: '/admin', label: 'Overview', end: true },
  { to: '/admin/accounts', label: 'Accounts', end: false },
  { to: '/admin/settings', label: 'Settings', end: false },
  { to: '/admin/jobs', label: 'Jobs', end: false },
  { to: '/admin/audit', label: 'Audit log', end: false },
];

/** The administrator's dashboard. Loaded lazily and reached only by administrators (see AdminRoute). */
export default function AdminPage() {
  useStageView(idleView('admin'));
  return (
    <WorkspaceLayout crumbs={[{ label: 'Admin', to: '/admin' }]}>
      <PageBody>
        <PageHeader title="Admin" meta="Usage, accounts, limits and background jobs." />
        <nav aria-label="Admin sections" className="-mx-5 mt-6 overflow-x-auto border-b border-rule px-5 sm:mx-0 sm:px-0">
          <ul className="flex min-w-max gap-5">
            {SECTIONS.map((s) => (
              <li key={s.to}>
                <NavLink
                  to={s.to}
                  end={s.end}
                  className={({ isActive }) =>
                    cn('relative -mb-px flex h-10 items-center text-[14px] transition-colors', isActive ? 'text-accent after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-accent' : 'text-fg-3 hover:text-fg-2')
                  }
                >
                  {s.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-6">
          <Routes>
            <Route index element={<OverviewPage />} />
            <Route path="accounts" element={<AccountsPage />} />
            <Route path="accounts/:userId" element={<AccountDetailPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="jobs" element={<JobsPage />} />
            <Route path="audit" element={<AuditPage />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </div>
      </PageBody>
    </WorkspaceLayout>
  );
}
