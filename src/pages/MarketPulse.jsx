import React, { useState } from 'react';
import PageBackground from '@/components/layout/PageBackground';
import { motion } from 'framer-motion';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { RefreshCw, Star } from 'lucide-react';
import { useLiveQuotes } from '@/hooks/useLiveQuotes';
import { useWatchlist } from '@/hooks/useWatchlist';
import { getAllExchangeStatuses, getInstrumentStatus } from '@/lib/marketHours';
import { useMarketData, MarketTile } from '@/components/marketpulse/LiveMarketData';
import WatchlistPanel from '@/components/marketpulse/WatchlistPanel';
import RegimePanel from '@/components/marketpulse/RegimePanel';
import MarketSummary from '@/components/marketpulse/MarketSummary';
import TopMovers from '@/components/marketpulse/TopMovers';
import SectorHeatmap from '@/components/marketpulse/SectorHeatmap';
import CreditAndCurve from '@/components/marketpulse/CreditAndCurve';
import LiveTickerBar from '@/components/marketpulse/LiveTickerBar';
import InstrumentChartModal from '@/components/marketpulse/InstrumentChartModal';
import PerformanceChart from '@/components/marketpulse/PerformanceChart';
import CommoditySpot from '@/components/marketpulse/CommoditySpot';

function fmtPrice(price, name) {
  if (price == null) return '-';
  if (typeof price === 'string') return price;
  if (name?.includes('/')) return price.toFixed(4);
  if (price < 1) return price.toFixed(4);
  if (price < 100) return price.toFixed(2);
  return price.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function fmtChange(changePct) {
  if (changePct == null) return '-';
  if (typeof changePct === 'string') return changePct;
  return `${changePct > 0 ? '+' : ''}${changePct.toFixed(2)}%`;
}

const YAHOO_SYMBOL_MAP = {
  'S&P 500': '%5EGSPC', 'NASDAQ 100': '%5ENDX', 'Dow Jones': '%5EDJI',
  'FTSE 100': '%5EFTSE', 'DAX': '%5EGDAXI', 'CAC 40': '%5EFCHI',
  'Euro Stoxx 50': '%5ESTOXX50E', 'Nikkei 225': '%5EN225', 'Hang Seng': '%5EHSI', 'ASX 200': '%5EAXJO',
  'Bitcoin': 'BTC-USD', 'Ethereum': 'ETH-USD', 'Solana': 'SOL-USD', 'XRP': 'XRP-USD',
  'VIX': '%5EVIX', 'DXY': 'DX-Y.NYB',
  'Apple': 'AAPL', 'Microsoft': 'MSFT', 'NVIDIA': 'NVDA', 'Amazon': 'AMZN',
  'Alphabet': 'GOOGL', 'Tesla': 'TSLA', 'Meta': 'META', 'JPMorgan': 'JPM', 'Goldman Sachs': 'GS',
  'Berkshire B': 'BRK-B', 'UnitedHealth': 'UNH', 'ExxonMobil': 'XOM',
  'SPY': 'SPY', 'QQQ': 'QQQ', 'IWM': 'IWM', 'GLD': 'GLD', 'TLT': 'TLT',
  'HYG': 'HYG', 'EEM': 'EEM', 'XLF': 'XLF', 'XLE': 'XLE',
  'GBP/USD': 'GBPUSD%3DX', 'EUR/USD': 'EURUSD%3DX', 'USD/JPY': 'USDJPY%3DX',
  'USD/CHF': 'USDCHF%3DX', 'AUD/USD': 'AUDUSD%3DX', 'EUR/GBP': 'EURGBP%3DX',
  'USD/CAD': 'USDCAD%3DX', 'USD/CNH': 'USDCNH%3DX',
  'Gold': 'GLD', 'Gold Futures': 'GC%3DF', 'Silver': 'SLV', 'Silver Futures': 'SI%3DF', 'Platinum': 'PL%3DF',
  'WTI Crude': 'CL%3DF', 'Brent Crude': 'BZ%3DF',
  'Natural Gas': 'NG%3DF', 'Copper': 'HG%3DF', 'Wheat': 'ZW%3DF', 'Corn': 'ZC%3DF',
};

function getYahooUrl(item) {
  const sym = YAHOO_SYMBOL_MAP[item.name] || item.ticker;
  return `https://finance.yahoo.com/quote/${sym}`;
}

function LiveTile({ item, onSelect, watchlist }) {
  const status = getInstrumentStatus(item.category === 'commodities'
    ? item.ticker.endsWith('=F') ? 'WTI Crude' : item.ticker === 'SLV' ? 'SPY' : item.ticker
    : item.name || item.ticker);
  const { isWatched, toggleWatchlist } = watchlist;
  const watched = isWatched(item.ticker);

  return (
    <div className="relative group/tile">
      <div onClick={() => onSelect(item)} className="cursor-pointer">
        <MarketTile
          name={item.name || item.ticker}
          value={fmtPrice(item.price, item.name)}
          change={fmtChange(item.change_pct)}
          direction={item.direction}
          closed={!status.open}
        />
      </div>
      <button
        onClick={(e) => { e.stopPropagation(); toggleWatchlist(item); }}
        className={`absolute bottom-2.5 right-3 transition-all duration-150 ${
          watched
            ? 'opacity-100 text-primary'
            : 'opacity-0 group-hover/tile:opacity-60 text-muted-foreground hover:!opacity-100 hover:text-primary'
        }`}
        title={watched ? 'Remove from watchlist' : 'Add to watchlist'}
      >
        <Star className={`w-3 h-3 ${watched ? 'fill-primary' : ''}`} />
      </button>
    </div>
  );
}

function LiveGrid({ items, cols = 4, onSelect, watchlist, loading = false }) {
  const gridClass = {
    2: 'grid-cols-2',
    4: 'grid-cols-2 md:grid-cols-4',
    6: 'grid-cols-2 md:grid-cols-3 lg:grid-cols-6',
  }[cols] || 'grid-cols-2 md:grid-cols-4';

  if (loading || !items?.length) {
    const skeletonCount = items?.length > 0 ? items.length : cols;
    return (
      <div className={`grid ${gridClass} gap-3`}>
        {[...Array(skeletonCount)].map((_, i) => (
          <div key={i} className="glass rounded-xl p-4 h-24 bg-muted/30 animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className={`grid ${gridClass} gap-3`}>
      {items.map(item => <LiveTile key={item.ticker} item={item} onSelect={onSelect} watchlist={watchlist} />)}
    </div>
  );
}

// Server-generated market context built from live quote inputs.
function useCombinedData() {
  const liveQuotes = useLiveQuotes();
  const contextData = useMarketData();
  return { liveQuotes, contextData };
}

export default function MarketPulse() {
  const { liveQuotes, contextData } = useCombinedData();
  const { data: live, loading: liveLoading, lastFetched, secondsUntilRefresh, refresh } = liveQuotes;
  const { data: context, loading: contextLoading } = contextData;
  const [selectedInstrument, setSelectedInstrument] = React.useState(null);
  const watchlistHook = useWatchlist();

  const loading = liveLoading || contextLoading;

  return (
    <div className="min-h-screen relative">
      <PageBackground />
      {/* Live Ticker Bar at top */}
      <div className="pt-16 lg:pt-20 relative z-10">
        <LiveTickerBar data={live} />
      </div>

      <div className="pt-6 pb-20 relative z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          <motion.div className="mb-8" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <div className="flex items-end justify-between flex-wrap gap-4 mb-4">
              <h1 className="font-display text-4xl sm:text-5xl font-semibold">Market Intelligence</h1>
              <p className="text-xs text-muted-foreground/50 pb-1">15-min delay applies to some instruments outside market hours</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {getAllExchangeStatuses().map(s => (
                <div
                  key={s.key}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-medium tracking-wide ${
                    s.open
                      ? 'bg-emerald-400/10 border-emerald-400/20 text-emerald-400'
                      : 'bg-muted/30 border-border/20 text-muted-foreground/50'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${s.open ? 'bg-emerald-400 animate-pulse' : 'bg-muted-foreground/30'}`} />
                  {s.key}&nbsp;&middot;&nbsp;{s.open ? 'Open' : s.label === 'Holiday' ? 'Holiday' : 'Closed'}
                </div>
              ))}
            </div>
          </motion.div>

          {/* Refresh bar + error state */}
          <div className="flex items-center justify-between text-xs mb-6 p-3 rounded-lg bg-muted/20 border border-border/30">
            <span className="flex items-center gap-2 text-muted-foreground">
              {liveLoading ? (
                <>
                  <div className="w-1.5 h-1.5 rounded-full bg-primary animate-spin" />
                  <span>Fetching market data...</span>
                </>
              ) : lastFetched ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse inline-block" />
                  <span>
                    Updated {lastFetched.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                    {secondsUntilRefresh != null && (
                      <span className="text-muted-foreground/60">
                        &nbsp;·&nbsp;Next in {secondsUntilRefresh}s
                      </span>
                    )}
                  </span>
                </>
              ) : (
                <span className="text-amber-400">Initializing...</span>
              )}
            </span>
            <button
              onClick={refresh}
              disabled={liveLoading}
              className="flex items-center gap-1.5 px-2 py-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-all disabled:opacity-40 font-medium text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${liveLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {/* Watchlist */}
          <motion.div className="mb-6" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
            <WatchlistPanel
              watchlist={watchlistHook.watchlist}
              onRemove={watchlistHook.removeFromWatchlist}
              liveData={live}
              onSelect={setSelectedInstrument}
            />
          </motion.div>

          {/* Market intelligence - compact editorial layout */}
          <motion.div className="grid grid-cols-1 xl:grid-cols-[1.35fr_0.65fr] gap-4 mb-8" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
            <RegimePanel regime={context?.regime} loading={contextLoading} />
            <MarketSummary summary={context?.market_summary} loading={contextLoading} />
          </motion.div>

          {/* Tabs */}
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
            <Tabs defaultValue="overview" className="space-y-6">
              <TabsList className="w-full justify-start overflow-x-auto h-auto gap-1">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="equities">Equities</TabsTrigger>
                <TabsTrigger value="sectors">Sectors</TabsTrigger>
                <TabsTrigger value="etfs">ETFs</TabsTrigger>
                <TabsTrigger value="bonds">Bonds & Credit</TabsTrigger>
                <TabsTrigger value="commodities">Commodities</TabsTrigger>
                <TabsTrigger value="fx">FX</TabsTrigger>
                <TabsTrigger value="crypto">Crypto</TabsTrigger>
               </TabsList>

              <TabsContent value="overview">
                <div className="space-y-8">
                  <PerformanceChart />
                  <div>
                    <h3 className="font-semibold mb-3 text-[11px] text-muted-foreground uppercase tracking-[0.12em]">Global Indices</h3>
                    <LiveGrid items={live?.indices} cols={4} onSelect={setSelectedInstrument} watchlist={watchlistHook} loading={liveLoading} />
                  </div>
                  <div>
                    <h3 className="font-semibold mb-3 text-[11px] text-muted-foreground uppercase tracking-[0.12em]">Top Movers</h3>
                    <TopMovers topMovers={context?.top_movers} loading={contextLoading} />
                  </div>
                  <div>
                    <h3 className="font-semibold mb-3 text-[11px] text-muted-foreground uppercase tracking-[0.12em]">Sector Performance</h3>
                    <SectorHeatmap sectors={context?.sectors} loading={contextLoading} />
                  </div>
                  <div>
                    <h3 className="font-semibold mb-3 text-[11px] text-muted-foreground uppercase tracking-[0.12em]">Credit, Yield Curve & Dollar</h3>
                    <CreditAndCurve creditSpreads={context?.credit_spreads} yieldCurve={context?.yield_curve} dxy={live?.dxy} loading={loading} />
                  </div>
                  <div>
                    <h3 className="font-semibold mb-3 text-[11px] text-muted-foreground uppercase tracking-[0.12em]">Bonds & Yields</h3>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      {contextLoading ? [...Array(4)].map((_, i) => <div key={i} className="glass rounded-xl p-4 h-20 bg-muted/30 animate-pulse" />) : (context?.bonds || []).map(b => (
                        <MarketTile key={b.name} name={b.name} value={b.yield} change={b.change_bps} direction={b.direction} />
                      ))}
                    </div>
                  </div>
                  <div>
                    <h3 className="font-semibold mb-3 text-[11px] text-muted-foreground uppercase tracking-[0.12em]">Commodities</h3>
                    <LiveGrid items={live?.commodities} cols={4} onSelect={setSelectedInstrument} watchlist={watchlistHook} loading={liveLoading} />
                  </div>
                  <div>
                    <h3 className="font-semibold mb-3 text-[11px] text-muted-foreground uppercase tracking-[0.12em]">FX</h3>
                    <LiveGrid items={live?.fx} cols={4} onSelect={setSelectedInstrument} watchlist={watchlistHook} loading={liveLoading} />
                  </div>
                  {live?.vix && (
                    <div>
                      <h3 className="font-semibold mb-3 text-[11px] text-muted-foreground uppercase tracking-[0.12em]">Volatility</h3>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {liveLoading ? <div className="glass rounded-xl p-4 h-20 bg-muted/30 animate-pulse col-span-1" /> : <LiveTile item={live.vix} onSelect={setSelectedInstrument} watchlist={watchlistHook} />}
                      </div>
                    </div>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="equities">
                <div className="space-y-6">
                  <div>
                    <h3 className="font-semibold mb-3 text-[11px] text-muted-foreground uppercase tracking-[0.12em]">Global Indices</h3>
                    <LiveGrid items={live?.indices} cols={4} onSelect={setSelectedInstrument} watchlist={watchlistHook} loading={liveLoading} />
                  </div>
                  <div>
                    <h3 className="font-semibold mb-3 text-[11px] text-muted-foreground uppercase tracking-[0.12em]">Single Names</h3>
                    <LiveGrid items={live?.equities} cols={4} onSelect={setSelectedInstrument} watchlist={watchlistHook} loading={liveLoading} />
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="etfs">
                <LiveGrid items={live?.etfs} cols={4} onSelect={setSelectedInstrument} watchlist={watchlistHook} loading={liveLoading} />
              </TabsContent>

              <TabsContent value="sectors">
                <div>
                  <h3 className="font-semibold mb-3 text-[11px] text-muted-foreground uppercase tracking-[0.12em]">Sector Performance - Today</h3>
                  <SectorHeatmap sectors={context?.sectors} loading={contextLoading} />
                </div>
              </TabsContent>

              <TabsContent value="bonds">
                <div className="space-y-8">
                  <div>
                    <h3 className="font-semibold mb-3 text-[11px] text-muted-foreground uppercase tracking-[0.12em]">Government Yields</h3>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      {contextLoading ? [...Array(8)].map((_, i) => <div key={i} className="glass rounded-xl p-4 h-20 bg-muted/30 animate-pulse" />) : (context?.bonds || []).map(b => (
                        <MarketTile key={b.name} name={b.name} value={b.yield} change={b.change_bps} direction={b.direction} />
                      ))}
                    </div>
                  </div>
                  <div>
                    <h3 className="font-semibold mb-3 text-[11px] text-muted-foreground uppercase tracking-[0.12em]">Credit Spreads, Yield Curve & Dollar</h3>
                    <CreditAndCurve creditSpreads={context?.credit_spreads} yieldCurve={context?.yield_curve} dxy={live?.dxy} loading={loading} />
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="commodities" className="space-y-8">
                <CommoditySpot items={live?.commodity_spot?.items} loading={liveLoading} />
                <section aria-labelledby="commodities-futures">
                  <h3 id="commodities-futures" className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Futures &amp; ETFs</h3>
                  {liveLoading || live?.commodities?.length ? (
                    <LiveGrid items={live?.commodities} cols={4} onSelect={setSelectedInstrument} watchlist={watchlistHook} loading={liveLoading} />
                  ) : <p className="text-sm text-muted-foreground">Commodity quotes are temporarily unavailable.</p>}
                </section>
              </TabsContent>

              <TabsContent value="fx">
                <LiveGrid items={live?.fx} cols={4} onSelect={setSelectedInstrument} watchlist={watchlistHook} loading={liveLoading} />
              </TabsContent>

              <TabsContent value="crypto">
                <LiveGrid items={live?.crypto} cols={4} onSelect={setSelectedInstrument} watchlist={watchlistHook} loading={liveLoading} />
              </TabsContent>

            </Tabs>
          </motion.div>


        </div>
      </div>
      {selectedInstrument && (
        <InstrumentChartModal
          item={selectedInstrument}
          onClose={() => setSelectedInstrument(null)}
        />
      )}
    </div>
  );
}