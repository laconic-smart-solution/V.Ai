import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthProvider } from '@/auth/AuthProvider';
import { clearAccessToken, setAccessToken } from '@/auth/tokenStorage';
import { AdminUsersPage } from '@/features/admin/AdminUsersPage';
import { server } from '@/test/msw/server';

const admin = {
  id: 'user-admin-1',
  employee_id: 'E100',
  username: 'admin',
  email: 'admin@example.com',
  display_name: 'Admin',
  department: null,
  is_active: true,
  roles: ['SUPER_ADMIN'],
  claude_access_eligible: 'APPROVED',
  claude_eligibility_note: null,
  last_login_at: null,
  created_at: '2026-12-10T00:00:00Z',
  updated_at: '2026-12-10T00:00:00Z',
  permissions: ['users:read', 'users:write', 'roles:assign', 'admin:dashboard'],
};

describe('AdminUsersPage', () => {
  beforeEach(() => {
    clearAccessToken();
    setAccessToken('test-token', Date.now() / 1000 + 3600);
  });

  it('shows Approve button for pending users and approves Claude access on click', async () => {
    const user = userEvent.setup();
    let approved = false;
    let patchBody: Record<string, unknown> | null = null;

    server.use(
      http.get('/api/v1/users/me', () => HttpResponse.json(admin)),
      http.get('/api/v1/departments', () => HttpResponse.json([])),
      http.get('/api/v1/users', () =>
        HttpResponse.json({
          items: [
            {
              id: 'u-pending-1',
              employee_id: 'bob',
              username: 'bob',
              email: 'bob@example.com',
              display_name: 'Bob Dev',
              department: null,
              is_active: true,
              roles: ['USER'],
              claude_access_eligible: approved ? 'APPROVED' : 'PENDING',
              claude_eligibility_note: approved ? 'Approved by admin' : 'Self-registered',
              last_login_at: null,
              created_at: '2026-12-12T00:00:00Z',
              updated_at: '2026-12-12T00:00:00Z',
            },
          ],
          total: 1,
          limit: 25,
          offset: 0,
        }),
      ),
      http.patch('/api/v1/users/u-pending-1', async ({ request }) => {
        patchBody = (await request.json()) as Record<string, unknown>;
        approved = true;
        return HttpResponse.json({
          id: 'u-pending-1',
          employee_id: 'bob',
          username: 'bob',
          email: 'bob@example.com',
          display_name: 'Bob Dev',
          department: null,
          is_active: true,
          roles: ['USER'],
          claude_access_eligible: 'APPROVED',
          claude_eligibility_note: 'Approved by admin',
          last_login_at: null,
          created_at: '2026-12-12T00:00:00Z',
          updated_at: '2026-12-12T00:00:00Z',
        });
      }),
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <MemoryRouter>
            <AdminUsersPage />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );

    const approveBtn = await screen.findByRole('button', { name: /approve bob/i });
    await user.click(approveBtn);

    await waitFor(() => expect(approved).toBe(true));
    expect(patchBody).toMatchObject({ claude_access_eligible: 'APPROVED' });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /approve bob/i })).not.toBeInTheDocument(),
    );
  });

  it('saves a Claude key and shows a generated LCN key once', async () => {
    const user = userEvent.setup();
    let claudeBody: Record<string, unknown> | null = null;

    server.use(
      http.get('/api/v1/users/me', () => HttpResponse.json(admin)),
      http.get('/api/v1/departments', () => HttpResponse.json([])),
      http.get('/api/v1/users', () =>
        HttpResponse.json({
          items: [
            {
              id: 'u-pending-1',
              employee_id: 'bob',
              username: 'bob',
              email: 'bob@example.com',
              display_name: 'Bob Dev',
              department: null,
              is_active: true,
              roles: ['USER'],
              claude_access_eligible: 'APPROVED',
              claude_eligibility_note: null,
              claude_key_hint: null,
              lcn_key_prefix: null,
              last_login_at: null,
              created_at: '2026-12-12T00:00:00Z',
              updated_at: '2026-12-12T00:00:00Z',
            },
          ],
          total: 1,
          limit: 25,
          offset: 0,
        }),
      ),
      http.put('/api/v1/users/u-pending-1/claude-key', async ({ request }) => {
        claudeBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ configured: true, hint: 'WXYZ' });
      }),
      http.post('/api/v1/users/u-pending-1/lcn-key', () =>
        HttpResponse.json({ api_key: 'lcn_secretvalue', prefix: 'lcn_secret' }),
      ),
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <MemoryRouter>
            <AdminUsersPage />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );

    await user.click(await screen.findByRole('button', { name: /set claude key for bob/i }));
    await user.type(screen.getByLabelText(/claude api key/i), 'sk-ant-test-key');
    await user.click(screen.getByRole('button', { name: /save key/i }));
    await waitFor(() => expect(claudeBody).toEqual({ api_key: 'sk-ant-test-key' }));
    expect(await screen.findByText('…WXYZ')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /close dialog/i }));

    await user.click(await screen.findByRole('button', { name: /generate lcn key for bob/i }));
    await user.click(screen.getByRole('button', { name: /^generate lcn key$/i }));
    expect(await screen.findByDisplayValue('lcn_secretvalue')).toBeInTheDocument();
  });
});
