const SERIES = [
  ['DCOILWTICO', 'WTI crude, Cushing', 'USD / barrel', 'pet/hist/RWTCd.htm'],
  ['DCOILBRENTEU', 'Brent crude, Europe', 'USD / barrel', 'pet/hist/RBRTEd.htm'],
  ['DHHNGSP', 'Henry Hub natural gas', 'USD / MMBtu', 'ng/hist/rngwhhdD.htm'],
  ['DGASNYH', 'New York Harbor gasoline', 'USD / gallon', 'pet/hist/LeafHandler.ashx?n=PET&s=EER_EPMRU_PF4_Y35NY_DPG&f=D'],
  ['DHOILNYH', 'New York Harbor heating oil', 'USD / gallon', 'pet/hist/LeafHandler.ashx?n=PET&s=EER_EPD2F_PF4_Y35NY_DPG&f=D'],
];

async function readSeries([id, name, unit, path]) {
  const response = await fetch(`https://www.eia.gov/dnav/${path}`, { signal: AbortSignal.timeout(6500) });
  if (!response.ok) throw new Error(`EIA status ${response.status}`);
  const html = await response.text();
  const weeks = [...html.matchAll(/<td\s+class=['"]B6['"]>\s*(?:&nbsp;\s*)*(\d{4})\s+([A-Za-z]{3})-\s*(\d+)\s+to\s+[^<]*<\/td>([\s\S]*?)<\/tr>/gi)].slice(-5);
  const observations = weeks.flatMap(([, year, month, day, cells]) => {
    const monday = Date.parse(`${day} ${month} ${year} UTC`);
    if (!Number.isFinite(monday)) return [];
    return [...cells.matchAll(/<td\b[^>]*>([^<]*)<\/td>/gi)].slice(0, 5).flatMap(([, raw], index) => {
      if (!/^[-+]?[\d,]+(?:\.\d+)?$/.test(raw.trim())) return [];
      return [{ date: new Date(monday + index * 86400000).toISOString().slice(0, 10), price: Number(raw.replace(/,/g, '')) }];
    });
  });
  const latest = observations.at(-1);
  if (!latest) throw new Error('No valid EIA observations');
  const prior = observations.at(-2)?.price;
  return { id, name, unit, ...latest, change_pct: prior > 0 ? (latest.price / prior - 1) * 100 : null };
}

export async function refreshCommoditySpot(previous) {
  const ttl = previous?.items?.length && !previous.retry ? 3600000 : 300000;
  if ((previous?.items?.length || previous?.retry) && Date.now() - Date.parse(previous.checked_at) < ttl) return previous;
  const results = await Promise.allSettled(SERIES.map(readSeries));
  const items = results.flatMap((result, index) => {
    if (result.status === 'fulfilled') return [result.value];
    console.warn('Spot benchmark unavailable:', SERIES[index][0], result.reason?.message);
    return (previous?.items || []).filter(item => item.id === SERIES[index][0]);
  });
  return { items, checked_at: new Date().toISOString(), retry: results.some(result => result.status === 'rejected') };
}