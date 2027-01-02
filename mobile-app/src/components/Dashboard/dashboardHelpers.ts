export interface StudentProfile {
  user_id?: number | null;
  full_name: string;
  phone?: string | null;
  email?: string | null;
  avatar?: string | null;
  target_exam?: string;
  student_class?: string;
  plan_badge?: string;
  is_premium?: boolean;
  total_completed_tests?: number;
  avg_score_pct?: number;
  total_time_spent_str?: string;
  best_rank?: string | number | null;
}

export interface AttemptedExamCard {
  attempt_id: number;
  exam_id: number;
  exam_title: string;
  exam_title_hi?: string | null;
  category_name: string;
  exam_type: string;
  date: string;
  duration: string;
  time_taken_seconds: number;
  time_taken_str: string;
  time_saved_str: string;
  score: number;
  total_marks: number;
  percentage: number;
  correct_count: number;
  incorrect_count: number;
  skipped_count: number;
  accuracy: number;
  rank: string;
  total_students: string;
  top_pct_badge: string;
  percentile: number;
  status: string;
  reattempt_url?: string;
}

export interface ExamLeaderboardItem {
  rank: number;
  user_id?: number | null;
  name: string;
  avatar?: string | null;
  city?: string;
  score: number;
  total_marks: number;
  percentage: number;
  accuracy: number;
  time_taken_str: string;
  is_current_user: boolean;
  badge?: string | null;
}

export interface StudentPerformanceDashboardResponse {
  is_authenticated: boolean;
  has_attempts: boolean;
  user_profile: StudentProfile;
  attempted_exams: AttemptedExamCard[];
  leaderboard?: ExamLeaderboardItem[];
  active_test?: {
    attempt_id: number;
    exam_id: number;
    title: string;
    date: string;
    duration: string;
    total_questions: number;
    category_name: string;
  };
}

export type AttemptFilterType = 'all' | 'mock' | 'quiz';
export type LeaderboardFilterTab = 'all' | 'top10' | 'around_me';

export interface DashboardQuickShortcut {
  id: string;
  label: string;
  route: string;
  params?: Record<string, any>;
  tab?: string;
  accent: string;
  bg: string;
}

export const DASHBOARD_QUICK_SHORTCUTS: DashboardQuickShortcut[] = [
  { id: 'report', label: 'Analysis', route: 'ExamDetailedReport', accent: '#D7191F', bg: '#FEF2F2' },
  { id: 'test-series', label: 'Test Series', route: 'TestSeriesCatalog', accent: '#7C3AED', bg: '#F5F3FF' },
  { id: 'pyq', label: 'PYQ Papers', route: 'PreviousPapers', accent: '#0284C7', bg: '#F0F9FF' },
  { id: 'daily-quiz', label: 'Daily Quiz', route: 'MainTabs', params: { screen: 'QuizTab' }, accent: '#D97706', bg: '#FFFBEB' },
  { id: 'current-affairs', label: 'Current Affairs', route: 'MainTabs', params: { screen: 'CurrentAffairsTab' }, accent: '#059669', bg: '#ECFDF5' },
  { id: 'bookmarks', label: 'Bookmarks', route: 'Bookmarks', accent: '#E11D48', bg: '#FFF1F2' },
];

export const DASHBOARD_EXAM_SHORTCUTS = [
  { name: 'RPSC', slug: 'rpsc', badge: '/images/badge-rpsc.png' },
  { name: 'RSSB', slug: 'rssb', badge: '/images/badge-rssb.png' },
  { name: 'CET', slug: 'cet', badge: '/images/badge-cet.png' },
  { name: 'Patwari', slug: 'patwari', badge: '/images/badge-patwari.png' },
  { name: 'VDO', slug: 'vdo', badge: '/images/badge-vdo.png' },
  { name: 'Police', slug: 'police', badge: '/images/badge-police.png' },
  { name: 'REET', slug: 'reet', badge: '/images/badge-reet.png' },
];

export const normalizeBestRank = (rank?: string | number | null): string => {
  if (rank === null || rank === undefined) return '-';
  const raw = String(rank).trim();
  if (!raw || raw === '-') return '-';
  const stripped = raw.replace(/^#+/, '').trim();
  return stripped ? `#${stripped}` : '-';
};

export const parseNumericRank = (rank?: string | number | null): number => {
  const cleaned = String(rank ?? '1').replace(/[^0-9]/g, '');
  const parsed = parseInt(cleaned, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
};

export const formatDisplayPhone = (phone?: string | null): string => {
  if (!phone) return '';
  const trimmed = String(phone).trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('+')) return trimmed;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) return `+91 ${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2)}`;
  }
  return trimmed;
};

export const formatScoreNumber = (val?: number | null): string => {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
};

export const filterAttemptedExams = (
  attempts: AttemptedExamCard[],
  filter: AttemptFilterType,
): AttemptedExamCard[] => {
  if (!Array.isArray(attempts)) return [];
  if (filter === 'all') return attempts;
  return attempts.filter((att) => {
    const typeLower = `${att.exam_type || ''} ${att.exam_title || ''}`.toLowerCase();
    if (filter === 'mock') {
      return typeLower.includes('mock') || typeLower.includes('full');
    }
    return (
      typeLower.includes('quiz') ||
      typeLower.includes('daily') ||
      typeLower.includes('sectional') ||
      typeLower.includes('subject') ||
      typeLower.includes('chapter')
    );
  });
};

export const filterLeaderboardItems = (
  items: ExamLeaderboardItem[],
  tab: LeaderboardFilterTab,
  searchQuery: string,
  userRank: number,
): ExamLeaderboardItem[] => {
  let list = Array.isArray(items) ? [...items].sort((a, b) => a.rank - b.rank) : [];

  if (tab === 'top10') {
    list = list.filter((item) => item.rank <= 10 || item.is_current_user);
  } else if (tab === 'around_me') {
    const minRank = Math.max(1, userRank - 3);
    const maxRank = userRank + 3;
    list = list.filter(
      (item) => (item.rank >= minRank && item.rank <= maxRank) || item.rank <= 3 || item.is_current_user,
    );
  }

  const q = (searchQuery || '').trim().toLowerCase();
  if (q) {
    list = list.filter(
      (item) =>
        (item.name || '').toLowerCase().includes(q) ||
        (item.city || '').toLowerCase().includes(q) ||
        String(item.rank) === q,
    );
  }

  return list;
};

export const getTopThreePodium = (items: ExamLeaderboardItem[]) => {
  const sorted = Array.isArray(items) ? [...items].sort((a, b) => a.rank - b.rank) : [];
  return {
    rank1: sorted.find((i) => i.rank === 1) || sorted[0] || null,
    rank2: sorted.find((i) => i.rank === 2) || sorted[1] || null,
    rank3: sorted.find((i) => i.rank === 3) || sorted[2] || null,
  };
};

