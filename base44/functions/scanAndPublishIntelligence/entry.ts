import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { HOUSE_STYLE } from '../../shared/writingStyle.ts';

const TOPICS = [
  { name: 'Macro',       beat: 'macro',       category: 'Macro'       },
  { name: 'Equities',    beat: 'equities',    category: 'Equities'    },
  { name: 'US Economy',  beat: 'us_economy',  category: 'US Economy'  },
  { name: 'UK Economy',  beat: 'uk_economy',  category: 'UK Economy'  },
  { name: 'EU Economy',  beat: 'eu_economy',  category: 'EU Economy'  },
  { name: 'Rates',       beat: 'rates',       category: 'Rates'       },
  { name: 'Commodities', beat: 'commodities', category: 'Commodities' },
  { name: 'FX',          beat: 'fx',          category: 'FX'          },
  { name: 'Geopolitics', beat: 'geopolitics', category: 'Geopolitics' },
  { name: 'Credit',      beat: 'credit',      category: 'Credit'      },
  { name: 'Technology',  beat: 'technology',  category: 'Technology'  },
];


function slugify(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 70)
    .replace(/-+$/, '');
}

function fingerprintHeadline(headline) {
  return headline
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 8)
    .join(' ');
}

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

    const now = new Date();

    // ── Quiet hours: skip 00:00-06:00 BST ────────────────────────────────────
    const londonHour = parseInt(now.toLocaleTimeString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/London' }), 10);
    if (londonHour >= 0 && londonHour < 6) {
      return Response.json({ ok: true, skipped_reason: 'quiet_hours', hour_bst: londonHour });
    }

    const londonDate = now.toLocaleDateString('en-GB', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      timeZone: 'Europe/London'
    });
    const londonTime = now.toLocaleTimeString('en-GB', {
      hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London'
    });
    const londonMinute = Number(now.toLocaleTimeString('en-GB', { minute: '2-digit', timeZone: 'Europe/London' }));
    const overnight = londonHour === 6;
    const cutoffISO = new Date(now.getTime() - (overnight ? (8 * 60 + londonMinute) * 60000 : 4 * 3600000)).toISOString();
    // Include overlapping windows so delayed source indexing does not suppress alerts.
    const priorityCutoff = overnight ? cutoffISO : new Date(now.getTime() - 60 * 60000).toISOString();
    if ((await req.json().catch(() => ({})))?.preview_schedule === true) {
      return Response.json({ overnight, cutoffISO, priorityCutoff, londonHour });
    }
    const todayStr = now.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
    const cutoffDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
      .toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

    // ── Pick 4 topics this run, rotating by 15-min slot ───────────────────────
    const slot = Math.floor(now.getTime() / (15 * 60 * 1000)) % TOPICS.length;
    const runTopics = [];
    for (let i = 0; i < 4; i++) {
      runTopics.push(TOPICS[(slot + i) % TOPICS.length]);
    }

    // ── Load existing items for dedup ─────────────────────────────────────────
    const existing = await base44.asServiceRole.entities.IntelligenceItem.list('-published_at', 300);
    const recentItems = (existing || []).filter(i => (i.published_date || '') >= cutoffDate);
    const existingSlugs = new Set(recentItems.map(i => i.slug));
    const existingFingerprints = new Set(recentItems.map(i => fingerprintHeadline(i.headline || '')));
    const sourceKey = (value) => {
      try {
        const url = new URL(value);
        for (const param of [...url.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$)/i.test(param)) url.searchParams.delete(param);
        url.searchParams.sort();
        return `${url.hostname.replace(/^www\./, '')}${url.pathname.replace(/\/$/, '')}${url.search}`;
      }
      catch { return ''; }
    };
    const bySource = new Map(recentItems.filter(i => i.source_url).map(i => [sourceKey(i.source_url), i]));

    // One web-grounded request per run: protect all-beat Priority coverage,
    // while focusing routine coverage on the same rotating beats as before.
    const beatList = topics => topics.map(t => `${t.name} (${t.beat})`).join(', ');
    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      add_context_from_internet: true,
      prompt: `You are the news desk editor at Keystone Macro, an institutional intelligence publication.
Today is ${londonDate}, ${londonTime} London time.

Run two editorial passes within this single web search, in this order:
1. PRIORITY: Search all beats (${beatList(TOPICS)}) for up to six confirmed market-moving surprises first reported after ${priorityCutoff}. These qualify for Priority even outside today's rotating beats. Examples: central bank surprises, major policy shifts, geopolitical escalations and significant data shocks. Mark these is_breaking: true. Do not fill a quota or promote scheduled expectations or routine commentary.
2. REGULAR: Search the rotating beats (${beatList(runTopics)}) for up to six other genuinely new, material developments first reported after ${cutoffISO}. Aim for breadth across those beats, with no more than three per beat. Mark these is_breaking: false. Do not repeat Priority stories.

For both passes, require a direct HTTPS article or release URL, a named source and an exact source publication time with explicit timezone. Prefer first-hand releases. Do not infer midnight, 06:00, or the current time. Exclude recycled stories, previews and speculation. Return an empty stories array when nothing qualifies. Put Priority stories first.
${HOUSE_STYLE}

For each story return: beat (use the supplied key), is_breaking, headline (original, factual and no more than 15 words), sentiment (positive/negative/neutral), impact (one precise sentence), desk_view (2–3 sentences on the development and positioning implications), what_to_watch (two specific instruments or data points), published_at (ISO timestamp with explicit timezone), source_name and source_url.`,
      response_json_schema: {
        type: 'object', properties: {
          stories: { type: 'array', items: {
            type: 'object', properties: {
              headline: { type: 'string' }, sentiment: { type: 'string' }, impact: { type: 'string' },
              desk_view: { type: 'string' }, what_to_watch: { type: 'string' }, published_at: { type: 'string' },
              source_name: { type: 'string' }, source_url: { type: 'string' }, is_breaking: { type: 'boolean' },
              beat: { type: 'string', enum: TOPICS.map(topic => topic.beat) },
            }, required: ['headline', 'beat', 'is_breaking', 'published_at', 'source_name', 'source_url'],
          } },
        }, required: ['stories'],
      },
    });
    const isBreaking = story => story.is_breaking === true;
    const regularBeats = new Set(runTopics.map(topic => topic.beat));
    const candidates = (Array.isArray(result?.stories) ? result.stories.slice(0, 12) : []).flatMap(story => {
      const topic = TOPICS.find(t => t.beat === story?.beat);
      if (!topic) return [];
      if (isBreaking(story) ? !(Date.parse(story.published_at) >= Date.parse(priorityCutoff)) : !regularBeats.has(topic.beat)) return [];
      return [{ topic, story }];
    });
    candidates.sort((a, b) => Number(isBreaking(b.story)) - Number(isBreaking(a.story)) || Date.parse(b.story.published_at) - Date.parse(a.story.published_at));
    const cappedStories = candidates.filter(({ story }) => story.headline?.length >= 10);

    // ── Deduplicate and publish ───────────────────────────────────────────────
    let created = 0;
    let skipped = 0;
    let normalCreated = 0;

    for (let idx = 0; idx < cappedStories.length; idx++) {
      const { topic, story } = cappedStories[idx];
      if (!story.headline || story.headline.length < 10) { skipped++; continue; }

      const parsedPublishedAt = new Date(story.published_at);
      if (!story.source_name || !/^https:\/\//i.test(story.source_url || '') || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(story.published_at || '')) { skipped++; continue; }
      if (Number.isNaN(parsedPublishedAt.getTime()) || parsedPublishedAt < new Date(cutoffISO) || parsedPublishedAt > now) { skipped++; continue; }
      const publishedAt = parsedPublishedAt.toISOString();

      const storyDate = new Date(publishedAt).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
      const yesterdayStr = new Date(now.getTime() - 86400000).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
      if (storyDate !== todayStr && storyDate !== yesterdayStr) { skipped++; continue; }

      const slug = slugify(story.headline);
      const fp = fingerprintHeadline(story.headline);
      const key = sourceKey(story.source_url);
      const isTopStory = isBreaking(story) && parsedPublishedAt >= new Date(priorityCutoff);
      const duplicate = bySource.get(key) || recentItems.find(item => item.slug === slug || fingerprintHeadline(item.headline || '') === fp);
      if (isTopStory && duplicate?.id && !duplicate.is_top_story) {
        await base44.asServiceRole.entities.IntelligenceItem.update(duplicate.id, { is_top_story: true });
        duplicate.is_top_story = true;
      }
      if (!slug || duplicate || existingSlugs.has(slug) || existingFingerprints.has(fp) || (!isTopStory && normalCreated >= 6)) { skipped++; continue; }

      const sentiment = ['positive', 'negative', 'neutral'].includes(story.sentiment)
        ? story.sentiment : 'neutral';

      // Overnight stories belong to the opening feed; keep the original time as provenance.
      const feedTimestamp = overnight && storyDate !== todayStr ? now.toISOString() : publishedAt;
      const publishedDate = new Date(feedTimestamp).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

      const item = await base44.asServiceRole.entities.IntelligenceItem.create({
        headline:       story.headline,
        category:       topic.category,
        beat:           topic.beat,
        sentiment,
        impact:         story.impact || '',
        desk_view:      story.desk_view || '',
        what_to_watch:  story.what_to_watch || '',
        slug,
        published_at:   feedTimestamp,
        published_date: publishedDate,
        is_top_story:   isTopStory,
        source_name:    story.source_name,
        source_url:     story.source_url,
        source_published_at: publishedAt,
        verified_at:    now.toISOString(),
        verification_status: 'verified',
        batch_id:       `news_scan_${now.toISOString()}`,
      });

      existingSlugs.add(slug);
      existingFingerprints.add(fp);
      bySource.set(key, item);
      if (!isTopStory) normalCreated++;
      created++;
    }

    // ── Prune items older than 7 days ─────────────────────────────────────────
    const pruneRes = await base44.asServiceRole.entities.IntelligenceItem.deleteMany({
      published_date: { $lt: cutoffDate }
    });
    const pruned = pruneRes?.deleted ?? 0;

    return Response.json({
      ok: true,
      created,
      skipped,
      pruned,
      topics_scanned: runTopics.map(t => t.name),
      ran_at: now.toISOString(),
    });
  } catch (error) {
    console.error('Intelligence scan failed:', error);
    return Response.json({ ok: false, error: 'Unable to process the request.' }, { status: 500 });
  }
}