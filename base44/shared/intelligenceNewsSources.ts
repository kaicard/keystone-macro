import { readPublisherRss, readRssTag } from './publisherRss.ts';

const SOURCES = [
  { name: 'CNBC', feed: 'https://www.cnbc.com/id/100003114/device/rss/rss.html', hosts: ['www.cnbc.com'] },
  { name: 'BBC News', feed: 'https://feeds.bbci.co.uk/news/business/rss.xml', hosts: ['www.bbc.co.uk', 'www.bbc.com'] },
  { name: 'Financial Times', feed: 'https://www.ft.com/markets?format=rss', hosts: ['www.ft.com'] },
  { name: 'Bank of Japan', feed: 'https://www.boj.or.jp/en/rss/whatsnew.xml', hosts: ['www.boj.or.jp'], upgradeToHttps: true },
  { name: 'European Central Bank', feed: 'https://www.ecb.europa.eu/rss/press.html', hosts: ['www.ecb.europa.eu'] },
  { name: 'Federal Reserve', feed: 'https://www.federalreserve.gov/feeds/press_all.xml', hosts: ['www.federalreserve.gov'] },
];

export function newsSourceKey(value) {
  try {
    const url = new URL(value);
    for (const name of [...url.searchParams.keys()]) {
      if (/^(utm_|at_|syn-|fbclid$|gclid$)/i.test(name)) url.searchParams.delete(name);
    }
    url.searchParams.sort();
    return `${url.hostname.replace(/^www\./, '')}${url.pathname.replace(/\/{2,}/g, '/').replace(/\/$/, '')}${url.search}`;
  } catch {
    return '';
  }
}

export async function getIntelligenceSources(from, until) {
  const results = await Promise.allSettled(SOURCES.map(async source => {
    const entries = await readPublisherRss(source.feed);
    return entries.flatMap(entry => {
      const rawDate = readRssTag(entry, 'pubDate');
      const timestamp = Date.parse(rawDate);
      if (!/(?:GMT|UTC|Z|[+-]\d{2}:?\d{2})$/i.test(rawDate) || !Number.isFinite(timestamp) || timestamp < from || timestamp > until) return [];
      const title = readRssTag(entry, 'title').slice(0, 240);
      const value = readRssTag(entry, 'link');
      let url;
      try { url = new URL(value); } catch { return []; }
      if (!source.hosts.includes(url.hostname) || url.username || url.password || url.port || url.pathname === '/') return [];
      if (source.upgradeToHttps && url.protocol === 'http:') url.protocol = 'https:';
      if (url.protocol !== 'https:' || title.length < 10) return [];
      url.hash = '';
      return [{ title, summary: readRssTag(entry, 'description').slice(0, 400), source_name: source.name, source_url: url.href, published_at: new Date(timestamp).toISOString() }];
    });
  }));
  if (results.every(result => result.status === 'rejected')) throw new Error('All publisher feeds were unavailable.');
  const seen = new Set();
  return results.flatMap(result => result.status === 'fulfilled' ? result.value : [])
    .sort((a, b) => b.published_at.localeCompare(a.published_at)).filter(article => {
      const key = newsSourceKey(article.source_url);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}