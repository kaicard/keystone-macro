import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { findRequiredEditorialPhoto, findResearchCover } from '../../shared/requiredEditorialPhoto.ts';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(error => { if (error.status !== 401) throw error; return null; });
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    const { note, backfill } = await req.json().catch(() => ({}));
    if (backfill === true) return Response.json(await backfillCovers(base44));
    if (typeof note?.title !== 'string' || !note.title.trim() || note.title.length > 300 || ['subtitle', 'executive_summary', 'body'].some(key => note[key] != null && (typeof note[key] !== 'string' || note[key].length > 40000))) {
      return Response.json({ error: 'Provide a title and valid research text.' }, { status: 400 });
    }
    const cover = await findResearchCover(base44, note);
    return cover ? Response.json(cover) : Response.json({ error: 'No relevant licensed photograph found. Add a cover image URL or save the note as a draft.' }, { status: 409 });
  } catch (error) {
    console.error('Editorial cover preparation failed:', error);
    return Response.json({ error: 'Could not prepare a cover photograph.' }, { status: 500 });
  }
}

async function backfillCovers(base44) {
  const cache = base44.entities.MarketCache;
  const key = 'editorial-cover-archive-progress';
  const [progress] = await cache.filter({ key }, '-updated_date', 1);
  const state = JSON.parse(progress?.payload || '{}');
  const end = '2026-12-19';
  const kinds = [
    ['notes', base44.entities.ResearchNote, { 'cover_photo.url': null, hero_image_url: null }],
    ['editions', base44.entities.NewsletterEdition, { 'editorial_photo.url': null }],
  ];
  const results = await Promise.all(kinds.map(async ([kind, entity, missing]) => {
    if (state[kind]?.done) return { kind, updated: 0, unmatched: 0 };
    const last = state[kind]?.last || null;
    const { items } = await entity.filter({ status: 'published', publish_date: { $lt: end }, ...missing, ...(last ? { id: { $lt: last } } : {}) }, { sort: '-id', limit: kind === 'notes' ? 2 : 4 });
    let unmatched = 0;
    for (const item of items) {
      const fields = kind === 'notes' ? await findResearchCover(base44, item) : await findEditionPhoto(base44, item);
      if (fields) await entity.update(item.id, fields);
      else unmatched++;
    }
    state[kind] = { last: items.at(-1)?.id || last, done: !items.length, unmatched: (state[kind]?.unmatched || 0) + unmatched };
    return { kind, updated: items.length - unmatched, unmatched };
  }));
  const data = { key, payload: JSON.stringify(state), fetched_at: new Date().toISOString() };
  if (progress) await cache.update(progress.id, data); else await cache.create(data);
  return { results, done: kinds.every(([kind]) => state[kind]?.done) };
}

async function findEditionPhoto(base44, edition) {
  const sections = String(edition.body || '').split('\n\n---\n\n').slice(0, 6).map(section => {
    const [headline, ...body] = section.trim().split('\n');
    return { headline, body: body.join('\n') };
  });
  const photo = await findRequiredEditorialPhoto(base44, sections);
  return photo ? { editorial_photo: photo } : null;
}