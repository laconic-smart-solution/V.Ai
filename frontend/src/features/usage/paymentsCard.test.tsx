import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { PaymentsCard } from './PaymentsCard';

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PaymentsCard />
    </QueryClientProvider>,
  );

describe('PaymentsCard', () => {
  it('lists payments with what happened to them', async () => {
    const payment = (reference: string, status: string) => ({
      reference, status, kind: 'credit', label: 'Top up credit, 1.00 CNY', amount: '1.00', currency: 'CNY',
      created_at: '2026-12-28T10:00:00Z',
    });
    server.use(
      http.get('/api/v1/billing/payments', () =>
        HttpResponse.json([payment('lcx-1', 'PENDING'), payment('lcx-2', 'RECEIVED')]),
      ),
    );
    show();
    expect(await screen.findByText('Added to balance')).toBeInTheDocument();
    expect(screen.getByText('Waiting for payment')).toBeInTheDocument();
    expect(screen.getByText('lcx-2')).toBeInTheDocument();
    expect(screen.getAllByText('1.00 CNY')).toHaveLength(2);
  });

  it('offers to pay only what can still be paid', async () => {
    const payment = (reference: string, status: string, pay_url: string | null) => ({
      reference, status, pay_url, pay_before: pay_url && '2026-12-28T10:30:00Z', kind: 'credit', label: reference,
      amount: '1.00', currency: 'CNY', created_at: '2026-12-28T10:00:00Z',
    });
    server.use(
      http.get('/api/v1/billing/payments', () =>
        HttpResponse.json([payment('a', 'PENDING', 'https://payni.example/pay'), payment('b', 'CANCELLED', null)]),
      ),
    );
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Pay now' }));
    expect(open).toHaveBeenCalledWith('https://payni.example/pay', '_blank', 'noopener,noreferrer');
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    expect(screen.getByText(/^Pay before/)).toBeInTheDocument();
    open.mockRestore();
  });

  it('stays away on a server that does not have the list', async () => {
    let asked = false;
    server.use(
      http.get('/api/v1/billing/payments', () => {
        asked = true;
        return HttpResponse.json({}, { status: 404 });
      }),
    );
    const { container } = show();
    await expect.poll(() => asked).toBe(true);
    expect(container).toBeEmptyDOMElement();
  });
});
