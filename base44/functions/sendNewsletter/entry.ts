import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { HOUSE_STYLE } from '../../shared/writingStyle.ts';
import { selectNewsletterPhoto, newsletterPhotoHtml } from '../../shared/newsletterPhotography.ts';
import { findRequiredEditorialPhoto } from '../../shared/requiredEditorialPhoto.ts';
import { escapeHtml } from '../../shared/escapeHtml.ts';

// ─── Prettify label ────────────────────────────────────────────────────────────
function prettyLabel(raw) {
  return raw.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim();
}

const SECTION_ACCENTS = ['#6366f1','#d97706','#10b981','#f43f5e','#06b6d4','#8b5cf6'];

// ─── Chart builder ─────────────────────────────────────────────────────────────
function buildChartUrl({ labels, data, isUp, height = 290 }) {
  const validData = data.filter(d => d != null && !isNaN(d));
  if (validData.length < 3) return null;
  const minVal = Math.min(...validData);
  const maxVal = Math.max(...validData);
  const range = maxVal - minVal || minVal * 0.005;
  const pad = range * 0.18;
  const yMin = parseFloat((minVal - pad).toFixed(6));
  const yMax = parseFloat((maxVal + pad).toFixed(6));
  const mag = Math.abs(validData[0]);
  const dp = mag >= 10000 ? 0 : mag >= 100 ? 1 : mag >= 1 ? 2 : 4;
  const maxLabels = 12;
  const step = Math.max(1, Math.floor(labels.length / maxLabels));
  const sparseLabels = labels.map((l, i) => (i % step === 0 ? l : ''));
  const lineColor = isUp ? '#10b981' : '#ef4444';
  const fillColor = isUp ? 'rgba(16,185,129,0.07)' : 'rgba(239,68,68,0.07)';
  const chartConfig = {
    type: 'line',
    data: { labels: sparseLabels, datasets: [{ data, borderColor: lineColor, backgroundColor: fillColor, fill: true, tension: 0.35, pointRadius: 0, borderWidth: 2 }] },
    options: {
      layout: { padding: { left: 8, right: 24, top: 16, bottom: 8 } },
      legend: { display: false },
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: {
        x: { grid: { color: 'rgba(226,232,240,0.6)', lineWidth: 1 }, ticks: { font: { size: 10, family: "'Helvetica Neue',Arial,sans-serif" }, color: '#94a3b8', maxRotation: 0, autoSkip: true, maxTicksLimit: 8, padding: 10 }, border: { display: false } },
        y: { min: yMin, max: yMax, position: 'right', grid: { color: 'rgba(226,232,240,0.6)', lineWidth: 1 }, ticks: { font: { size: 10, family: "'Helvetica Neue',Arial,sans-serif" }, color: '#94a3b8', maxTicksLimit: 6, padding: 12, callback: `function(v){return v.toLocaleString('en-US',{minimumFractionDigits:${dp},maximumFractionDigits:${dp}});}` }, border: { display: false } }
      }
    }
  };
  return `https://quickchart.io/chart?w=560&h=${height}&bkg=%23ffffff&c=${encodeURIComponent(JSON.stringify(chartConfig))}`;
}

