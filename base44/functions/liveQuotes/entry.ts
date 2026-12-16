import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';
import { fetchYahooQuoteMap } from '../../shared/yahooQuotes.ts';
import { refreshCommoditySpot } from '../../shared/commoditySpot.ts';
import { waitUntil } from 'base44:runtime';
import { getCaller, limitRequests } from '../../shared/requestSecurity.ts';

const CACHE_KEY = 'liveQuotes';

function getCacheTTL() {
  const now = new Date();
  const utcH = now.getUTCHours();
  const utcDay = now.getUTCDay();
  const isWeekend = utcDay === 0 || utcDay === 6;
  if (isWeekend) return 10 * 60 * 1000;
  if (utcH >= 0 && utcH < 7) return 90 * 1000;    // Asia hours - 90s
  if (utcH >= 7 && utcH < 21) return 60 * 1000;   // EU/UK/US hours - 60s
  return 5 * 60 * 1000; // overnight
}

// Stale threshold: when to kick off background refresh (before TTL expires)
function getStaleTTL() {
  const now = new Date();
  const utcH = now.getUTCHours();
  const utcDay = now.getUTCDay();
  const isWeekend = utcDay === 0 || utcDay === 6;
  if (isWeekend) return 8 * 60 * 1000;
  if (utcH >= 7 && utcH < 21) return 45 * 1000;  // refresh after 45s during market hours
  return 3 * 60 * 1000;
}

function getMarketStatuses() {
  const now = new Date();
  const utcDay = now.getUTCDay();
  const utcH = now.getUTCHours();
  const utcM = now.getUTCMinutes();
  const utcMins = utcH * 60 + utcM;
  const isWeekend = utcDay === 0 || utcDay === 6;

  return {
    US: !isWeekend && utcMins >= 13 * 60 + 30 && utcMins < 20 * 60,
    UK: !isWeekend && utcMins >= 8 * 60 && utcMins < 16 * 60 + 30,
    EU: !isWeekend && utcMins >= 8 * 60 && utcMins < 17 * 60 + 30,
    JP: !isWeekend && (utcMins >= 0 && utcMins < 6 * 60 + 30),
    HK: !isWeekend && utcMins >= 1 * 60 + 30 && utcMins < 8 * 60,
  };
}

