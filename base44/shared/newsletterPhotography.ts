// Real, licensed photographs selected by the section's concrete subject, not its asset-class label.
const API = 'https://commons.wikimedia.org/w/api.php';
const HISTORY_KEY = 'newsletter-photo-history';
const HEADERS = { 'User-Agent': 'KeystoneMacro/1.0 (https://keystonemacro.com/contact; editorial photography)' };

function plain(value) {
  return String(value || '').replace(/<[^>]*>/g, ' ').replace(/&(?:nbsp|amp|quot|#39);/g, ' ').replace(/\s+/g, ' ').trim();
}
function escape(value) {
  return String(value || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function trustedUrl(value, hosts) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && hosts.includes(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}
function words(value) {
  return plain(value).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 1 && !['the', 'of', 'and', 'in', 'at'].includes(w));
}

async function commonsPages(params) {
  const response = await fetch(`${API}?${new URLSearchParams(params)}`, { headers: HEADERS, signal: AbortSignal.timeout(6000) });
  if (!response.ok) return [];
  const result = await response.json();
  return Object.values(result.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
}

async function searchCommons(query, subject) {
  const base = { action: 'query', format: 'json', prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: '960' };
  const pages = await commonsPages({ ...base, generator: 'search', gsrsearch: `${query} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '24' }).catch(() => []);
  if (pages.length) return pages;
  // The filename index and Openverse can still find candidates when Commons full-text search is busy.
  const prefixPages = await commonsPages({ ...base, generator: 'allpages', gapnamespace: '6', gapprefix: subject, gaplimit: '24' }).catch(() => []);
  if (prefixPages.length >= 5) return prefixPages;
  const extra = await searchOpenverse(base, query).catch(() => []);
  return [...new Map([...prefixPages, ...extra].map(page => [page.pageid, page])).values()];
}

async function searchOpenverse(base, query) {
  const params = new URLSearchParams({ q: query, source: 'wikimedia', page_size: '12' });
  const response = await fetch(`https://api.openverse.org/v1/images/?${params}`, { headers: HEADERS, signal: AbortSignal.timeout(5000) });
  if (!response.ok) return [];
  const { results } = await response.json();
  const pageids = (results || []).slice(0, 12).flatMap(item => {
    const url = trustedUrl(item.foreign_landing_url, ['commons.wikimedia.org']);
    const id = url && new URL(url).searchParams.get('curid');
    return id && /^\d{1,12}$/.test(id) ? [id] : [];
  });
  return pageids.length ? commonsPages({ ...base, pageids: pageids.join('|') }) : [];
}

export async function findPhotos(section, excluded) {
  const query = words(section.image_query).join(' ').slice(0, 120);
  const subject = words(section.image_subject).slice(0, 8);
  if (!query || !subject.length) return [];
  // Require the named subject to actually occur in this section, not just in an AI image suggestion.
  const story = words(`${section.headline || ''} ${section.body || ''}`);
  if (!subject.every(word => story.includes(word))) return [];
  const prefix = plain(section.image_subject).slice(0, 100).replace(/^./u, character => character.toUpperCase());
  const pages = await searchCommons(query, prefix);
  return pages.flatMap(page => {
    const info = page.imageinfo?.[0];
    const meta = info?.extmetadata || {};
    const title = plain(meta.ObjectName?.value || page.title.replace(/^File:/, ''));
    const description = plain(meta.ImageDescription?.value);
    const searchable = ` ${words(`${page.title} ${title}`).join(' ')} `;
    const described = ` ${words(description).join(' ')} `;
    const license = plain(meta.LicenseShortName?.value);
    const author = plain(meta.Artist?.value);
    if (!info || excluded.has(page.title) || info.mime !== 'image/jpeg' || info.width < 800 || info.width / info.height < 1.15 || info.width / info.height > 2.6) return [];
    if (!/^(CC BY(?:-SA)? [1-4]\.0|CC0(?: 1\.0)?|Public domain)$/i.test(license) || !author || plain(meta.Restrictions?.value)) return [];
    const subjectPhrase = ` ${subject.join(' ')} `;
    if (!searchable.includes(subjectPhrase) && !described.trimStart().startsWith(subjectPhrase.trimStart())) return [];
    if (/\b(cartoon|diagram|illustration|rendering|rendered|model houses|logo|montage|collage|map|banknotes?|coins?|generated)\b/i.test(`${page.title} ${title} ${description}`)) return [];
    const url = trustedUrl(info.thumburl || info.url, ['upload.wikimedia.org', 'thumb.wikimedia.org']);
    const sourceUrl = trustedUrl(info.descriptionurl, ['commons.wikimedia.org']);
    const licenseUrl = trustedUrl(meta.LicenseUrl?.value, ['creativecommons.org']);
    if (!url || !sourceUrl) return [];
    const date = plain(meta.DateTimeOriginal?.value);
    return [{ id: page.title, url, sourceUrl, licenseUrl, title, author, license, date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '' }];
  });
}

export async function selectNewsletterPhoto(base44, sections, { remember = true } = {}) {
  const cache = base44.asServiceRole.entities.MarketCache;
  let record, history = [];
  try {
    const records = await cache.filter({ key: HISTORY_KEY }, '-updated_date', 1);
    record = records[0];
    const saved = JSON.parse(record?.payload || '[]');
    if (Array.isArray(saved)) history = saved.filter(entry => entry?.id);
  } catch (error) {
    console.warn('Editorial photo history unavailable:', error);
  }
  const proposals = sections.map((section, index) => ({ section, index }))
    .filter(({ section }) => section?.image_query && section?.image_subject).slice(0, 4);
  const searches = await Promise.allSettled(proposals.map(async ({ section, index }) => {
    const photos = await findPhotos(section, new Set());
    if (photos.length) return photos.map(photo => ({ ...photo, sectionIndex: index }));
    const simplerQuery = words(section.image_subject).join(' ');
    if (!simplerQuery || simplerQuery === words(section.image_query).join(' ')) return [];
    return (await findPhotos({ ...section, image_query: simplerQuery }, new Set())).map(photo => ({ ...photo, sectionIndex: index }));
  }));
  const candidates = searches.flatMap(result => result.status === 'fulfilled' ? result.value : []);
  const recent = new Map(history.map(entry => [entry.id, Date.parse(entry.used_at) || 0]));
  // Never sacrifice the subject match just to avoid reuse; pick the least recently used match if necessary.
  const photo = candidates.find(candidate => !recent.has(candidate.id)) ||
    candidates.sort((a, b) => recent.get(a.id) - recent.get(b.id))[0];
  if (!photo) return null;
  if (remember) {
    const usedAt = new Date().toISOString();
    const payload = JSON.stringify([...history.filter(entry => entry.id !== photo.id), { id: photo.id, used_at: usedAt }].slice(-120));
    const entry = { key: HISTORY_KEY, payload, fetched_at: usedAt };
    try {
      if (record) await cache.update(record.id, entry);
      else await cache.create(entry);
    } catch (error) {
      console.warn('Editorial photo history could not be saved:', error);
    }
  }
  return photo;
}

export function newsletterPhotoHtml(photo) {
  if (!photo) return '';
  const source = `<a href="${escape(photo.sourceUrl)}" style="color:#64748b;text-decoration:underline;">Wikimedia Commons</a>`;
  const license = photo.licenseUrl ? `<a href="${escape(photo.licenseUrl)}" style="color:#64748b;text-decoration:underline;">${escape(photo.license)}</a>` : escape(photo.license);
  return `<tr><td style="padding:0 0 16px 0;"><div style="border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;background:#ffffff;">
    <img src="${escape(photo.url)}" alt="${escape(photo.title)}" width="560" style="display:block;width:100%;max-width:100%;height:auto;border:none;" />
    <div style="background:#f8fafc;padding:12px 20px;font-size:10px;color:#64748b;line-height:1.7;">${escape(photo.title)}<br/>Illustrative archive photograph${photo.date ? `, ${escape(photo.date)}` : ''}. Photo: ${escape(photo.author)}. ${license}. ${source}.</div>
  </div></td></tr>`;
}