// ─── Fetch intraday data ───────────────────────────────────────────────────────
async function fetchIntradayData(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=5m&includePrePost=false`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' } });
  const json = await res.json();
  const result = json?.chart?.result?.[0];
  if (!result) return null;
  const timestamps = result.timestamp || [];
  const closes = result.indicators?.quote?.[0]?.close || [];
  const meta = result.meta || {};
  const pairs = timestamps.map((t, i) => ({ t, c: closes[i] })).filter(p => p.c != null && !isNaN(p.c));
  if (pairs.length < 3) return null;
  const step = Math.max(1, Math.floor(pairs.length / 22));
  const sampled = [];
  for (let j = 0; j < pairs.length; j += step) sampled.push(pairs[j]);
  if (sampled[sampled.length - 1] !== pairs[pairs.length - 1]) sampled.push(pairs[pairs.length - 1]);
  const labels = sampled.map(p => {
    const d = new Date(p.t * 1000);
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/New_York' });
  });
  const data = sampled.map(p => parseFloat(p.c.toFixed(6)));
  const open = data[0]; const close = data[data.length - 1];
  const high = Math.max(...data); const low = Math.min(...data);
  const changeAbs = close - open;
  const changePct = ((changeAbs / open) * 100).toFixed(2);
  const isUp = changeAbs >= 0;
  return { labels, data, open, close, high, low, changeAbs, changePct, isUp, symbol };
}

// ─── Fetch real snapshot data via v8 chart endpoint ────────────────────────────
async function fetchSnapshotData() {
  const instruments = [
    { sym: '^GSPC', name: 'S&P 500' },
    { sym: '^TNX', name: 'US 10Y Yield' },
    { sym: 'DX-Y.NYB', name: 'DXY Index' },
    { sym: 'GC=F', name: 'Gold Futures' },
    { sym: 'BZ=F', name: 'Brent Crude' },
  ];
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer': 'https://finance.yahoo.com/',
    'Origin': 'https://finance.yahoo.com',
  };
  const results = await Promise.allSettled(instruments.map(async (inst) => {
    for (const host of ['query1', 'query2']) {
      try {
        const url = `https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(inst.sym)}?interval=1m&range=1d&includePrePost=false`;
        const res = await fetch(url, { headers });
        if (!res.ok) continue;
        const json = await res.json();
        const meta = json?.chart?.result?.[0]?.meta;
        if (!meta) continue;
        const price = meta.regularMarketPrice;
        const prev = meta.previousClose ?? meta.chartPreviousClose;
        if (price == null || prev == null || price <= 0 || prev <= 0) continue;
        return { name: inst.name, sym: inst.sym, price, prev };
      } catch (_) {}
    }
    return null;
  }));
  const snapshot = [];
  for (const r of results) {
    if (r.status !== 'fulfilled' || !r.value) continue;
    const { name, sym, price, prev } = r.value;
    const changePct = ((price - prev) / prev) * 100;
    const isUp = changePct >= 0;
    const arrow = isUp ? '▲' : '▼';
    const sign = changePct >= 0 ? '+' : '';
    let formattedValue;
    if (sym === '^TNX') {
      formattedValue = `${price.toFixed(2)}%`;
    } else if (sym === 'GC=F' || sym === 'BZ=F') {
      formattedValue = `$${price.toFixed(2)}`;
    } else if (sym === '^GSPC') {
      formattedValue = price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } else if (sym === 'DX-Y.NYB') {
      formattedValue = price.toFixed(2);
    } else {
      formattedValue = String(price);
    }
    snapshot.push({
      label: name,
      value: formattedValue,
      change: `${arrow} ${sign}${Math.abs(changePct).toFixed(2)}%`
    });
  }
  return snapshot;
}

// ─── Weekday editorial pillars (Mon-Fri) ─────────────────────────────────────
// Same schedule, same names - but each weekday leads with a distinct macro lens
// so consecutive editions never feel like "same column, different day".
const WEEKDAY_PILLARS = {
  1: { name: 'The Week Ahead',      focus: 'forward-looking - the biggest scheduled events, central bank meetings, data prints, and 2-3 things to watch this week. Light on backward-looking recaps. Sets the frame for the week.', accent: '#3b82f6', images: ['federal_reserve','world_diplomacy','bond_market','stock_exchange'], spotlight: { type: 'watch',  headline: "What We're Watching This Week" } },
  2: { name: 'Rates & Liquidity',  focus: 'central banks, sovereign yields, curve moves, funding and liquidity conditions - the plumbing of markets.', accent: '#8b5cf6', images: ['federal_reserve','bond_market','currency_trading','gold_bars'], spotlight: { type: 'number', headline: 'Number of the Week' } },
  3: { name: 'Cross-Asset Flows',  focus: 'how equities, FX, credit, and commodities are moving RELATIVE to each other - relative-value, rotation signals, dispersion - not each asset in isolation.', accent: '#06b6d4', images: ['stock_exchange','currency_trading','commodity_fields','tech_industry'], spotlight: { type: 'watch',  headline: 'Cross-Asset Watch' } },
  4: { name: 'Geopolitics & Commodities', focus: 'energy, metals, supply chains, political risk premiums, sanctions, conflict economics - the real-world day.', accent: '#d97706', images: ['oil_refinery','commodity_fields','world_diplomacy','emerging_city'], spotlight: { type: 'number', headline: 'Number of the Week' } },
  5: { name: 'The Scoreboard',     focus: 'weekly wrap - what actually mattered vs what was noise. Reflective, shorter. One defining number, one thing to watch Monday.', accent: '#10b981', images: ['stock_exchange','gold_bars','bond_market','tech_industry'], spotlight: { type: 'number', headline: 'The Week in One Number' } },
};

// ─── Parse a stored edition body back into section blocks ──────────────────────
function parseStoredBody(body) {
  return String(body || '')
    .split(/\n\n---\n\n/)
    .map(chunk => {
      const head = chunk.match(/^##\s+(.+)$/m);
      if (!head) return null;
      const raw = head[1].trim();
      const idx = raw.indexOf(':');
      const rest = chunk.slice(chunk.indexOf(head[0]) + head[0].length).trim();
      const calloutMatch = rest.match(/^>\s?([\s\S]*)$/m);
      return {
        label: idx > -1 ? raw.slice(0, idx).trim() : raw,
        headline: idx > -1 ? raw.slice(idx + 1).trim() : '',
        body: calloutMatch ? rest.slice(0, calloutMatch.index).trim() : rest,
        callout: calloutMatch ? calloutMatch[1].trim() : '',
      };
    })
    .filter(s => s && s.headline);
}

// ─── Section card HTML ─────────────────────────────────────────────────────────
function sectionCardHtml({ label, headline, body, callout, accent }) {
  const cleanBody = (body || '')
    .replace(/\s*\(https?:\/\/[^\)]+\)/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s*\[[^\]]*\]\s*\(https?:\/\/[^\)]+\)/g, '');
  const bodyHtml = escapeHtml(cleanBody).replace(/\n/g, '<br/>');
  return `<tr><td style="padding:0 0 16px 0;">
    <div style="border-radius:14px;border:1px solid #e2e8f0;overflow:hidden;background:#ffffff;box-shadow:0 1px 4px rgba(0,0,0,0.05);">
      <div style="height:3px;background:${accent};"></div>
      <div style="padding:24px 28px 26px;">
        <table cellpadding="0" cellspacing="0" border="0" style="margin-bottom:12px;">
          <tr>
            <td style="padding-right:8px;vertical-align:middle;"><div style="width:7px;height:7px;background:${accent};border-radius:50%;"></div></td>
            <td style="vertical-align:middle;"><span style="font-size:9px;font-weight:800;letter-spacing:2.5px;text-transform:uppercase;color:${accent};">${escapeHtml(label)}</span></td>
          </tr>
        </table>
        <div style="font-size:20px;font-weight:700;color:#0f172a;line-height:1.3;margin-bottom:14px;font-family:Georgia,'Times New Roman',serif;">${escapeHtml(headline)}</div>
        <div style="font-size:14px;color:#475569;line-height:1.9;margin-bottom:${callout ? '18px' : '0'};">${bodyHtml}</div>
        ${callout ? `<div style="border-radius:8px;background:#f8fafc;border-left:3px solid ${accent};padding:14px 18px;"><div style="font-size:13px;color:#374151;line-height:1.7;font-style:italic;">${escapeHtml(callout)}</div></div>` : ''}
      </div>
    </div>
  </td></tr>`;
}

// ─── Chart card HTML ───────────────────────────────────────────────────────────
function chartCardHtml({ title, symbol, chartUrl, caption, open, close, high, low, changePct, isUp }) {
  const changeColor = isUp ? '#10b981' : '#ef4444';
  const arrow = isUp ? '▲' : '▼';
  const sign = parseFloat(changePct) >= 0 ? '+' : '';
  function fmt(val) {
    if (typeof val !== 'number') return '-';
    const abs = Math.abs(val);
    const dp = abs >= 10000 ? 0 : abs >= 100 ? 1 : abs >= 1 ? 2 : 4;
    return val.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  const ohlc = [['Open', open], ['High', high], ['Low', low], ['Close', close]];
  return `<tr><td style="padding:0 0 16px 0;">
    <div style="border-radius:12px;border:1px solid #e2e8f0;background:#ffffff;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.07);">
      <div style="background:#f8fafc;padding:18px 22px 16px;border-bottom:1px solid #eef2f7;">
        <table width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td style="vertical-align:top;">
              <div style="font-size:8px;font-weight:800;letter-spacing:2.5px;text-transform:uppercase;color:#94a3b8;margin-bottom:5px;">Intraday · Today's Session</div>
              <div style="font-size:17px;font-weight:800;color:#0f172a;letter-spacing:-0.3px;">${escapeHtml(title)}</div>
              <div style="font-size:10px;color:#94a3b8;font-weight:600;margin-top:3px;letter-spacing:0.5px;">${escapeHtml(symbol)}</div>
            </td>
            <td style="vertical-align:top;text-align:right;padding-left:12px;">
              <div style="font-size:24px;font-weight:800;color:#0f172a;font-variant-numeric:tabular-nums;letter-spacing:-0.5px;">${fmt(close)}</div>
              <div style="font-size:13px;font-weight:700;color:${changeColor};margin-top:3px;">${arrow}&nbsp;${sign}${changePct}% today</div>
            </td>
          </tr>
        </table>
      </div>
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-bottom:1px solid #eef2f7;">
        <tr>${ohlc.map(([lbl, val], idx) => `<td width="25%" style="text-align:center;padding:12px 8px;${idx < 3 ? 'border-right:1px solid #eef2f7;' : ''}"><div style="font-size:8px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#94a3b8;margin-bottom:5px;">${lbl}</div><div style="font-size:13px;font-weight:700;color:#0f172a;font-variant-numeric:tabular-nums;">${fmt(val)}</div></td>`).join('')}</tr>
      </table>
      <img src="${escapeHtml(chartUrl)}" alt="${escapeHtml(title)} intraday" style="display:block;width:100%;max-width:100%;border:none;" />
      ${caption ? `<div style="padding:12px 22px 14px;border-top:1px solid #eef2f7;"><div style="font-size:11px;color:#64748b;line-height:1.65;font-style:italic;">${escapeHtml(caption)}</div></div>` : ''}
    </div>
  </td></tr>`;
}

// ─── Snapshot row HTML ─────────────────────────────────────────────────────────
function snapRow(m, isLast) {
  const rawFull = String(m.change || '').trim();
  const raw = rawFull.replace(/^[▲▼↑↓\+\-\s]+/, '').trim();
  const isNA = !rawFull || rawFull === 'N/A' || rawFull === '0' || rawFull === '0%' || rawFull === '-';
  const isPos = !isNA && (rawFull.startsWith('▲') || rawFull.startsWith('+') || rawFull.toLowerCase().includes('+'));
  const changeColor = isNA ? '#64748b' : isPos ? '#10b981' : '#f87171';
  const changeBg   = isNA ? 'rgba(100,116,139,0.15)' : isPos ? 'rgba(16,185,129,0.15)' : 'rgba(248,113,113,0.15)';
  const accentBar  = isNA ? '#334155' : isPos ? '#10b981' : '#f87171';
  const arrow = isNA ? '' : isPos ? '▲' : '▼';
  const displayChange = isNA ? '-' : `${arrow} ${raw}`;
  return `<tr>
    <td style="padding-bottom:${isLast ? '0' : '8px'};">
      <table cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#1a2540;border:1px solid #263352;border-left:4px solid ${accentBar};border-radius:10px;overflow:hidden;">
        <tr>
          <td style="padding:13px 16px 13px 14px;">
            <div style="font-size:10px;font-weight:600;letter-spacing:0.8px;text-transform:uppercase;color:#64748b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;margin-bottom:6px;">${escapeHtml(m.label)}</div>
            <table cellpadding="0" cellspacing="0" border="0" width="100%">
              <tr>
                <td style="vertical-align:middle;width:55%;">
                  <span style="font-size:18px;font-weight:800;color:#f1f5f9;font-variant-numeric:tabular-nums;letter-spacing:-0.5px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">${escapeHtml(m.value)}</span>
                </td>
                <td style="text-align:right;vertical-align:middle;width:45%;white-space:nowrap;">
                  <span style="display:inline-block;background:${changeBg};border-radius:5px;padding:4px 8px;font-size:10.5px;font-weight:700;color:${changeColor};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;white-space:nowrap;line-height:1.2;">${escapeHtml(displayChange)}</span>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>`;
}

// ─── Spotlight block (rotating editorial element) ──────────────────────────────
function spotlightBlockHtml({ pillar, spotlight, accent }) {
  if (!spotlight) return '';
  const header = `${escapeHtml(pillar.name)} &nbsp;·&nbsp; ${escapeHtml(spotlight.headline || 'Spotlight')}`;
  if (spotlight.type === 'number') {
    return `<tr><td style="padding:0 0 16px 0;">
      <div style="border-radius:14px;border:1px solid #e2e8f0;overflow:hidden;background:#ffffff;box-shadow:0 1px 4px rgba(0,0,0,0.05);">
        <div style="height:3px;background:${accent};"></div>
        <div style="padding:24px 28px 26px;text-align:center;">
          <div style="font-size:9px;font-weight:800;letter-spacing:2.5px;text-transform:uppercase;color:${accent};margin-bottom:16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">${header}</div>
          <div style="font-size:44px;font-weight:800;color:#0f172a;line-height:1.05;font-variant-numeric:tabular-nums;letter-spacing:-1.5px;font-family:Georgia,'Times New Roman',serif;">${escapeHtml(spotlight.value || '-')}</div>
          ${spotlight.context ? `<div style="font-size:13px;color:#475569;line-height:1.65;margin-top:14px;font-style:italic;font-family:Georgia,'Times New Roman',serif;max-width:420px;margin-left:auto;margin-right:auto;">${escapeHtml(spotlight.context)}</div>` : ''}
        </div>
      </div>
    </td></tr>`;
  }
  const items = (spotlight.items || []).slice(0, 3);
  const itemRows = items.map(it => `<table cellpadding="0" cellspacing="0" border="0" style="margin-bottom:11px;"><tr>
      <td style="vertical-align:top;padding-right:12px;color:${accent};font-weight:800;font-size:15px;line-height:1.5;">→</td>
      <td style="font-size:14px;color:#334155;line-height:1.65;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">${escapeHtml(it)}</td>
    </tr></table>`).join('');
  return `<tr><td style="padding:0 0 16px 0;">
    <div style="border-radius:14px;border:1px solid #e2e8f0;overflow:hidden;background:#ffffff;box-shadow:0 1px 4px rgba(0,0,0,0.05);">
      <div style="height:3px;background:${accent};"></div>
      <div style="padding:24px 28px 26px;">
        <div style="font-size:9px;font-weight:800;letter-spacing:2.5px;text-transform:uppercase;color:${accent};margin-bottom:18px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">${header}</div>
        ${itemRows}
      </div>
    </div>
  </td></tr>`;
}

// ─── Full email HTML ───────────────────────────────────────────────────────────
function buildEmailHtml({ subject, editionLabel, dateStr, marketSnapshot, sectionBlocks, footerNote, spotlightHtml, isMorning }) {
  const headerGradient = isMorning
    ? 'background:linear-gradient(90deg,#f59e0b,#d97706,#fbbf24);'
    : 'background:linear-gradient(90deg,#3b82f6,#6366f1,#818cf8);';
  const editionColor = isMorning ? '#d97706' : '#6366f1';
  const editionBadge = isMorning ? 'Morning Brief' : 'Evening Wrap';
  const snap = (marketSnapshot || []).slice(0, 5);
  const snapshotRows = snap.map((m, i) => snapRow(m, i === snap.length - 1)).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1.0"/>
  <title>${escapeHtml(subject)}</title>
  <style>
    @media only screen and (max-width:600px){
      .outer-wrap{padding:16px 8px 32px!important;}
      .main-table{width:100%!important;}
      .hero-pad{padding:28px 20px 24px!important;}
      .snap-pad{padding:0 20px 24px!important;}
      .section-pad{padding:20px 18px 22px!important;}
      .cta-pad{padding:24px 20px!important;}
      .footer-pad{padding:20px 20px!important;}
      .hero-title{font-size:20px!important;}
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#eef2f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%;mso-line-height-rule:exactly;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef2f7;">
<tr><td align="center" class="outer-wrap" style="padding:28px 16px 40px;">
<table class="main-table" width="560" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;">

  <!-- Wordmark -->
  <tr><td style="padding-bottom:18px;text-align:center;">
    <span style="font-size:8px;letter-spacing:5px;color:#94a3b8;text-transform:uppercase;font-weight:800;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">The Keystone Macro Brief</span>
  </td></tr>

  <!-- Hero -->
  <tr><td style="background:#0f172a;border-radius:14px 14px 0 0;overflow:hidden;">
    <div style="height:3px;${headerGradient}"></div>
    <div class="hero-pad" style="padding:32px 32px 28px;">
      <div style="font-size:9px;letter-spacing:2.5px;color:${editionColor};text-transform:uppercase;font-weight:700;margin-bottom:10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">${editionBadge} &nbsp;·&nbsp; ${dateStr}</div>
      <div class="hero-title" style="font-size:24px;font-weight:800;color:#f8fafc;line-height:1.3;font-family:Georgia,'Times New Roman',serif;margin-bottom:18px;">${escapeHtml(subject)}</div>
      <table cellpadding="0" cellspacing="0" border="0">
        <tr><td style="background:rgba(99,102,241,0.15);border:1px solid rgba(99,102,241,0.35);border-radius:5px;padding:4px 10px;">
          <span style="font-size:8px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#a5b4fc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">Premium Edition &nbsp;·&nbsp; Charts &amp; Analysis</span>
        </td></tr>
      </table>
    </div>
  </td></tr>

  <!-- Market Snapshot -->
  <tr><td style="background:#0f172a;" class="snap-pad">
    <div style="padding:0 28px 24px;">
      <div style="font-size:9px;letter-spacing:2px;color:#64748b;text-transform:uppercase;font-weight:700;margin-bottom:14px;padding-top:2px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">&#x25A0;&nbsp; Live Market Snapshot</div>
      <table cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
        ${snapshotRows}
      </table>
    </div>
  </td></tr>

  <!-- Gap -->
  <tr><td style="height:12px;background:#eef2f7;"></td></tr>

  ${spotlightHtml || ''}

  <!-- Sections -->
  <tr><td style="background:#eef2f7;padding:0;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
      ${sectionBlocks}
    </table>
  </td></tr>

  <!-- Gap -->
  <tr><td style="height:4px;"></td></tr>

  <!-- CTA -->
  <tr><td style="background:#0f172a;border-radius:12px;overflow:hidden;" class="cta-pad">
    <div style="padding:28px 36px;text-align:center;">
      <div style="font-size:10px;color:#475569;letter-spacing:2px;text-transform:uppercase;font-weight:700;margin-bottom:14px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">Read the full edition online</div>
      <a href="https://keystonemacro.com/Newsletter" style="display:inline-block;background:linear-gradient(135deg,#6366f1,#3b82f6);color:#ffffff;font-size:13px;font-weight:700;padding:12px 30px;border-radius:8px;text-decoration:none;letter-spacing:0.3px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">Open Full Edition →</a>
    </div>
  </td></tr>

  <!-- Footer -->
  <tr><td class="footer-pad" style="padding:22px 32px;text-align:center;">
    <div style="font-size:12px;color:#64748b;line-height:1.9;font-style:italic;margin-bottom:16px;font-family:Georgia,'Times New Roman',serif;">${escapeHtml(footerNote)}</div>
    <div style="border-top:1px solid #e2e8f0;padding-top:14px;">
      <span style="font-size:10px;color:#94a3b8;line-height:2.2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
        The Keystone Macro Brief &nbsp;·&nbsp; Institutional Research &amp; Market Intelligence<br/>
        <a href="https://keystonemacro.com/Newsletter#manage" style="color:${editionColor};text-decoration:none;font-weight:600;">Manage subscription</a>
      </span>
    </div>
  </td></tr>

  <tr><td style="height:20px;"></td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

// ─── Main handler ──────────────────────────────────────────────────────────────
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);

    // ── Authorization: admin only (workflow steps run as an app admin) ────────
    let user = null;
    try { user = await base44.auth.me(); } catch (_) {}
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const editionType = body.edition_type || 'morning';

    // Photo-only preview: no content generation, email sends, edition saves or rotation changes.
    if (body.preview_photo === true) {
      if (!Array.isArray(body.photo_sections) || body.photo_sections.length > 2) {
        return Response.json({ error: 'Provide up to two photo_sections' }, { status: 400 });
      }
      const photo = await selectNewsletterPhoto(base44, body.photo_sections, { remember: false });
      return Response.json({ photo, html: newsletterPhotoHtml(photo), preview: true });
    }

    // ── Replay mode: resend a stored edition to specific recipients ─────────
    if (body.resend_slug) {
      const recipients = (body.to || []).filter(Boolean);
      if (recipients.length === 0) {
        return Response.json({ error: 'No recipients provided' }, { status: 400 });
      }
      const matches = await base44.asServiceRole.entities.NewsletterEdition.filter({ slug: body.resend_slug });
      if (!matches || matches.length === 0) {
        return Response.json({ error: `No edition found for ${body.resend_slug}` }, { status: 404 });
      }
      const ed = matches[0];
      const isMorning = ed.edition_type === 'morning';
      const label = isMorning ? 'Morning Brief' : 'Evening Wrap';
      const [y, mo, d] = String(ed.publish_date || '').split('-').map(Number);
      const dateStr = new Date(Date.UTC(y, mo - 1, d))
        .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
      const marketSnapshot = String(ed.market_summary || '')
        .split('·')
        .map(s => s.trim())
        .filter(Boolean)
        .map(s => {
          const m = s.match(/^(.+?):\s*(.+?)\s*\(([^)]*)\)\s*$/);
          return m ? { label: m[1].trim(), value: m[2].trim(), change: m[3].trim() } : null;
        })
        .filter(Boolean);
      const sections = parseStoredBody(ed.body);
      const photo = ed.editorial_photo?.url ? ed.editorial_photo : await findRequiredEditorialPhoto(base44, sections);
      if (!photo) return Response.json({ error: 'Not resent: no relevant licensed photograph was found.' }, { status: 409 });
      if (!ed.editorial_photo?.url) await base44.asServiceRole.entities.NewsletterEdition.update(ed.id, { editorial_photo: photo });
      const sectionBlocks = sections
        .map((s, i) => sectionCardHtml({ label: s.label, headline: s.headline, body: s.body, callout: s.callout, accent: SECTION_ACCENTS[i % SECTION_ACCENTS.length] })
          + (photo.sectionIndex === i ? newsletterPhotoHtml(photo) : ''))
        .join('');
      const htmlBody = buildEmailHtml({ subject: ed.title, editionLabel: label, dateStr, marketSnapshot, sectionBlocks, footerNote: '', spotlightHtml: '', isMorning });

      const sent = [];
      const errors = [];
      for (const to of recipients) {
        try {
          await base44.asServiceRole.integrations.Core.SendEmail({
            to,
            from_name: 'Keystone Macro',
            subject: `The Keystone Macro Brief - ${ed.title}`,
            body: htmlBody,
          });
          sent.push(to);
        } catch (err) {
          console.error('Newsletter delivery failed:', err);
          errors.push({ email: to, error: 'Unable to send newsletter.' });
        }
      }
      return Response.json({ message: `${label} ${ed.publish_date} resent`, sent, errors: errors.length > 0 ? errors : undefined });
    }

    const subscribers = await base44.asServiceRole.entities.NewsletterSubscription.filter({ status: 'active' });
    if (!subscribers || subscribers.length === 0) {
      return Response.json({ message: 'No active subscribers', sent: 0 });
    }

    const now = new Date();
    const dateStr = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const isoDate = now.toISOString().split('T')[0];
    const cutoffISO = new Date(now - 24 * 60 * 60 * 1000).toISOString();
    const editionLabel = editionType === 'morning' ? 'Morning Brief' : 'Evening Wrap';
    const timeContext = editionType === 'morning'
      ? 'pre-market brief covering overnight developments, Asian session, European open and what to watch today'
      : 'end-of-day wrap covering everything that moved markets today - equities, bonds, FX, commodities, M&A, macro data releases, geopolitical developments, central bank commentary, and corporate news';

    // ── Weekday editorial pillar (Mon-Fri) ──────────────────────────────────
    const dow = now.getDay();
    const pillar = WEEKDAY_PILLARS[dow] || WEEKDAY_PILLARS[3];
    const spotlightHint = pillar.spotlight;

    // ── Fetch recent editions to avoid repeating content ────────────────────
    const recentEditions = await base44.asServiceRole.entities.NewsletterEdition.list('-published_at', 5);
    const recentContext = recentEditions.length > 0
      ? `\n\nPREVIOUS EDITIONS - do NOT repeat these subjects or angles:\n${recentEditions.map(e => `- [${e.publish_date}] "${e.title}"`).join('\n')}\nTake a FRESH ANGLE even on recurring themes.`
      : '';

    // ── Fetch real market snapshot ───────────────────────────────────────────
    const realSnapshot = await fetchSnapshotData();
    const snapshotSummary = realSnapshot.length > 0
      ? realSnapshot.map(m => `${m.label}: ${m.value} (${m.change})`).join(' | ')
      : 'Market data temporarily unavailable - describe direction and trends only, do NOT fabricate specific prices or levels.';

    // ── Two parallel LLM calls ───────────────────────────────────────────────
    const [metaRes, sectionsRes] = await Promise.all([
      base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt: `You are the lead analyst at Keystone Macro. Today is ${dateStr} (${isoDate}). This is the ${editionLabel}.

