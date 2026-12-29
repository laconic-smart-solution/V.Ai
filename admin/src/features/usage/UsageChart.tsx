import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatMoney, useMoney } from '@/lib/money';
import { formatNumber } from '@/lib/utils';

export function UsageChart({ days }: { days: { day: string; tokens: number; usd: number }[] }) {
  const money = useMoney();
  const data = days.map((d) => ({ day: d.day, tokens: d.tokens, cost: money.convert(d.usd) }));
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="day" tick={{ fontSize: 11 }} />
          <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
          <YAxis
            yAxisId="right"
            orientation="right"
            tickFormatter={(v: number) => formatMoney(v, money.currency)}
            tick={{ fontSize: 11 }}
          />
          <Tooltip
            cursor={{ fill: 'var(--muted)', opacity: 0.5 }}
            contentStyle={{
              background: 'var(--popover)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              fontSize: 12,
            }}
            labelStyle={{ color: 'var(--popover-foreground)', fontWeight: 600 }}
            itemStyle={{ color: 'var(--popover-foreground)' }}
            formatter={(value, name, item) => [
              item.dataKey === 'cost' ? formatMoney(Number(value), money.currency, 4) : formatNumber(Number(value)),
              name,
            ]}
          />
          <Legend formatter={(name) => <span className="text-xs text-muted-foreground">{name}</span>} />
          <Bar yAxisId="left" dataKey="tokens" name="Tokens" fill="#8f80ff" radius={[6, 6, 0, 0]} />
          <Bar
            yAxisId="right"
            dataKey="cost"
            name={`Estimated ${money.currency}`}
            fill="#8b8fa3"
            radius={[6, 6, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
