import { resolveTailwindBadgeColors, BadgeColorTokens } from '../DailyQuiz/quizHelpers';

export const filterArticlesByCategory = (
  articles: any[],
  category: string
): any[] => {
  if (!Array.isArray(articles)) return [];
  if (!category || category === 'latest' || category === 'all') {
    return articles.filter(Boolean);
  }
  return articles.filter((a) => {
    if (!a || typeof a !== 'object') return false;
    const cat = String(a.category || '').toLowerCase();
    const target = category.toLowerCase();
    if (target === 'economy') return cat === 'economy' || cat.includes('bank');
    if (target === 'science-tech') return cat === 'science-tech' || cat.includes('science') || cat.includes('tech');
    if (target === 'international') return cat === 'international' || cat.includes('global');
    return cat === target;
  });
};

const CATEGORY_HINDI_MAP: Record<string, string> = {
  national: 'राष्ट्रीय',
  rajasthan: 'राजस्थान',
  economy: 'अर्थव्यवस्था',
  'science-tech': 'विज्ञान एवं तकनीक',
  'science & tech': 'विज्ञान एवं तकनीक',
  international: 'अंतर्राष्ट्रीय',
  sports: 'खेलकूद',
  appointments: 'नियुक्तियां',
  schemes: 'योजनाएं',
};

const stripTags = (input?: string | null): string => {
  if (!input) return '';
  return String(input)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\*\*/g, '')
    .replace(/==/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};

export interface CurrentAffairsCardRaw {
  id: string | number;
  slug?: string | null;
  title: string;
  english_title?: string | null;
  englishTitle?: string | null;
  category?: string | null;
  tag?: string | null;
  tag_color?: string | null;
  tagColor?: string | null;
  date?: string | null;
  published_date?: string | null;
  day_and_time?: string | null;
  read_time?: string | null;
  readTime?: string | null;
  thumbnail?: string | null;
  hero_image?: string | null;
  image_url?: string | null;
  summary?: string | null;
  english_summary?: string | null;
  englishSummary?: string | null;
  target_exams?: string[] | null;
  targetExams?: string[] | null;
  pdf_url?: string | null;
  pdfUrl?: string | null;
}

export interface FormattedCurrentAffairsCard {
  title: string;
  summary: string;
  categoryLabel: string;
  tagColors: BadgeColorTokens;
  dateLabel: string;
  readTimeLabel: string;
  targetExams: string[];
  extraExamsCount: number;
  mcqsLabel: string;
  readMoreLabel: string;
  thumbnailPath: string | null;
  pdfUrl: string | null;
}

export const formatCurrentAffairsCard = (
  article: CurrentAffairsCardRaw,
  isHindi = false
): FormattedCurrentAffairsCard => {
  const safeArticle = article && typeof article === 'object' ? article : ({} as CurrentAffairsCardRaw);
  const englishTitle = safeArticle.english_title || safeArticle.englishTitle || '';
  const title = String(
    (isHindi ? safeArticle.title : englishTitle || safeArticle.title) || 'Current Affairs'
  );

  const rawSummary = isHindi
    ? safeArticle.summary || safeArticle.english_summary || safeArticle.englishSummary
    : safeArticle.english_summary || safeArticle.englishSummary || safeArticle.summary;
  const summary = stripTags(rawSummary);

  const rawCat = String(safeArticle.category || 'general').trim();
  const baseTag = String(
    safeArticle.tag ||
      (rawCat ? rawCat.charAt(0).toUpperCase() + rawCat.slice(1).replace(/-/g, ' ') : 'General')
  );
  const categoryLabel = isHindi
    ? CATEGORY_HINDI_MAP[baseTag.toLowerCase()] ||
      CATEGORY_HINDI_MAP[rawCat.toLowerCase()] ||
      baseTag
    : baseTag;

  const tagColors = resolveTailwindBadgeColors(
    typeof safeArticle.tag_color === 'string'
      ? safeArticle.tag_color
      : typeof safeArticle.tagColor === 'string'
      ? safeArticle.tagColor
      : undefined,
    'blue'
  );

  const dateLabel = String(
    safeArticle.date ||
      safeArticle.published_date ||
      safeArticle.day_and_time ||
      (isHindi ? 'आज' : 'Today')
  );

  const rawReadTime = String(safeArticle.read_time || safeArticle.readTime || '3 Min Read');
  const readTimeLabel = isHindi
    ? rawReadTime.replace(/Min Read/i, 'मिनट पठन').replace(/Mins/i, 'मिनट')
    : rawReadTime;

  const candidateExams =
    Array.isArray(safeArticle.target_exams) && safeArticle.target_exams.length > 0
      ? safeArticle.target_exams
      : Array.isArray(safeArticle.targetExams) && safeArticle.targetExams.length > 0
      ? safeArticle.targetExams
      : ['All Exams'];

  const rawExams = candidateExams
    .map((ex: any) =>
      typeof ex === 'string' ? ex.trim() : ex && typeof ex === 'object' ? String(ex.name || ex.label || '').trim() : String(ex || '').trim()
    )
    .filter(Boolean);

  return {
    title,
    summary,
    categoryLabel,
    tagColors,
    dateLabel,
    readTimeLabel,
    targetExams: rawExams.slice(0, 2),
    extraExamsCount: Math.max(0, rawExams.length - 2),
    mcqsLabel: isHindi ? 'MCQs शामिल' : 'MCQs Included',
    readMoreLabel: isHindi ? 'लेख पढ़ें' : 'Read Article',
    thumbnailPath: safeArticle.thumbnail || safeArticle.hero_image || safeArticle.image_url || null,
    pdfUrl: safeArticle.pdf_url || safeArticle.pdfUrl || null,
  };
};


