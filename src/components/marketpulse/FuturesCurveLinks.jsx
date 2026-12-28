import React from 'react';
import { ExternalLink } from 'lucide-react';

const futures = [
  { title: 'Brent crude futures', exchange: 'ICE Futures Europe', curve: 'https://www.tradingview.com/symbols/ICEEUR-BRN1!/forward-curve/', settlements: 'https://www.ice.com/products/219/brent-crude-futures/data' },
  { title: 'Three-month SOFR futures', exchange: 'CME Group', curve: 'https://www.tradingview.com/symbols/CME-SR31!/forward-curve/', settlements: 'https://www.cmegroup.com/markets/interest-rates/stirs/three-month-sofr/settlements' },
  { title: 'Gold futures', exchange: 'CME Group', curve: 'https://www.tradingview.com/symbols/COMEX-GC1!/forward-curve/', settlements: 'https://www.cmegroup.com/markets/metals/precious/gold/settlements' },
];

export default function FuturesCurveLinks() {
  return (
    <section className="glass min-w-0 rounded-xl p-4 sm:p-5" aria-labelledby="futures-curves-heading">
      <h3 id="futures-curves-heading" className="font-display text-xl font-semibold">Futures forward curves</h3>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">No feed licensed for public display is connected. View the forward curves and exchange data at the links below.</p>
      <ul className="mt-3 divide-y divide-border">
        {futures.map(({ title, exchange, curve, settlements }) => (
          <li key={title} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            <div>
              <h4 className="text-sm font-medium">{title}</h4>
              <a href={settlements} target="_blank" rel="noopener noreferrer" aria-label={`${exchange} market data for ${title} (opens in a new tab)`} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">{exchange} market data</a>
            </div>
            <a href={curve} target="_blank" rel="noopener noreferrer" aria-label={`View ${title} forward curve on TradingView (opens in a new tab)`} className="inline-flex items-center gap-1.5 rounded-sm border border-border px-3 py-2 text-xs font-medium text-primary hover:bg-muted">
              View curve <ExternalLink aria-hidden="true" className="h-3 w-3" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}