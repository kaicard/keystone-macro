import { loadSovereignYields } from './sovereignYields.ts';

const ROOT = 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates';
const TENORS = ['1 Mo', '1.5 Mo', '2 Mo', '3 Mo', '4 Mo', '6 Mo', '1 Yr', '2 Yr', '3 Yr', '5 Yr', '7 Yr', '10 Yr', '20 Yr', '30 Yr'];
const PERIODS = ['1D', '1W', '1M', '3M', '1Y'];
const cache = new Map();

async function treasuryYear(year) {
  const saved = cache.get(year);
  if (saved && saved.expires > Date.now()) return saved.request;
  const request = (async () => {
    const url = `${ROOT}/daily-treasury-rates.csv/${year}/all?type=daily_treasury_yield_curve&_format=csv&field_tdr_date_value=${year}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(9000) });
    if (!response.ok) throw new Error(`Treasury CSV returned ${response.status}`);
    const [header, ...lines] = (await response.text()).trim().split(/\r?\n/);
    const split = line => line.split(',').map(part => part.trim().replace(/^"|"$/g, ''));
    const columns = split(header.replace(/^\uFEFF/, '')).map(column => column === '1.5 Month' ? '1.5 Mo' : column);
    if (columns[0] !== 'Date' || !columns.includes('2 Yr') || !columns.includes('10 Yr')) throw new Error('Unrecognised Treasury CSV');
    const rows = lines.flatMap(line => {
      const cells = split(line);
      const date = cells[0].match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (!date) return [];
      const values = Object.fromEntries(TENORS.map(tenor => {
        const value = cells[columns.indexOf(tenor)];
        return [tenor, value && Number.isFinite(Number(value)) ? Number(value) : null];
      }));
      if (!Object.values(values).some(Number.isFinite)) return [];
      return [{ date: `${date[3]}-${date[1].padStart(2, '0')}-${date[2].padStart(2, '0')}`, values }];
    });
    return rows;
  })();
  cache.set(year, { request, expires: Date.now() + 60 * 60 * 1000 });
  try { return await request; } catch (error) {
    if (saved) {
      cache.set(year, { request: saved.request, expires: Date.now() + 5 * 60 * 1000 });
      return saved.request;
    }
    cache.delete(year);
    throw error;
  }
}

function targetDate(date, period) {
  const target = new Date(`${date}T00:00:00Z`);
  if (period === '1D' || period === '1W') target.setUTCDate(target.getUTCDate() - (period === '1D' ? 1 : 7));
  else {
    const day = target.getUTCDate();
    target.setUTCDate(1);
    target.setUTCMonth(target.getUTCMonth() - ({ '1M': 1, '3M': 3, '1Y': 12 }[period]));
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(day, lastDay));
  }
  return target.toISOString().slice(0, 10);
}

function nearest(rows, target) {
  const earliest = new Date(Date.parse(target) - 7 * 86400000).toISOString().slice(0, 10);
  return rows.find(row => row.date <= target && row.date >= earliest) || null;
}

export default async function(req: Request): Promise<Response> {
  try {
    const year = new Date().getUTCFullYear();
    for (const key of cache.keys()) if (key < year - 2) cache.delete(key);
    const [years, sovereignYields] = await Promise.all([
      Promise.allSettled([year, year - 1, year - 2].map(treasuryYear)),
      loadSovereignYields(),
    ]);
    const rows = years.flatMap(result => result.status === 'fulfilled' ? result.value : []).sort((a, b) => b.date.localeCompare(a.date));
    const latest = rows[0];
    const treasury = latest ? {
      latest, tenors: TENORS,
      comparisons: Object.fromEntries(PERIODS.map(period => [period, nearest(rows, targetDate(latest.date, period))])),
      source: { name: 'U.S. Department of the Treasury', url: `${ROOT}/TextView?type=daily_treasury_yield_curve` },
    } : null;
    return Response.json({ treasury, sovereignYields });
  } catch (error) {
    console.error('Market curves failed:', error);
    return Response.json({ error: 'Market curves are unavailable.' }, { status: 503 });
  }
}