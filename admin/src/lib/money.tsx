import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { type ExchangeRate, pricingApi } from '@/api/endpoints/pricing';
import { type CurrencyCode, normalizeCurrency } from './currency';

const SYMBOLS: Record<CurrencyCode, string> = { USD: '$', CNY: '¥', THB: '฿', SGD: 'S$', MMK: 'K' };

export function formatMoney(amount: number, currency: CurrencyCode, maxDigits = 2): string {
  const digits = { minimumFractionDigits: 2, maximumFractionDigits: maxDigits };
  return `${amount < 0 ? '-' : ''}${SYMBOLS[currency]}${Math.abs(amount).toLocaleString('en-US', digits)}`;
}

type Usd = string | number | null | undefined;

export interface Money {
  currency: CurrencyCode;
  /** A USD amount as a number in the shown currency. */
  convert: (usd: Usd) => number;
  /** An estimated cost, with more digits when it is small. */
  cost: (usd: Usd) => string;
  /** A credit balance. It can dip just below zero, because a running reply is allowed to finish. */
  balance: (usd: Usd) => string;
}

/** Costs and credit are counted and saved in USD. This only changes how they are shown. */
export function createMoney(currency: CurrencyCode, perUsd: number): Money {
  const convert = (usd: Usd) => {
    const value = Number(usd ?? 0);
    return Number.isFinite(value) ? value * perUsd : 0;
  };
  return {
    currency,
    convert,
    cost: (usd) => formatMoney(convert(usd), currency, 4),
    balance: (usd) =>
      usd == null || usd === '' || !Number.isFinite(Number(usd)) ? '—' : formatMoney(convert(usd), currency),
  };
}

const MoneyContext = createContext<Money>(createMoney('USD', 1));

export const EXCHANGE_RATE_KEY = ['exchange-rate'] as const;

/** Shows money in the currency chosen on the Plans page. Without a rate it stays in USD, which is always right. */
export function MoneyProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const { data } = useQuery({
    queryKey: EXCHANGE_RATE_KEY,
    queryFn: async () => {
      const next = await pricingApi.exchangeRate();
      const last = client.getQueryData<ExchangeRate>(EXCHANGE_RATE_KEY);
      // A short outage keeps the last rate, so the page does not jump between currencies.
      return !next.per_usd && last?.per_usd && last.currency === next.currency ? last : next;
    },
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    retry: false,
  });
  const perUsd = Number(data?.per_usd);
  const currency = normalizeCurrency(data?.currency);
  const money = useMemo(
    () => (perUsd > 0 && Number.isFinite(perUsd) ? createMoney(currency, perUsd) : createMoney('USD', 1)),
    [currency, perUsd],
  );
  return <MoneyContext value={money}>{children}</MoneyContext>;
}

export function useMoney(): Money {
  return useContext(MoneyContext);
}
