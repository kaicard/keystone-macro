export function readRssTag(item, tag) {
  const value = item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'))?.[1] || '';
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").trim();
}

export async function readPublisherRss(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
  });
  if (!response.ok) throw new Error(`Publisher feed returned ${response.status}`);
  const xml = await response.text();
  if (xml.length > 1000000) throw new Error('Publisher feed exceeded size limit.');
  if (!/<rss\b/i.test(xml)) throw new Error('Publisher did not return RSS.');
  return (xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || []).slice(0, 60);
}