const TICKERS = [
  // Indices - global
  { sym: '^GSPC',    name: 'S&P 500',        cat: 'indices' },
  { sym: '^NDX',     name: 'NASDAQ 100',     cat: 'indices' },
  { sym: '^DJI',     name: 'Dow Jones',      cat: 'indices' },
  { sym: '^FTSE',    name: 'FTSE 100',       cat: 'indices' },
  { sym: '^GDAXI',   name: 'DAX',            cat: 'indices' },
  { sym: '^FCHI',    name: 'CAC 40',         cat: 'indices' },
  { sym: '^STOXX50E',name: 'Euro Stoxx 50',  cat: 'indices' },
  { sym: '^N225',    name: 'Nikkei 225',     cat: 'indices' },
  { sym: '^HSI',     name: 'Hang Seng',      cat: 'indices' },
  { sym: '^AXJO',    name: 'ASX 200',        cat: 'indices' },
  // US mega-cap equities
  { sym: 'AAPL',     name: 'Apple',          cat: 'equities' },
  { sym: 'MSFT',     name: 'Microsoft',      cat: 'equities' },
  { sym: 'NVDA',     name: 'NVIDIA',         cat: 'equities' },
  { sym: 'AMZN',     name: 'Amazon',         cat: 'equities' },
  { sym: 'GOOGL',    name: 'Alphabet',       cat: 'equities' },
  { sym: 'TSLA',     name: 'Tesla',          cat: 'equities' },
  { sym: 'META',     name: 'Meta',           cat: 'equities' },
  { sym: 'JPM',      name: 'JPMorgan',       cat: 'equities' },
  { sym: 'GS',       name: 'Goldman Sachs',  cat: 'equities' },
  { sym: 'BRK-B',    name: 'Berkshire B',    cat: 'equities' },
  { sym: 'UNH',      name: 'UnitedHealth',   cat: 'equities' },
  { sym: 'XOM',      name: 'ExxonMobil',     cat: 'equities' },
  // ETFs
  { sym: 'SPY',      name: 'SPY',            cat: 'etfs' },
  { sym: 'QQQ',      name: 'QQQ',            cat: 'etfs' },
  { sym: 'IWM',      name: 'IWM',            cat: 'etfs' },
  { sym: 'GLD',      name: 'GLD',            cat: 'etfs' },
  { sym: 'TLT',      name: 'TLT',            cat: 'etfs' },
  { sym: 'HYG',      name: 'HYG',            cat: 'etfs' },
  { sym: 'EEM',      name: 'EEM',            cat: 'etfs' },
  { sym: 'XLF',      name: 'XLF',            cat: 'etfs' },
  { sym: 'XLE',      name: 'XLE',            cat: 'etfs' },
  // FX majors + extras
  { sym: 'GBPUSD=X', name: 'GBP/USD',        cat: 'fx' },
  { sym: 'EURUSD=X', name: 'EUR/USD',        cat: 'fx' },
  { sym: 'USDJPY=X', name: 'USD/JPY',        cat: 'fx' },
  { sym: 'USDCHF=X', name: 'USD/CHF',        cat: 'fx' },
  { sym: 'AUDUSD=X', name: 'AUD/USD',        cat: 'fx' },
  { sym: 'EURGBP=X', name: 'EUR/GBP',        cat: 'fx' },
  { sym: 'USDCAD=X', name: 'USD/CAD',        cat: 'fx' },
  { sym: 'USDCNH=X', name: 'USD/CNH',        cat: 'fx' },
  // Commodities
  { sym: 'GLD',      name: 'Gold ETF (GLD)',    cat: 'commodities' },
  { sym: 'GC=F',     name: 'Gold Futures',      cat: 'commodities' },
  { sym: 'SLV',      name: 'Silver ETF (SLV)',  cat: 'commodities' },
  { sym: 'SI=F',     name: 'Silver Futures',    cat: 'commodities' },
  { sym: 'PL=F',     name: 'Platinum Futures',  cat: 'commodities' },
  { sym: 'PA=F',     name: 'Palladium Futures', cat: 'commodities' },
  { sym: 'CL=F',     name: 'WTI Crude Futures',cat: 'commodities' },
  { sym: 'BZ=F',     name: 'Brent Crude Futures', cat: 'commodities' },
  { sym: 'NG=F',     name: 'Natural Gas Futures', cat: 'commodities' },
  { sym: 'HG=F',     name: 'Copper Futures', cat: 'commodities' },
  { sym: 'ZW=F',     name: 'Wheat Futures', cat: 'commodities' },
  { sym: 'ZC=F',     name: 'Corn Futures', cat: 'commodities' },
  { sym: 'ZS=F',     name: 'Soybean Futures', cat: 'commodities' },
  { sym: 'KC=F',     name: 'Coffee Futures', cat: 'commodities' },
  { sym: 'CC=F',     name: 'Cocoa Futures', cat: 'commodities' },
  { sym: 'SB=F',     name: 'Sugar Futures', cat: 'commodities' },
  // Crypto
  { sym: 'BTC-USD',  name: 'Bitcoin',        cat: 'crypto' },
  { sym: 'ETH-USD',  name: 'Ethereum',       cat: 'crypto' },
  { sym: 'SOL-USD',  name: 'Solana',         cat: 'crypto' },
  { sym: 'XRP-USD',  name: 'XRP',            cat: 'crypto' },
  // Volatility & Dollar
  { sym: '^VIX',     name: 'VIX',            cat: 'vix' },
  { sym: 'DX-Y.NYB', name: 'DXY',            cat: 'dxy' },
];

// Quotes come from the shared Yahoo helper: the v7 batch endpoint it used to
// call now returns 401, and its per-symbol fallback was too slow to ever finish.

function direction(change) {
  if (change > 0.05) return 'up';
  if (change < -0.05) return 'down';
  return 'flat';
}

// Sanity checks for price ranges (prevents garbage Yahoo Finance data)
function isValidPrice(ticker, price) {
  if (!price || typeof price !== 'number' || isNaN(price) || price <= 0) return false;
  
  // DXY: always 70-110
  if (ticker === 'DX-Y.NYB') return price >= 70 && price <= 130;
  
  // Indices: 100+
  if (['GSPC', 'NDX', 'DJI', 'FTSE', 'GDAXI', 'FCHI', 'STOXX50E', 'N225', 'HSI', 'AXJO'].some(t => ticker.includes(t))) return price >= 100;
  
  // FX pairs
  if (ticker.includes('=X')) {
    return price >= 0.01 && price <= 500;
  }
  
  // Commodity futures
  if (ticker === 'GC=F') return price >= 1000 && price <= 8000;     // Gold futures
  if (ticker === 'SI=F') return price >= 10 && price <= 150;        // Silver futures
  if (ticker === 'PL=F') return price >= 400 && price <= 3000;      // Platinum
  if (['CL=F', 'BZ=F'].includes(ticker)) return price >= 20 && price <= 150;
  if (ticker === 'NG=F') return price >= 0.5 && price <= 10;
  if (ticker === 'HG=F') return price >= 1 && price <= 10;
  if (ticker === 'ZW=F') return price >= 100 && price <= 3000;      // Wheat, cents per bushel
  if (ticker === 'ZC=F') return price >= 100 && price <= 2000;      // Corn, cents per bushel
  
  // Broad guardrails reject corrupt values without becoming stale price targets
  if (ticker === 'BTC-USD') return price >= 1000 && price <= 500000;
  if (ticker === 'ETH-USD') return price >= 500 && price <= 50000;
  if (ticker === 'SOL-USD') return price >= 1 && price <= 2000;
  if (ticker === 'XRP-USD') return price >= 0.01 && price <= 50;
  
  // VIX: 5-100
  if (ticker === '^VIX') return price >= 5 && price <= 100;
  
  // Stocks: most 0.1-50000
  return price >= 0.1 && price <= 50000;
}