${HOUSE_STYLE}

TODAY'S EDITORIAL PILLAR: "${pillar.name}" - ${pillar.focus}
This edition should LEAD with today's pillar where it is genuinely material. Still surface other important moves, but the lead framing reflects the pillar.${recentContext}

REAL MARKET DATA (just fetched from live feeds - use as context):
${snapshotSummary}

Return JSON:
- subject_line: punchy unique subject line referencing the SINGLE biggest or most interesting development today - aligned to today's pillar where genuinely material, across M&A, geopolitics, commodities, central banks, FX, tech, bonds, or equities. Never default to equities or the S&P 500 unless it's actually the biggest story. Max 72 chars. No emojis.
- footer_note: sharp 1-line closing observation. No emojis.
- spotlight: a distinct editorial element for this edition:
  - type: "${spotlightHint.type}"
  - headline: "${spotlightHint.headline}"
  - if type "number": value (one striking REAL data point with unit, e.g. "4.21%" or "$78.40" - prefer a figure directly from the market snapshot above, or a clearly verifiable fact), context (1 sentence on why it matters today)
  - if type "watch": items (3 short forward-looking bullets - specific instruments, levels, or scheduled events to watch next)
  Use ONLY real data. Never fabricate a price, level, or percentage.`,
        add_context_from_internet: true,
        response_json_schema: {
          type: 'object',
          properties: {
            subject_line: { type: 'string' },
            footer_note: { type: 'string' },
            spotlight: {
              type: 'object',
              properties: {
                type: { type: 'string' },
                headline: { type: 'string' },
                value: { type: 'string' },
                context: { type: 'string' },
                items: { type: 'array', items: { type: 'string' } }
              }
            }
          }
        }
      }),
      base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt: `You are the lead analyst at Keystone Macro writing the ${editionLabel} for ${dateStr} (${isoDate}) - a ${timeContext}.

