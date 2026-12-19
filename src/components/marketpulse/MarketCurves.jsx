import React, { useState } from 'react';
import MarketCurveCard from '@/components/marketpulse/MarketCurveCard';
import { useMarketCurves } from '@/components/marketpulse/useMarketCurves';

const periods = ['1D', '1W', '1M', '3M', '1Y'];
const licensedFeed = 'Historical settlements are not displayed because no feed licensed for public display is connected.';
const curves = [
  { id: 'brent', title: 'Brent crude futures', label: 'M1–M12 · M1–M6 spread', unavailable: licensedFeed, source: { name: 'ICE Futures Europe', url: 'https://www.ice.com/products/219/Brent-Crude-Futures' } },
  {
    id: 'treasury', title: 'US Treasury yields', label: '2s10s spread · 10-year minus 2-year par yield',
    source: { name: 'U.S. Department of the Treasury', url: 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve' },
    metric: values => Number.isFinite(values['2 Yr']) && Number.isFinite(values['10 Yr']) ? Math.round((values['10 Yr'] - values['2 Yr']) * 100) : null,
    format: value => `${value} bp`, formatChange: (move, signed) => `${signed(move)} bp`, axis: value => `${value}%`, tooltip: value => `${Number(value).toFixed(2)}%`,
    commentary: (value, move) => value == null ? 'The spread is unavailable for this observation.' :
      `${value < 0 ? 'The 2s10s curve is inverted.' : value > 0 ? 'The 10-year yield is above the 2-year yield.' : 'The 2-year and 10-year yields are equal.'}${move == null ? '' : move > 0 ? ' The curve steepened over the comparison period.' : move < 0 ? ' The curve flattened over the comparison period.' : ' The spread was unchanged over the comparison period.'}`,
  },
  { id: 'sofr', title: 'SOFR futures', label: '12-month implied interest rate', unavailable: licensedFeed, source: { name: 'CME Group', url: 'https://www.cmegroup.com/markets/interest-rates/stirs/three-month-sofr.settlements.html' } },
  { id: 'gold', title: 'Gold futures', label: 'Six-month calendar spread', unavailable: licensedFeed, source: { name: 'CME Group', url: 'https://www.cmegroup.com/markets/metals/precious/gold.settlements.html' } },
];

export default function MarketCurves() {
  const [period, setPeriod] = useState('1M');
  const query = useMarketCurves();
  const series = query.data || {};
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">End-of-day curves · Comparisons use the nearest prior published close.</p>
        <div role="group" aria-label="Curve comparison period" className="flex gap-1">
          {periods.map(value => <button key={value} type="button" aria-pressed={value === period} onClick={() => setPeriod(value)} className={`rounded-md px-2.5 py-1 text-xs font-medium ${value === period ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>{value}</button>)}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {curves.map(spec => <MarketCurveCard key={spec.id} spec={spec} series={series[spec.id]} period={period} pending={spec.id === 'treasury' && query.isPending} error={spec.id === 'treasury' && !query.isPending && !series.treasury} />)}
      </div>
    </div>
  );
}