async function fetchAndCache(base44, existingCacheId, previousSpot) {
  const symbols = [...new Set(TICKERS.map(t => t.sym))];
  const commodity_spot = await refreshCommoditySpot(previousSpot);
  const quoteMap = await fetchYahooQuoteMap(symbols);

  const organized = {
    indices: [], equities: [], etfs: [], fx: [], commodities: [], crypto: [],
    vix: null, dxy: null, commodity_spot,
  };

  for (const t of TICKERS) {
    const q = quoteMap[t.sym];
    if (!q || !isValidPrice(t.sym, q.regularMarketPrice)) continue;
    const item = {
      ticker: t.sym,
      name: t.name,
      price: q.regularMarketPrice,
      change_pct: q.regularMarketChangePercent,
      direction: direction(q.regularMarketChangePercent),
      category: t.cat,
    };
    if (t.cat === 'vix') organized.vix = item;
    else if (t.cat === 'dxy') organized.dxy = item;
    else organized[t.cat]?.push(item);
  }

  organized.market_statuses = getMarketStatuses();

  const payload = JSON.stringify(organized);
  const fetched_at = new Date().toISOString();

  if (existingCacheId) {
    await base44.asServiceRole.entities.MarketCache.update(existingCacheId, { payload, fetched_at });
  } else {
    await base44.asServiceRole.entities.MarketCache.create({ key: CACHE_KEY, payload, fetched_at });
  }

  return { organized, fetched_at };
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await getCaller(base44);

    const CACHE_TTL_MS = getCacheTTL();
    const STALE_TTL_MS = getStaleTTL();

    const cached = await base44.asServiceRole.entities.MarketCache.filter({ key: CACHE_KEY });

    if (cached?.length > 0) {
      const entry = cached[0];
      const age = Date.now() - new Date(entry.fetched_at).getTime();

      if (entry.payload) {
        const data = JSON.parse(entry.payload);
        // This fixed key contains public quotes. Visitors cannot initiate upstream fetches or writes.
        if (!user) return Response.json({ ok: true, data, cached: true, ts: new Date(entry.fetched_at).getTime() });
        const hasQuotes = ['indices', 'equities', 'etfs', 'fx', 'commodities', 'crypto']
          .some(k => data?.[k]?.length);
        // A payload with no quotes is the residue of a failed refresh, so rebuild
        // it now rather than leaving the board empty.
        if (!hasQuotes) {
          const limited = await limitRequests(base44, user, 'quote-refresh', { minute: 6, day: 500 });
          if (limited) return limited;
          const { organized } = await fetchAndCache(base44, entry.id, data.commodity_spot);
          return Response.json({ ok: true, data: organized, cached: false, ts: Date.now() });
        }
        // Serve any cached data immediately and refresh in background when stale.
        // This avoids blocking the user on a slow Yahoo Finance fetch.
        if (!data.commodity_spot || (!data.commodity_spot.items?.length && !data.commodity_spot.retry) || age >= STALE_TTL_MS) {
          const limited = await limitRequests(base44, user, 'quote-refresh', { minute: 6, day: 500 });
          if (!limited) waitUntil(fetchAndCache(base44, entry.id, data.commodity_spot));
        }
        return Response.json({ ok: true, data, cached: true, ts: new Date(entry.fetched_at).getTime() });
      }
    }

    if (!user) return Response.json({ ok: true, data: {}, cached: true, ts: null });
    const limited = await limitRequests(base44, user, 'quote-refresh', { minute: 6, day: 500 });
    if (limited) return limited;
    // Only authenticated callers may start a refresh.
    const { organized, fetched_at } = await fetchAndCache(base44, cached?.[0]?.id || null);
    return Response.json({ ok: true, data: organized, cached: false, ts: new Date(fetched_at).getTime() });

  } catch (error) {
    console.error('Quotes request failed:', error);
    return Response.json({ ok: false, error: 'Unable to process the request.' }, { status: 500 });
  }
}