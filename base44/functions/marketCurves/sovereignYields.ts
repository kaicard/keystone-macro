const feeds = {
  uk: {
    source: 'Bank of England',
    url: 'https://www.bankofengland.co.uk/statistics/yield-curves',
    request: (start, now) => {
      const date = value => value.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace('Sept', 'Sep').replaceAll(' ', '/');
      return `https://www.bankofengland.co.uk/boeapps/database/_iadb-FromShowColumns.asp?csv.x=yes&Datefrom=${date(start)}&Dateto=${date(now)}&SeriesCodes=IUDMNPY&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N`;
    },
    date: value => /^\d{2} [A-Za-z]{3,4} \d{4}$/.test(value) ? new Date(`${value.replace('Sept', 'Sep')} UTC`).toISOString().slice(0, 10) : null,
  },
  de: {
    source: 'Deutsche Bundesbank',
    url: 'https://www.bundesbank.de/en/statistics/money-and-capital-markets/interest-rates-and-yields/daily-yields-of-current-federal-securities-772220',
    request: start => `https://api.statistiken.bundesbank.de/rest/data/BBSSY/D.REN.EUR.A630.000000WT1010.A?format=csv&lang=en&startPeriod=${start.toISOString().slice(0, 10)}`,
    date: value => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null,
  },
};
const cache = new Map();

function load(key, feed) {
  const saved = cache.get(key);
  if (saved?.expires > Date.now()) return saved.request;
  const request = (async () => {
    const now = new Date();
    const start = new Date(now.getTime() - 21 * 86400000);
    const response = await fetch(feed.request(start, now), { signal: AbortSignal.timeout(9500) });
    if (!response.ok) throw new Error(`${key} sovereign yields: ${response.status}`);
    const rows = (await response.text()).split(/\r?\n/).flatMap(line => {
      const [dateText, raw] = line.split(',').map(part => part.trim().replace(/^"|"$/g, ''));
      const date = feed.date(dateText);
      return date && raw && Number.isFinite(Number(raw)) ? [{ date, value: Number(raw) }] : [];
    }).sort((a, b) => b.date.localeCompare(a.date));
    if (!rows.length) throw new Error(`${key} sovereign yields: no observations`);
    return { latest: rows[0], previous: rows[1] || null, source: feed.source, url: feed.url };
  })().catch(async error => {
    console.warn(error);
    return saved ? await saved.request : null;
  });
  const entry = { request, expires: Date.now() + 3600000 };
  cache.set(key, entry);
  request.then(data => { if (cache.get(key) === entry && (!data || saved && data === saved.data)) entry.expires = Date.now() + 600000; entry.data = data; });
  return request;
}

export async function loadSovereignYields() {
  return Object.fromEntries(await Promise.all(Object.entries(feeds).map(async ([key, feed]) => [key, await load(key, feed)])));
}