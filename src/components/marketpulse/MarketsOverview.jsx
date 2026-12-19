import React from 'react';
import { MarketTile } from '@/components/marketpulse/LiveMarketData';
import { useMarketCurves } from '@/components/marketpulse/useMarketCurves';

const groups = [
  { title: 'Equities', field: 'indices', items: [['^GSPC', 'S&P 500'], ['^NDX', 'Nasdaq 100'], ['^FTSE', 'FTSE 100'], ['^GDAXI', 'DAX']] },
  { title: 'Commodities', field: 'commodities', items: [['BZ=F', 'Brent'], ['CL=F', 'WTI'], ['GC=F', 'Gold'], ['SI=F', 'Silver'], ['NG=F', 'Natural Gas'], ['HG=F', 'Copper']] },
  { title: 'FX', field: 'fx', items: [['DX-Y.NYB', 'DXY'], ['EURUSD=X', 'EUR/USD'], ['GBPUSD=X', 'GBP/USD'], ['USDJPY=X', 'USD/JPY']] },
];

function bondCard(name, latest, previous, source, url) {
  const { value, date } = latest || {};
  const move = Number.isFinite(value) && Number.isFinite(previous) ? Number(((value - previous) * 100).toFixed(1)) : null;
  const credit = source && url ? <a href={url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{source}</a> : source;
  return { name, value: Number.isFinite(value) ? `${value.toFixed(2)}%` : '—', change: move == null ? '—' : `${move > 0 ? '+' : ''}${move} bp`, direction: move > 0 ? 'up' : move < 0 ? 'down' : 'flat', subtext: date ? <>{date} · {credit}</> : undefined };
}

export default function MarketsOverview({ live, liveLoading, renderQuote }) {
  const { data, isPending } = useMarketCurves();
  const { treasury, sovereignYields } = data || {};
  const bonds = [
    ...[['2 Yr', 'US 2Y'], ['10 Yr', 'US 10Y']].map(([tenor, name]) => bondCard(name, { value: treasury?.latest?.values[tenor], date: treasury?.latest?.date }, treasury?.comparisons?.['1D']?.values[tenor], 'U.S. Treasury', treasury?.source?.url)),
    ...[['uk', 'UK 10Y'], ['de', 'German 10Y']].map(([key, name]) => {
      const series = sovereignYields?.[key];
      return bondCard(name, series?.latest, series?.previous?.value, series?.source, series?.url);
    }),
  ];
  const heading = 'font-semibold mb-3 text-[11px] text-muted-foreground uppercase tracking-[0.12em]';
  const grid = 'grid grid-cols-2 md:grid-cols-4 gap-3';
  const pending = (name, loading) => <MarketTile key={name} name={name} value={loading ? 'Loading…' : '—'} change={loading ? undefined : '—'} />;
  return (
    <div className="space-y-6">
      {groups.map(({ title, field, items }, index) => <React.Fragment key={title}>
        {index === 1 && <section><h3 className={heading}>Bonds</h3><div className={grid}>{bonds.map(({ name, ...bond }) => {
          return isPending && bond.value === '—' ? pending(name, true) : <MarketTile key={name} name={name} {...bond} />;
        })}</div></section>}
        <section><h3 className={heading}>{title}</h3><div className={title === 'Commodities' ? 'grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3' : grid}>
          {items.map(([ticker, name]) => {
            const quote = ticker === 'DX-Y.NYB' ? live?.dxy : live?.[field]?.find(item => item.ticker === ticker);
            return quote ? renderQuote(quote, field === 'commodities' ? `${name} Futures` : name) : pending(name, liveLoading);
          })}
        </div></section>
      </React.Fragment>)}
    </div>
  );
}