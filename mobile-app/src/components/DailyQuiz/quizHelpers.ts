export interface DateBadge {
  day: string;
  month: string;
}

export const parseDateBadge = (dateStr: string): DateBadge => {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  try {
    const parts = String(dateStr || '').split('-');
    if (parts.length >= 3) {
      const dayNum = parseInt(parts[2], 10);
      const monthIdx = parseInt(parts[1], 10) - 1;
      if (!isNaN(dayNum) && dayNum > 0 && !isNaN(monthIdx) && monthIdx >= 0 && monthIdx < 12) {
        return { day: String(dayNum), month: months[monthIdx] || 'Aug' };
      }
    }
  } catch {
    // Fallback
  }

  return { day: '12', month: 'Aug' };
};

export const formatQuizDate = (dateStr: string): string => {
  const b = parseDateBadge(dateStr);
  return `${b.day} ${b.month}`;
};

export interface BadgeColorTokens {
  bg: string;
  text: string;
  border: string;
}

const TAILWIND_BADGE_MAP: Record<string, BadgeColorTokens> = {
  emerald: { bg: '#ECFDF5', text: '#047857', border: '#A7F3D0' },
  teal: { bg: '#F0FDFA', text: '#0F766E', border: '#99F6E4' },
  green: { bg: '#F0FDF4', text: '#15803D', border: '#BBF7D0' },
  blue: { bg: '#FEF2F2', text: '#B51419', border: '#FECACA' },
  sky: { bg: '#F0F9FF', text: '#0369A1', border: '#BAE6FD' },
  cyan: { bg: '#ECFEFF', text: '#0E7490', border: '#A5F3FC' },
  indigo: { bg: '#EEF2FF', text: '#4338CA', border: '#C7D2FE' },
  purple: { bg: '#FAF5FF', text: '#7E22CE', border: '#E9D5FF' },
  violet: { bg: '#F5F3FF', text: '#6D28D9', border: '#DDD6FE' },
  amber: { bg: '#FFFBEB', text: '#92400E', border: '#FDE68A' },
  yellow: { bg: '#FEFCE8', text: '#A16207', border: '#FEF08A' },
  orange: { bg: '#FFF7ED', text: '#C2410C', border: '#FED7AA' },
  rose: { bg: '#FFF1F2', text: '#BE123C', border: '#FECDD3' },
  red: { bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA' },
  pink: { bg: '#FDF2F8', text: '#BE185D', border: '#FBCFE8' },
  slate: { bg: '#F7F7F8', text: '#334155', border: '#CBD5E1' },
};

export const resolveTailwindBadgeColors = (
  classStr?: string | null,
  fallback: keyof typeof TAILWIND_BADGE_MAP = 'amber'
): BadgeColorTokens => {
  if (classStr) {
    const lower = classStr.toLowerCase();
    for (const key of Object.keys(TAILWIND_BADGE_MAP)) {
      if (lower.includes(key)) {
        return TAILWIND_BADGE_MAP[key];
      }
    }
  }
  return TAILWIND_BADGE_MAP[fallback] || TAILWIND_BADGE_MAP.amber;
};

export interface DailyTopicQuizRaw {
  id: number | string;
  exam_id?: number | string | null;
  title: string;
  hindi_title?: string | null;
  category?: string | null;
  category_label?: string | null;
  category_color?: string | null;
  quiz_date?: string | null;
  date?: string | null;
  day_text?: string | null;
  is_today?: boolean | null;
  status?: string | null;
  topics?: string[] | null;
  questions_count?: number | null;
  duration_minutes?: number | null;
  total_marks?: number | null;
}

export interface FormattedDailyTopicQuiz {
  title: string;
  categoryLabel: string;
  categoryColors: BadgeColorTokens;
  isLive: boolean;
  statusLabel: string;
  topicLabel: string;
  dateLabel: string | null;
  questionsLabel: string;
  durationLabel: string;
  marksLabel: string;
  ctaLabel: string;
}

export const formatDailyTopicQuizCard = (
  quiz: DailyTopicQuizRaw,
  isHindi = false
): FormattedDailyTopicQuiz => {
  const title = isHindi && quiz.hindi_title ? quiz.hindi_title : quiz.title;
  const categoryLabel =
    quiz.category_label ||
    (quiz.category ? quiz.category.toUpperCase().replace(/-/g, ' ') : 'General');

  const isLive = Boolean(quiz.is_today || quiz.status === 'live');
  const statusLabel = isLive
    ? isHindi
      ? 'लाइव'
      : 'LIVE'
    : isHindi
    ? 'निःशुल्क'
    : 'FREE';

  const topicLabel =
    Array.isArray(quiz.topics) && quiz.topics.length > 0 && quiz.topics[0]
      ? `#${quiz.topics[0]}`
      : quiz.category || 'General';

  const dateLabel = quiz.quiz_date || quiz.date || null;

  const qCount = quiz.questions_count || 15;
  const mins = quiz.duration_minutes || 15;
  const marks = quiz.total_marks ?? qCount;
  const formattedMarks = Number.isInteger(marks) ? String(marks) : String(marks);

  return {
    title,
    categoryLabel,
    categoryColors: resolveTailwindBadgeColors(quiz.category_color, 'emerald'),
    isLive,
    statusLabel,
    topicLabel,
    dateLabel,
    questionsLabel: `${qCount} ${isHindi ? 'प्रश्न' : 'Qs'}`,
    durationLabel: `${mins} ${isHindi ? 'मिनट' : 'Mins'}`,
    marksLabel: `${formattedMarks} ${isHindi ? 'अंक' : 'Marks'}`,
    ctaLabel: isHindi ? 'क्विज़ शुरू करें' : 'Start Quiz',
  };
};


