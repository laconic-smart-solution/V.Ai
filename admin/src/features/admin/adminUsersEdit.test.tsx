import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { AdminUsersPage } from '@/features/admin/AdminUsersPage';
import { server } from '@/test/msw/server';

vi.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ can: () => true, authMode: 'sso' }) }));

function renderUser(roles: string[]) {
  const user = {
    id: 'user-1', employee_id: 'E1', username: 'will', email: 'will@example.com', display_name: 'Will',
    department: null, is_active: true, roles, claude_access_eligible: 'APPROVED',
    claude_eligibility_note: null, last_login_at: null,
    created_at: '2026-12-12T00:00:00Z', updated_at: '2026-12-12T00:00:00Z',
  };
  const bodies: Record<string, unknown>[] = [];
  server.use(
    http.get('*/api/v1/users', () => HttpResponse.json({ items: [user], total: 1, limit: 25, offset: 0 })),
    http.get('*/api/v1/departments', () => HttpResponse.json([])),
    http.get('*/api/v1/pricing', () => HttpResponse.json({ page: { currency: 'THB' } })),
    http.post('*/api/v1/users', async ({ request }) => {
      bodies.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json({ ...user, username: 'ada', verification_required: true }, { status: 201 });
    }),
    http.patch('*/api/v1/users/user-1', async ({ request }) => {
      bodies.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json(user);
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <AdminUsersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return bodies;
}

it('leaves the role out when only the name changed, so an unknown role cannot block the save', async () => {
  const bodies = renderUser(['USER']);
  await userEvent.click(await screen.findByRole('button', { name: 'Edit will' }));
  await userEvent.type(screen.getByLabelText('Display name'), ' Smith');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(bodies).toHaveLength(1));
  expect(bodies[0]!.display_name).toBe('Will Smith');
  expect(bodies[0]).not.toHaveProperty('roles');
});

it('sends the roles when they changed', async () => {
  const bodies = renderUser(['USER']);
  await userEvent.click(await screen.findByRole('button', { name: 'Edit will' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'AUDITOR' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(bodies).toHaveLength(1));
  expect(bodies[0]!.roles).toEqual(['USER', 'AUDITOR']);
});

it('creates a user with the USER role, a password and starting credit in one request', async () => {
  const bodies = renderUser(['USER']);
  await userEvent.click(await screen.findByRole('button', { name: /create user/i }));
  await userEvent.type(screen.getByLabelText('Employee ID'), 'E9');
  await userEvent.type(screen.getByLabelText('Username'), 'ada');
  await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
  await userEvent.type(screen.getByLabelText('Display name'), 'Ada');
  await userEvent.type(screen.getByLabelText('Password'), 'long-enough');
  expect(screen.queryByLabelText(/budget/i)).toBeNull();
  expect(screen.queryByText('DEVELOPER')).toBeNull();

  const credit = await screen.findByLabelText('Credit balance (THB)');
  const submit = screen.getAllByRole('button', { name: 'Create user' }).at(-1)!;
  await userEvent.type(credit, '12.505');
  expect(submit).toBeDisabled();
  await userEvent.clear(credit);
  await userEvent.type(credit, '12.50');
  await userEvent.click(submit);
  await waitFor(() => expect(bodies).toHaveLength(1));
  expect(bodies[0]).toMatchObject({ roles: ['USER'], password: 'long-enough', credit_amount: '12.50' });
});
