import { selectNewsletterPhoto } from './newsletterPhotography.ts';

const SUBJECTS = [
  [/\b(Hormuz)\b/i, 'Strait of Hormuz', 'Strait of Hormuz'],
  [/\bOPEC\b/i, 'OPEC', 'OPEC headquarters'],
  [/\b(Bank of England|BoE)\b/i, 'Bank of England', 'Bank of England Threadneedle Street building'],
  [/\b(European Central Bank|ECB)\b/i, 'European Central Bank', 'European Central Bank Frankfurt building'],
  [/\b(Federal Reserve|FOMC|Fed)\b/i, 'Federal Reserve', 'Federal Reserve Eccles building'],
  [/\bBank of Japan\b/i, 'Bank of Japan', 'Bank of Japan Tokyo building'],
  [/\b(People.s Bank of China|PBOC)\b/i, 'People Bank China', 'People Bank China headquarters Beijing'],
  [/\b(oil refinery|crude oil|oil supply)\b/i, 'oil refinery', 'oil refinery petroleum'],
  [/\b(liquefied natural gas|LNG)\b/i, 'LNG', 'LNG terminal'],
  [/\bNvidia\b/i, 'Nvidia', 'Nvidia headquarters building'],
  [/\b(TSMC|Taiwan Semiconductor)\b/i, 'TSMC', 'TSMC factory building'],
  [/\b(Boeing)\b/i, 'Boeing', 'Boeing factory aircraft'],
  [/\b(UK budget|British budget|Rachel Reeves|HM Treasury)\b/i, 'HM Treasury', 'HM Treasury London building'],
  [/\b(French budget|French fiscal|France.*budget)\b/i, 'Palais Bourbon', 'Palais Bourbon National Assembly Paris'],
];

export async function withIntelligencePhoto(base44, item, analysis) {
  if (!item.is_top_story || analysis.photo || analysis.photo_selection_version === 1) return analysis;
  const body = `${item.impact || ''} ${item.desk_view || ''}`;
  const options = (Array.isArray(analysis.cover_options) ? analysis.cover_options : []).slice(0, 2).map(option => ({
    image_query: option?.image_query, image_subject: option?.image_subject, headline: item.headline, body,
  }));
  const subject = SUBJECTS.find(([pattern]) => pattern.test(item.headline || '')) || SUBJECTS.find(([pattern]) => pattern.test(body));
  if (subject) options.push({ headline: `${item.headline} ${subject[1]}`, image_subject: subject[1], image_query: subject[2] });
  const photo = await selectNewsletterPhoto(base44, options).catch(error => {
    console.warn('Intelligence cover unavailable:', error);
    return null;
  });
  return { ...analysis, photo, photo_selection_version: 1, photo_checked_at: new Date().toISOString() };
}