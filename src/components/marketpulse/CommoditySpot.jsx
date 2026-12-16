import React from 'react';
import { ArrowUpRight } from 'lucide-react';

const dateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export default function CommoditySpot({ items = [], loading }) {
  return (
    <section aria-labelledby="commodities-spot">
      <h3 id="commodities-spot" className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Spot benchmarks</h3>
      <p className="mb-3 text-xs text-muted-foreground">Daily physical-market prices from the U.S. Energy Information Administration. Each benchmark links to its historical series on FRED. These are the latest published observations, not live quotes.</p>
      {loading ? <p role="status" className="text-sm text-muted-foreground">Loading spot benchmarks…</p> : !items.length ? (
        <p className="text-sm text-muted-foreground">Spot benchmarks are temporarily unavailable.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {items.map(item => (
            <a key={item.id} href={`https://fred.stlouisfed.org/series/${encodeURIComponent(item.id)}`} target="_blank" rel="noreferrer" className="flex flex-col rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/50">
              <span className="flex items-start justify-between gap-2 text-xs text-muted-foreground">{item.name}<ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" /></span>
              <span className="mt-2 text-lg font-semibold tabular-nums">{item.price.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}</span>
              <span className="text-xs text-muted-foreground">{item.unit}{item.change_pct != null && ` · ${item.change_pct > 0 ? '+' : ''}${item.change_pct.toFixed(2)}%`}</span>
              <time className="mt-2 text-xs text-muted-foreground" dateTime={item.date}>{dateLabel.format(new Date(item.date))}</time>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}