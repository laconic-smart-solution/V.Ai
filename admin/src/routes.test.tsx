import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthProvider } from '@/auth/AuthProvider';
import { clearAccessToken, setAccessToken } from '@/auth/tokenStorage';
import { router } from '@/routes';
import { server } from '@/test/msw/server';

async function openAs(permissions: string[], path = '/') {
  server.use(
    http.get('/api/v1/users/me', () =>
      HttpResponse.json({ id: 'u1', username: 'ada', display_name: 'Ada', roles: [], permissions }),
    ),
    http.get('*', () => HttpResponse.json({ items: [], total: 0, limit: 25, offset: 0 })),
  );
  setAccessToken('test-token', Date.now() / 1000 + 3600);
  await act(() => router.navigate(path));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('admin site', () => {
  beforeEach(() => clearAccessToken());

  it('opens the overview and lists only the pages this person may see', async () => {
    await openAs(['admin:dashboard', 'audit:read']);
    expect(await screen.findByRole('link', { name: 'Audit Log' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Users & Depts' })).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin');
  });

  it('shows nothing to a person who is not an administrator', async () => {
    await openAs(['coding:use'], '/admin/users');
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Administration' })).not.toBeInTheDocument();
  });

  it('asks people who are not signed in to sign in, without offering registration', async () => {
    await act(() => router.navigate('/admin/users'));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByLabelText('Password')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.queryByText('Register')).not.toBeInTheDocument();
  });
});
