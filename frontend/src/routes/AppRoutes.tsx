import React, { Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import { Skeleton } from '../components/ui/Skeleton';

// Each route is its own chunk. /live is opened inside Power BI Desktop and must not pay for the landing page's 3D or the workspace's features.
// The workspace shell (sidebar, navbar, framer-motion) is only needed for the app pages, not for the landing page or the Power BI window.
const AppLayout = React.lazy(() => import('../components/layout/AppLayout').then((m) => ({ default: m.AppLayout })));
const HomePage = React.lazy(() => import('../pages/HomePage').then((m) => ({ default: m.HomePage })));
const LivePage = React.lazy(() => import('../pages/LivePage').then((m) => ({ default: m.LivePage })));
const WorkspacePage = React.lazy(() => import('../pages/WorkspacePage').then((m) => ({ default: m.WorkspacePage })));
const SettingsPage = React.lazy(() => import('../pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const NotFoundPage = React.lazy(() => import('../pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));

const PageFallback: React.FC = () => (
  <div className="p-8 space-y-4" role="status" aria-label="Loading">
    <Skeleton className="h-8 w-64" />
    <Skeleton className="h-4 w-96 max-w-full" />
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4">
      <Skeleton className="h-28" />
      <Skeleton className="h-28" />
      <Skeleton className="h-28" />
    </div>
  </div>
);

export const AppRoutes: React.FC = () => {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        {/* Full-screen marketing and upload experience */}
        <Route path="/" element={<HomePage />} />

        {/* Opened by Power BI Desktop's External Tools ribbon: no sidebar, one job. */}
        <Route path="/live" element={<LivePage />} />

        {/* Calm application workspace with sidebar and navbar */}
        <Route element={<AppLayout />}>
          <Route path="/workspace" element={<WorkspacePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
};
