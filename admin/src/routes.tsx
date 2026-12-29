/* eslint-disable react-refresh/only-export-components */
import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate } from 'react-router';
import { RequireAuth, RequirePermission } from '@/auth/guards';
import { LoginPage } from '@/auth/LoginPage';
import { AppShell } from '@/components/shared/AppShell';
import { LoadingState } from '@/components/shared/LoadingState';
import { NotFoundPage } from '@/components/shared/NotFoundPage';

const AdminDashboardPage = lazy(() =>
  import('@/features/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })),
);
const AdminUsersPage = lazy(() =>
  import('@/features/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })),
);
const AdminUserDetailPage = lazy(() =>
  import('@/features/admin/AdminUserDetailPage').then((m) => ({ default: m.AdminUserDetailPage })),
);
const AdminSessionChatPage = lazy(() =>
  import('@/features/admin/AdminSessionChatPage').then((m) => ({ default: m.AdminSessionChatPage })),
);
const AdminWorkspacesPage = lazy(() =>
  import('@/features/admin/AdminWorkspacesPage').then((m) => ({ default: m.AdminWorkspacesPage })),
);
const AdminUsagePage = lazy(() =>
  import('@/features/admin/AdminUsagePage').then((m) => ({ default: m.AdminUsagePage })),
);
const AdminPlansPage = lazy(() =>
  import('@/features/admin/AdminPlansPage').then((m) => ({ default: m.AdminPlansPage })),
);
const AdminAuditPage = lazy(() =>
  import('@/features/admin/AdminAuditPage').then((m) => ({ default: m.AdminAuditPage })),
);

function LazyRoute({ children }: { children: ReactNode }) {
  return <Suspense fallback={<LoadingState label="Loading page…" />}>{children}</Suspense>;
}

export const router = createBrowserRouter([
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      {
        index: true,
        element: <Navigate to="/admin" replace />,
      },
      {
        path: 'admin',
        element: (
          <RequirePermission permission="admin:dashboard">
            <LazyRoute>
              <AdminDashboardPage />
            </LazyRoute>
          </RequirePermission>
        ),
      },
      {
        path: 'admin/users',
        element: (
          <RequirePermission permission="users:read">
            <LazyRoute>
              <AdminUsersPage />
            </LazyRoute>
          </RequirePermission>
        ),
      },
      {
        path: 'admin/users/:userId',
        element: (
          <RequirePermission permission="users:read">
            <LazyRoute>
              <AdminUserDetailPage />
            </LazyRoute>
          </RequirePermission>
        ),
      },
      {
        path: 'admin/users/:userId/sessions/:sessionId',
        element: (
          <RequirePermission permission="users:read">
            <LazyRoute>
              <AdminSessionChatPage />
            </LazyRoute>
          </RequirePermission>
        ),
      },
      {
        path: 'admin/workspaces',
        element: (
          <RequirePermission permission="workspaces:read_all">
            <LazyRoute>
              <AdminWorkspacesPage />
            </LazyRoute>
          </RequirePermission>
        ),
      },
      {
        path: 'admin/usage',
        element: (
          <RequirePermission permission="usage:read_all">
            <LazyRoute>
              <AdminUsagePage />
            </LazyRoute>
          </RequirePermission>
        ),
      },
      {
        path: 'admin/plans',
        element: (
          <RequirePermission permission="users:write">
            <LazyRoute>
              <AdminPlansPage />
            </LazyRoute>
          </RequirePermission>
        ),
      },
      {
        path: 'admin/audit',
        element: (
          <RequirePermission permission="audit:read">
            <LazyRoute>
              <AdminAuditPage />
            </LazyRoute>
          </RequirePermission>
        ),
      },
      {
        path: '*',
        element: <NotFoundPage />,
      },
    ],
  },
]);
