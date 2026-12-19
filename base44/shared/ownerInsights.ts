import { secrets } from 'base44:runtime';

export function canReadOwnerInsights(user) {
  if (user?.role !== 'admin') return false;
  const ownerId = secrets.get('OWNER_USER_ID')?.trim();
  return Boolean(ownerId && user.id === ownerId);
}

export async function readOwnerInsights(base44) {
  const { NewsletterSubscriber, NewsletterSubscription, NewsletterEdition, ResearchNote } = base44.entities;
  const now = new Date();
  const since = new Date(now.getTime() - 30 * 86400000);
  const publishedRecently = { status: 'published', publish_date: { $gte: since.toISOString().slice(0, 10), $lte: now.toISOString().slice(0, 10) } };
  const [activeFreeSubscriptions, activePaidSubscriptions, publishedEditions, publishedResearchNotes] = await Promise.all([
    NewsletterSubscriber.count({ status: 'active' }),
    NewsletterSubscription.count({ status: { $in: ['active', 'cancelling'] }, current_period_end: { $gt: now.toISOString() } }),
    NewsletterEdition.count(publishedRecently),
    ResearchNote.count(publishedRecently),
  ]);
  return { asOf: now.toISOString(), activeFreeSubscriptions, activePaidSubscriptions, publishedEditionsLast30Days: publishedEditions, publishedResearchNotesLast30Days: publishedResearchNotes };
}