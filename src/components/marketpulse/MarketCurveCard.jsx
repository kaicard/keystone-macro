import React from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const dateLabel = value => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
const signed = value => `${value > 0 ? '+' : ''}${value}`;

export default function MarketCurveCard({ spec, series, period, pending, error }) {
  const latest = series?.latest;
  const comparison = series?.comparisons[period];
  const points = series?.tenors.map(tenor => ({ tenor, latest: latest.values[tenor], comparison: comparison?.values[tenor] ?? null }));
  const value = latest ? spec.metric(latest.values) : null;
  const prior = comparison ? spec.metric(comparison.values) : null;
  const move = value == null || prior == null ? null : value - prior;
  const source = series?.source || spec.source;
  return (
    <section className="glass rounded-xl p-4 sm:p-5 min-w-0 flex flex-col">
      <h3 className="font-display text-xl font-semibold">{spec.title}</h3>
      <p className="mt-1 text-xs text-muted-foreground">{spec.label}</p>
      {latest ? <>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-2xl font-semibold tabular-nums">{value == null ? '—' : spec.format(value)}</span>
          {move != null && <span className="text-xs text-muted-foreground">{spec.formatChange(move, signed)} vs {period}</span>}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-primary" />Latest: {dateLabel(latest.date)}</span>
          {comparison ? <span className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dashed border-muted-foreground" />{period}: {dateLabel(comparison.date)}</span> : <span>No {period} comparison available</span>}
        </div>
        <div className="mt-2 h-52 min-w-0" role="img" aria-label={`${spec.title}, latest curve${comparison ? ` compared with ${dateLabel(comparison.date)}` : ''}`}>
          <ResponsiveContainer width="100%" height="100%"><LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
            <XAxis dataKey="tenor" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} minTickGap={12} tickLine={false} axisLine={false} />
            <YAxis width={42} domain={['auto', 'auto']} tickFormatter={spec.axis} tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} />
            <Tooltip formatter={spec.tooltip} contentStyle={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', fontSize: 12 }} />
            <Line type="linear" name="Latest" dataKey="latest" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
            {comparison && <Line type="linear" name={period} dataKey="comparison" stroke="hsl(var(--muted-foreground))" strokeDasharray="5 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
          </LineChart></ResponsiveContainer>
        </div>
        <p className="mb-3 text-sm text-muted-foreground">{spec.commentary(value, move)}</p>
      </> : <div className="min-h-52 flex flex-1 items-center text-sm text-muted-foreground">{pending ? 'Loading published observations…' : error ? 'Published observations are temporarily unavailable.' : spec.unavailable}</div>}
      <a href={source.url} target="_blank" rel="noopener noreferrer" className="self-start text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">Source: {source.name}</a>
    </section>
  );
}