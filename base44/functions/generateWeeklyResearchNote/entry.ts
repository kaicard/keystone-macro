import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { HOUSE_STYLE } from '../../shared/writingStyle.ts';
import { selectNewsletterPhoto } from '../../shared/newsletterPhotography.ts';

// Safety net: the model occasionally still emits bare numbered citation markers
// such as "[4]" or "[4, 9]". They have no reference list to point at, so strip
// them before the note is stored. Markdown links are left untouched.
const CITATION_MARKER = /[ \t]*\[\d+(?:\s*,\s*\d+)*\](?!\()/g;
const stripCitations = (text) => (typeof text === 'string' ? text.replace(CITATION_MARKER, '') : text);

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

    // Get current date info
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const publishDate = now.toISOString().split('T')[0];

    // Fetch existing notes to avoid duplication and get context on recent topics
    const existingNotes = await base44.asServiceRole.entities.ResearchNote.list('-publish_date', 5);
    const recentTitles = existingNotes.map(n => `- ${n.title} (${n.publish_date})`).join('\n');

    const prompt = `You are a senior macro research analyst at Keystone Macro. Today is ${dateStr}.

${HOUSE_STYLE}

Generate a new institutional-grade research note for publication. It must be on a DIFFERENT topic than these recent notes:
${recentTitles}

Choose a topic that is timely and relevant to current macro, markets, or investment strategy. Options include (but are not limited to):
- Central bank policy (Fed, ECB, BOE, BOJ)
- Specific equity sectors or themes
- FX dynamics
- Commodities
- Fixed income / credit
- Geopolitics and market impact
- Portfolio construction / risk management
- Behavioural finance
- Specific regional economies

The note must be rigorous, data-driven independent research. Search current primary and authoritative sources before writing. Every specific level, percentage, date, quotation, or catalyst must be supported by a direct source URL. If a claim cannot be verified, omit it.

Format:
- title: Sharp, specific (e.g. "ECB's June Decision: The Case for Staying on Hold")
- subtitle: One descriptive line expanding the angle
- category: One of: Macro, Equities, Fixed Income, Multi-Asset, Commodities, Wealth Strategy, Behavioural Finance, Risk Management, Trade Reviews
- tags: 4-6 relevant tags as array
- executive_summary: 2-3 sentences, institutional tone
- body: Full article in PROPER markdown. CRITICAL FORMATTING RULES:
    1. Each ## heading MUST be on its own line, followed by a blank line, then the body paragraph on the next line.
    2. Example of CORRECT format:
       ## The Power Wall and Capital Allocation

       Our analysis suggests that major hyperscalers...
    3. NEVER put the heading and body text on the same line. NEVER write "## Heading. Body text..."
    4. Use **bold** for key terms, include specific data/levels.
    5. Minimum 600 words. 4-6 substantive sections.
- key_risks: Key risks paragraph
- takeaway: Concise actionable takeaway (2-4 sentences)
- what_would_change_mind: What evidence would alter this view
- read_time_minutes: Estimated read time (integer, 5-12)
- cover_options: two possible covers, each with image_subject and image_query. Copy a distinct concrete subject from the title, subtitle or executive summary for each image_subject. Use a short Wikimedia Commons photo search for that subject as image_query. Prefer real locations, institutions or infrastructure central to the note. No generic finance imagery, URLs or invented photo titles.
- sources: 3-8 objects with title, publisher, url, and accessed_at. URLs must be direct HTTPS source pages, never search-result pages.

CRITICAL: NEVER write numbered citation markers such as [1], [4] or [4, 9] anywhere in the text. Sources belong only in the sources array.`;

    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt,
      add_context_from_internet: true,
      response_json_schema: {
        type: 'object',
        properties: {
          title:                 { type: 'string' },
          subtitle:              { type: 'string' },
          category:              { type: 'string' },
          tags:                  { type: 'array', items: { type: 'string' } },
          executive_summary:     { type: 'string' },
          body:                  { type: 'string' },
          key_risks:             { type: 'string' },
          takeaway:              { type: 'string' },
          what_would_change_mind:{ type: 'string' },
          read_time_minutes:     { type: 'number' },
          cover_options: { type: 'array', items: { type: 'object', properties: { image_subject: { type: 'string' }, image_query: { type: 'string' } } } },
          sources: { type: 'array', items: { type: 'object', properties: {
            title: { type: 'string' }, publisher: { type: 'string' }, url: { type: 'string' }, accessed_at: { type: 'string' }
          } } },
        }
      }
    });

    const title = result?.title || result?.response?.title || null;
    if (!title) {
      return Response.json({ error: 'LLM returned no usable title - skipping' }, { status: 500 });
    }

    // Generate slug from title
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .substring(0, 80);

    const VALID_CATEGORIES = ['Macro', 'Equities', 'Fixed Income', 'Multi-Asset', 'Commodities', 'Wealth Strategy', 'Behavioural Finance', 'Risk Management', 'Trade Reviews'];
    const category = VALID_CATEGORIES.includes(result.category) ? result.category : 'Macro';

    const proposals = (Array.isArray(result.cover_options) ? result.cover_options : []).slice(0, 2).map(option => ({
      image_query: option?.image_query, image_subject: option?.image_subject,
      headline: title, body: `${result.subtitle || ''} ${result.executive_summary || ''}`,
    }));
    const photo = await selectNewsletterPhoto(base44, proposals).catch(error => {
      console.warn('Research note cover unavailable:', error);
      return null;
    });
    const cover = photo && { id: photo.id, url: photo.url, title: photo.title, author: photo.author, license: photo.license, licenseUrl: photo.licenseUrl, sourceUrl: photo.sourceUrl, date: photo.date };
    const note = await base44.asServiceRole.entities.ResearchNote.create({
      title,
      slug,
      ...(cover ? { hero_image_url: cover.url, cover_photo: cover } : {}),
      subtitle:               result.subtitle,
      category,
      tags:                   result.tags,
      executive_summary:      stripCitations(result.executive_summary),
      body:                   stripCitations(result.body),
      key_risks:              stripCitations(result.key_risks),
      takeaway:               stripCitations(result.takeaway),
      what_would_change_mind: stripCitations(result.what_would_change_mind),
      read_time_minutes:      result.read_time_minutes,
      publish_date:           publishDate,
      status:                 'published',
      ai_assisted:            true,
      review_status:          'unreviewed',
      sources:                (result.sources || []).filter(s => /^https:\/\//i.test(s.url || '')),
      is_featured:            false,
      is_premium:             false,
    });

    return Response.json({ success: true, note_id: note.id, title, status: note.status, review_required: true });
  } catch (error) {
    console.error('Research generation failed:', error);
    return Response.json({ error: 'Unable to process the request.' }, { status: 500 });
  }
}