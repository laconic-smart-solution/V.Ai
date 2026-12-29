import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { usageApi } from '@/api/endpoints';
import { queryKeys } from '@/api/queryKeys';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { type MessageKey, useI18n } from '@/i18n';
import { openExternalLink } from '@/lib/externalLinks';
import { formatDateTime } from '@/lib/utils';

const STATUS: Record<string, [MessageKey, BadgeProps['variant']]> = {
  RECEIVED: ['payments.received', 'success'],
  PAID: ['payments.paid', 'info'],
  PENDING: ['payments.pending', 'warning'],
  CANCELLED: ['payments.cancelled', 'secondary'],
};

/** Every top-up and payment of the signed-in person. */
export function PaymentsCard() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: queryKeys.usagePayments,
    queryFn: () => usageApi.payments(),
    retry: false,
    // The server confirms an open payment within a minute.
    refetchInterval: (query) => (query.state.data?.some((p) => p.status === 'PENDING') ? 15_000 : false),
    // People come back here from the payment page.
    refetchOnWindowFocus: true,
  });

  // Money that just arrived changes the balance shown above.
  const received = data?.filter((p) => p.status === 'RECEIVED').length;
  const before = useRef(received);
  useEffect(() => {
    if (before.current !== undefined && received !== undefined && received > before.current) {
      void queryClient.invalidateQueries({ queryKey: ['usage', 'me'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.usageCredit });
    }
    before.current = received;
  }, [received, queryClient]);

  if (!data) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('payments.title')}</CardTitle>
        <CardDescription>{t('payments.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{t('payments.empty')}</p>
        ) : (
          <ul className="divide-y divide-border">
            {data.map((payment) => {
              const payUrl = payment.pay_url;
              const [label, variant] = STATUS[payment.status] ?? [null, 'secondary' as const];
              return (
                <li key={payment.reference} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{payment.label}</p>
                    <p className="break-all text-xs text-muted-foreground">
                      <time dateTime={payment.created_at}>{formatDateTime(payment.created_at)}</time>
                      {' · '}
                      <span className="font-mono">{payment.reference}</span>
                    </p>
                    {payUrl && payment.pay_before && (
                      <p className="text-xs text-muted-foreground">
                        {t('payments.payBefore', { time: formatDateTime(payment.pay_before) })}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {payUrl && (
                      <Button size="sm" onClick={() => openExternalLink(payUrl)}>
                        {t('payments.payNow')}
                      </Button>
                    )}
                    <Badge variant={variant}>{label ? t(label) : payment.status}</Badge>
                    <span className="text-sm font-semibold tabular-nums">
                      {payment.amount} {payment.currency}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