${HOUSE_STYLE}

TODAY'S EDITORIAL PILLAR: "${pillar.name}" - ${pillar.focus}
Lead with this pillar's most material story when it genuinely matters today. Still cover other material moves across diverse categories, but the lead section and framing should reflect today's pillar.${recentContext}

REAL MARKET DATA (all prices below are from live feeds - do NOT fabricate any number):
${snapshotSummary}

STRICT RULES:
1. Every fact, figure, price, and event MUST be from TODAY (${isoDate}). Use the real data above. No fabrication of any price, level, or percentage.
2. No URLs, hyperlinks, citations. Pure prose only.
3. No emojis.
4. Write like a senior Goldman Sachs analyst - sharp, specific, authoritative.

Write EXACTLY 6 sections covering the most important stories today. Pick from DIVERSE categories - never more than 1 section per category, and avoid defaulting to equities as the lead. M&A, geopolitics, commodities, central bank decisions, FX moves, tech regulation, credit, emerging markets - whatever genuinely matters today. For EXACTLY 2 sections (most significant price movement) provide chart_config. For each section suggest a real illustrative photograph using image_query and image_subject, so the editor can choose one strong fit for the edition.

Return JSON:
- sections: array of 6 objects, each with:
  - label: category (Equities / Fixed Income / FX / Commodities / Macro / Geopolitics / Central Banks / M&A / Credit / Emerging Markets)
  - headline: specific punchy headline anchored to today's real event
  - body: 4-5 dense sentences with exact tickers, levels, % moves, named people/companies
  - callout: 1 forward-looking sentence - specific upcoming catalyst
  - chart_config (ONLY for 2 sections with most price movement): { yahoo_symbol, title, caption }
  - image_query (for each section): a short, specific Wikimedia Commons photo search naming the actual institution, company, infrastructure, product or location discussed in THIS section. Include the correct country or city where material. Examples: "Eccles Building Washington", "Bank of England London", "TSMC semiconductor factory Taiwan", "Port of Shanghai container terminal". No URLs or invented photo titles. Never pick a subject just because it fits today's weekday pillar or a broad asset class. For sovereign bonds, use the relevant treasury or central bank, NOT housing models, coins or a generic skyline.
  - image_subject (alongside image_query): the exact concrete subject name copied from this section's headline or body, which MUST also appear in the photograph's title or description. Never suggest a subject absent from the section. These are illustrative archive photos, NOT evidence of today's event. Prefer different subjects across editions.`,
        add_context_from_internet: true,
        response_json_schema: {
          type: 'object',
          properties: {
            sections: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  headline: { type: 'string' },
                  body: { type: 'string' },
                  callout: { type: 'string' },
                  chart_config: { type: 'object', properties: { yahoo_symbol: { type: 'string' }, title: { type: 'string' }, caption: { type: 'string' } } },
                  image_query: { type: 'string' },
                  image_subject: { type: 'string' }
                }
              }
            }
          }
        }
      })
    ]);

    const subject = metaRes.subject_line || `The Keystone Macro Brief - ${editionLabel} - ${dateStr}`;
    const marketSnapshot = realSnapshot;
    const sections = sectionsRes.sections || [];
    const footerNote = metaRes.footer_note || 'Markets close. The analysis never stops.';
    const spotlightHtml = spotlightBlockHtml({ pillar, spotlight: metaRes.spotlight, accent: pillar.accent });

    // ── Fetch chart data for first section with a chart_config ───────────────
    const chartSectionIdx = sections.findIndex(s => s.chart_config?.yahoo_symbol);
    const chartDataMap = {};
    if (chartSectionIdx >= 0) {
      const sym = sections[chartSectionIdx].chart_config.yahoo_symbol;
      for (const trySymbol of [sym, '^GSPC']) {
        try { const d = await fetchIntradayData(trySymbol); if (d) { chartDataMap[chartSectionIdx] = d; break; } } catch (_) {}
      }
    }
    const photo = await findRequiredEditorialPhoto(base44, sections);
    if (!photo) return Response.json({ error: 'Edition held: no relevant licensed photograph was found.' }, { status: 409 });

    // ── Build section HTML blocks ────────────────────────────────────────────
    let sectionBlocks = '';
    for (let i = 0; i < sections.length; i++) {
      const s = sections[i];
      const accent = SECTION_ACCENTS[i % SECTION_ACCENTS.length];
      sectionBlocks += sectionCardHtml({ label: s.label, headline: s.headline, body: s.body, callout: s.callout, accent });
      if (i === chartSectionIdx && chartDataMap[i]) {
        const d = chartDataMap[i];
        const url = buildChartUrl({ labels: d.labels, data: d.data, isUp: d.isUp, height: 290 });
        if (url) sectionBlocks += chartCardHtml({ title: s.chart_config.title, symbol: s.chart_config.yahoo_symbol, chartUrl: url, caption: s.chart_config.caption, open: d.open, close: d.close, high: d.high, low: d.low, changePct: d.changePct, isUp: d.isUp });
      }
      if (photo && i === photo.sectionIndex) {
        sectionBlocks += newsletterPhotoHtml(photo);
      }
    }

    const htmlBody = buildEmailHtml({ subject, editionLabel, dateStr, marketSnapshot, sectionBlocks, footerNote, spotlightHtml, isMorning: editionType === 'morning' });

    // ── Send to all active subscribers ──────────────────────────────────────
    let sent = 0;
    const errors = [];
    for (const subscriber of subscribers) {
      try {
        const delivery = await base44.asServiceRole.integrations.Core.SendEmail({
          to: subscriber.email,
          from_name: 'Keystone Macro',
          subject: `The Keystone Macro Brief - ${subject}`,
          body: htmlBody,
        });
        if (delivery?.success === false) errors.push({ email: subscriber.email, error: 'Unable to send newsletter.' });
        else sent++;
      } catch (err) {
        console.error('Newsletter delivery failed:', err);
        errors.push({ email: subscriber.email, error: 'Unable to send newsletter.' });
      }
    }

    // ── Persist as a NewsletterEdition record (upsert) ───────────────────────
    const todaySlug = `${editionType}-${isoDate}`;
    const editionData = {
      title: subject,
      slug: todaySlug,
      edition_type: editionType,
      publish_date: isoDate,
      published_at: now.toISOString(),
      status: 'published',
      market_summary: marketSnapshot.map(m => {
        const rawChange = String(m.change || '');
        const pctMatch = rawChange.match(/([-+]?[0-9.,]+%)/);
        const cleanChange = pctMatch ? pctMatch[1] : rawChange;
        return `${m.label}: ${m.value} (${cleanChange})`;
      }).join(' · '),
      body: sections.map(s => `## ${prettyLabel(s.label || '')}: ${s.headline}\n\n${s.body}${s.callout ? `\n\n> ${s.callout}` : ''}`).join('\n\n---\n\n'),
      tags: sections.map(s => s.label),
      ...(photo ? { editorial_photo: photo } : {}),
    };
    const existingEditions = await base44.asServiceRole.entities.NewsletterEdition.filter({ slug: todaySlug });
    if (existingEditions?.length > 0) {
      await base44.asServiceRole.entities.NewsletterEdition.update(existingEditions[0].id, editionData);
    } else {
      await base44.asServiceRole.entities.NewsletterEdition.create(editionData);
    }

    return Response.json({ message: `The Keystone Macro Brief - ${editionLabel} sent successfully`, sent, subject, errors: errors.length > 0 ? errors : undefined });
  } catch (error) {
    console.error('Newsletter request failed:', error);
    return Response.json({ error: 'Unable to process the request.' }, { status: 500 });
  }
}