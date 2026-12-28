import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ExchangeRate, pricingApi } from '@/api/endpoints/pricing';
import { createMoney, EXCHANGE_RATE_KEY, MoneyProvider, useMoney } from './money';

function Cost() {
  const money = useMoney();
  return <p>{`${money.cost('0.0528')} ${money.balance('7.83')} ${money.currency}`}</p>;
}

function show(client = new QueryClient()) {
  render(
    <QueryClientProvider client={client}>
      <MoneyProvider>
        <Cost />
      </MoneyProvider>
    </QueryClientProvider>,
  );
  return client;
}

const server = (...answers: (ExchangeRate | Error)[]) => {
  const spy = vi.spyOn(pricingApi, 'exchangeRate');
  for (const answer of answers) {
    if (answer instanceof Error) spy.mockRejectedValueOnce(answer);
    else spy.mockResolvedValueOnce(answer);
  }
  return spy;
};

afterEach(() => vi.restoreAllMocks());

describe('money', () => {
  it('shows USD amounts in the chosen currency', async () => {
    server({ currency: 'CNY', per_usd: '7.142857142857142857142857143' });
    show();
    expect(await screen.findByText('¥0.3771 ¥55.93 CNY')).toBeInTheDocument();
  });

  it.each([
    ['there is no rate', { currency: 'CNY', per_usd: null }],
    ['the server is older', { currency: 'CNY' }],
    ['the server does not answer', new Error('404')],
  ])('stays in USD when %s', async (_, answer) => {
    const spy = server(answer);
    show();
    await vi.waitFor(() => expect(spy).toHaveBeenCalled());
    expect(await screen.findByText('$0.0528 $7.83 USD')).toBeInTheDocument();
  });

  it('keeps the last rate through a short outage', async () => {
    server({ currency: 'CNY', per_usd: '7' }, { currency: 'CNY', per_usd: null });
    const client = show();
    await screen.findByText(/CNY/);
    await client.refetchQueries({ queryKey: EXCHANGE_RATE_KEY });
    expect(screen.getByText('¥0.3696 ¥54.81 CNY')).toBeInTheDocument();
  });

  it('handles missing, small and negative amounts', () => {
    const money = createMoney('USD', 1);
    expect([money.balance(null), money.cost(undefined), money.cost(0.0004), money.balance('-0.25')]).toEqual([
      '—', '$0.00', '$0.0004', '-$0.25',
    ]);
  });
});
