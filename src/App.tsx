import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AdminRoute } from './auth/AdminRoute';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { AccountPage } from './pages/account/AccountPage';
import { AuthPage } from './pages/auth/AuthPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { InvitePage } from './pages/auth/InvitePage';
import { PrivacyPage } from './pages/legal/PrivacyPage';
import { TermsPage } from './pages/legal/TermsPage';
import { DocsPage } from './pages/docs/DocsPage';
import { LandingPage } from './pages/LandingPage';
import { LobbyPage } from './pages/LobbyPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { NewProjectPage } from './pages/NewProjectPage';
import { ProjectHome } from './pages/project/ProjectHome';
import { ProjectSettingsPage } from './pages/settings/ProjectSettingsPage';
import { SetupPage } from './pages/setup/SetupPage';
import { loadStudioPage } from './studio/studioChunk';
import { StagePreloader } from './stage/StagePreloader';
import { PrefetchHost } from './prefetch/PrefetchHost';
import { Mark } from './ui/Logo';

// three.js, the replay engine and the studio load only when something is opened in 3D.
// The admin dashboard is its own chunk, fetched only by administrators.
const AdminPage = lazy(() => import('./pages/admin/AdminPage'));
const StudioPage = lazy(loadStudioPage);
// The embeddable player is for iframes on other sites: its own chunk, and none of the app's chrome.
const EmbedPage = lazy(() => import('./embed/EmbedPage'));
// The persistent Stage loads in its own chunk, after the shell has painted.
const StageHost = lazy(() => import('./stage/StageHost'));

function RouteFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <Mark className="animate-pulse text-[40px]" />
    </div>
  );
}

export default function App() {
  return (
    <>
      <Suspense fallback={null}>
        <StageHost />
      </Suspense>
      <StagePreloader />
      <PrefetchHost />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<AuthPage key="login" mode="login" />} />
          <Route path="/register" element={<AuthPage key="register" mode="register" />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/invite" element={<InvitePage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/docs" element={<DocsPage />} />
          {/* Public and anonymous: one shared session in the studio, read only. */}
          <Route path="/share/:token" element={<StudioPage />} />
          {/* The same recording for an iframe: the replay and a minimal timeline, if its owner allows embedding. */}
          <Route path="/embed/:token" element={<EmbedPage />} />

          <Route element={<ProtectedRoute />}>
            <Route path="/projects" element={<LobbyPage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/projects/new" element={<NewProjectPage />} />
            <Route path="/projects/:projectId" element={<ProjectHome />} />
            <Route path="/projects/:projectId/settings" element={<ProjectSettingsPage />} />
            <Route path="/projects/:projectId/setup" element={<SetupPage />} />
            <Route path="/projects/:projectId/scenes/:sceneId/view" element={<StudioPage />} />
            <Route path="/projects/:projectId/scenes/:sceneId/sessions/:sessionId" element={<StudioPage />} />

            <Route element={<AdminRoute />}>
              <Route path="/admin/*" element={<AdminPage />} />
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </>
  );
}
