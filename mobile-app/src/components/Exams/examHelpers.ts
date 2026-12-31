import { stripHtml } from '../../utils/html';

export const formatTestDuration = (minutes: number): string => {
  if (minutes >= 60) {
    const hours = minutes / 60;
    return hours === 1 ? '1 Hour' : `${hours} Hours`;
  }
  return `${minutes} Mins`;
};

export const getExamFilterScope = (index: number): 'rajasthan' | 'all_india' => {
  return index === 1 ? 'all_india' : 'rajasthan';
};

export interface TestSeriesPackageRaw {
  id: string | number;
  title: string;
  title_hi?: string | null;
  img?: string | null;
  image_url?: string | null;
  badge?: string | null;
  mock_tests?: number | null;
  subject_tests?: number | null;
  total_tests?: string | number | null;
  lang?: string | null;
  price?: string | null;
  old_price?: string | null;
  discount?: string | null;
  category_id?: number | null;
  category_name?: string | null;
  category_slug?: string | null;
  exam_type_id?: number | null;
  student_class?: string | null;
  description?: string | null;
  child_exams?: any[] | null;
}

const BUNDLED_CATEGORY_BADGES: Record<string, string> = {
  rpsc: '/images/badge-rpsc.png',
  rssb: '/images/badge-rssb.png',
  rsmssb: '/images/badge-rssb.png',
  cet: '/images/badge-cet.png',
  patwari: '/images/badge-patwari.png',
  police: '/images/badge-police.png',
  reet: '/images/badge-reet.png',
  vdo: '/images/badge-vdo.png',
  central: '/images/badge-all-india.png',
};

export const isImagePath = (val?: string | null): boolean => {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/images/') ||
    /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(trimmed)
  );
};

export const resolveSeriesBadgeImage = (
  badge?: string | null,
  categorySlug?: string | null
): string => {
  if (isImagePath(badge)) {
    return badge!.trim();
  }
  const slug = String(categorySlug || '').toLowerCase();
  for (const key of Object.keys(BUNDLED_CATEGORY_BADGES)) {
    if (slug.includes(key)) {
      return BUNDLED_CATEGORY_BADGES[key];
    }
  }
  return '/images/badge-rpsc.png';
};

export interface FormattedTestSeriesPackage {
  title: string;
  bannerImage: string;
  badgeImage: string;
  mockTests: number;
  subjectTests: number;
  mockTestsLabel: string;
  subjectTestsLabel: string;
  totalTestsLabel: string;
  langLabel: string;
  price: string;
  oldPrice: string | null;
  discount: string | null;
  ctaLabel: string;
}

export const formatTestSeriesPackageMeta = (
  item: TestSeriesPackageRaw,
  isHindi = false
): FormattedTestSeriesPackage => {
  const mockTests = Number(item.mock_tests ?? 0) || 0;
  const subjectTests = Number(item.subject_tests ?? 0) || 0;

  let totalTestsLabel: string;
  if (item.total_tests !== undefined && item.total_tests !== null && String(item.total_tests).trim() !== '') {
    const raw = String(item.total_tests).trim();
    const hasUnit = /test|टेस्ट/i.test(raw);
    totalTestsLabel = hasUnit ? raw : `${raw} ${isHindi ? 'टेस्ट' : 'Tests'}`;
  } else {
    const count = item.child_exams?.length || mockTests + subjectTests;
    totalTestsLabel = `${count} ${isHindi ? 'टेस्ट' : 'Tests'}`;
  }

  const rawLang = (item.lang || 'Bilingual').trim();
  const langLabel =
    isHindi && rawLang.toLowerCase() === 'bilingual' ? 'द्विभाषी' : rawLang;

  return {
    title: isHindi && item.title_hi ? item.title_hi : item.title,
    bannerImage: isImagePath(item.img)
      ? item.img!.trim()
      : isImagePath(item.image_url)
        ? item.image_url!.trim()
        : '/images/test-card-rpsc.png',
    badgeImage: resolveSeriesBadgeImage(item.badge, item.category_slug),
    mockTests,
    subjectTests,
    mockTestsLabel: `${isHindi ? 'मॉक टेस्ट' : 'Mock Tests'} ${mockTests}`,
    subjectTestsLabel: `${isHindi ? 'विषयवार टेस्ट' : 'Subject Tests'} ${subjectTests}`,
    totalTestsLabel,
    langLabel,
    price: item.price || (isHindi ? 'निःशुल्क' : 'Free'),
    oldPrice: item.old_price || null,
    discount: item.discount || null,
    ctaLabel: isHindi ? 'टेस्ट सीरीज़ देखें' : 'View Test Series',
  };
};

export type SeriesPlanFilter = 'all' | 'free' | 'paid';

export const isFreeTestSeries = (item: TestSeriesPackageRaw): boolean => {
  const priceLower = String(item.price || '').trim().toLowerCase();
  const clsLower = String(item.student_class || '').trim().toLowerCase();
  return priceLower === 'free' || priceLower === '₹0' || priceLower === '0' || clsLower === 'free';
};

export const filterTestSeriesPackages = <T extends TestSeriesPackageRaw>(
  list: T[],
  options: { planFilter?: SeriesPlanFilter; search?: string }
): T[] => {
  const planFilter = options.planFilter || 'all';
  const q = (options.search || '').trim().toLowerCase();

  return list.filter((item) => {
    if (planFilter === 'free' && !isFreeTestSeries(item)) return false;
    if (planFilter === 'paid' && isFreeTestSeries(item)) return false;

    if (q) {
      const hay = [
        item.title,
        item.title_hi,
        item.category_name,
        item.description,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    }
    return true;
  });
};

export interface TestSeriesCatalogStats {
  totalSeries: number;
  totalMockTests: number;
  totalSubjectTests: number;
  freeCount: number;
  paidCount: number;
}

export const computeTestSeriesCatalogStats = (
  list: TestSeriesPackageRaw[]
): TestSeriesCatalogStats => {
  let totalMockTests = 0;
  let totalSubjectTests = 0;
  let freeCount = 0;
  let paidCount = 0;

  for (const item of list) {
    totalMockTests += Number(item.mock_tests ?? 0) || 0;
    totalSubjectTests += Number(item.subject_tests ?? 0) || 0;
    if (isFreeTestSeries(item)) freeCount += 1;
    else paidCount += 1;
  }

  return {
    totalSeries: list.length,
    totalMockTests,
    totalSubjectTests,
    freeCount,
    paidCount,
  };
};

export interface ExtractedChildTest {
  id: string | number;
  title: string;
  pattern: string;
  total_questions: number;
  duration_minutes: number;
  is_free: boolean;
}

export interface ExtractedSeriesTestsResult {
  mockTests: ExtractedChildTest[];
  subjectTests: ExtractedChildTest[];
  heroBadge: string | null;
}

/**
 * Extracts and classifies child_exams from GET /test-series (array) or GET /test-series/:id (object)
 * using the exact same backend Mock vs Subject rule:
 * "mock" in exam_type.lower() || "mock" in title.lower() -> Mock Tests, else -> Subject Tests.
 */
export const extractChildTestsFromSeriesResponse = (
  raw: any,
  isHindi = false
): ExtractedSeriesTestsResult => {
  const seriesList: any[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const seenIds = new Set<string>();
  const mockTests: ExtractedChildTest[] = [];
  const subjectTests: ExtractedChildTest[] = [];
  let heroBadge: string | null = null;

  for (const series of seriesList) {
    if (!series || typeof series !== 'object') continue;
    if (!heroBadge) {
      const candidateBadge = series.badge || series.img || series.image_url || null;
      if (isImagePath(candidateBadge)) {
        heroBadge = candidateBadge;
      }
    }

    const seriesIsFree = isFreeTestSeries(series);
    const children: any[] = Array.isArray(series.child_exams) ? series.child_exams : [];
    for (const ce of children) {
      if (!ce || ce.id === undefined || ce.id === null) continue;
      const key = String(ce.id);
      if (seenIds.has(key)) continue;
      seenIds.add(key);

      const title = (isHindi && ce.title_hi ? ce.title_hi : ce.title) || ce.name || 'Test';
      const examTypeStr = String(ce.exam_type || '').trim();
      const isMock =
        examTypeStr.toLowerCase().includes('mock') ||
        String(ce.title || '').toLowerCase().includes('mock');

      const mapped: ExtractedChildTest = {
        id: ce.id,
        title,
        pattern: examTypeStr || series.lang || 'Bilingual',
        total_questions: Number(ce.questions_count ?? ce.total_questions ?? 0) || 0,
        duration_minutes: Number(ce.duration_minutes ?? 60) || 60,
        is_free: typeof ce.is_free === 'boolean' ? ce.is_free : seriesIsFree,
      };

      if (isMock) mockTests.push(mapped);
      else subjectTests.push(mapped);
    }
  }

  return { mockTests, subjectTests, heroBadge };
};

export type ExamTypeContentTab =
  | 'syllabus'
  | 'pattern'
  | 'eligibility'
  | 'dates'
  | 'prep'
  | 'faqs';

export interface ResolvedExamTypeSection {
  source: 'api' | 'default';
  apiText: string;
  syllabusIntro: string;
  syllabusPapers: Array<{ title: string; bullets: string[]; description?: string }>;
  patternIntro: string;
  patternRows: Array<{ paper: string; questions: string; marks: string; duration: string }>;
  eligibilityBlocks: Array<{ title: string; body: string }>;
  importantDates: Array<{ label: string; date: string; dotColor: string }>;
  prepTips: Array<{ title: string; desc: string }>;
  faqs: Array<{ question: string; answer: string }>;
}

/**
 * Mirrors website /category/[slug]/[typeSlug]/page.tsx:
 * Always prefers live API HTML content when present in DB, and otherwise
 * provides the exact same structured section content rendered on the website.
 */
export const resolveExamTypeSectionContent = (
  _tab: ExamTypeContentTab,
  examName: string,
  apiHtml?: string | null
): ResolvedExamTypeSection => {
  const cleanName = examName || 'This Exam';
  const apiText = stripHtml(apiHtml);

  return {
    source: apiText ? 'api' : 'default',
    apiText,
    syllabusIntro: `The official syllabus for ${cleanName} comprises both Paper I (General Studies & State Knowledge) and Paper II (Subject Specialty / Professional Knowledge).`,
    syllabusPapers: [
      {
        title: 'Paper 1: General Studies & Mental Ability',
        bullets: [
          'History, Art, Culture, Literature & Heritage of Rajasthan',
          'Indian Polity & Constitutional Governance',
          'General Science, Technology, and Current Affairs',
          'Logical Reasoning and Data Interpretation',
        ],
      },
      {
        title: 'Paper 2: Concerned Subject Discipline',
        bullets: [],
        description:
          'Graduate / Post-graduate level knowledge of the specific optional subject or core domain opted by the candidate as per official commission notifications.',
      },
    ],
    patternIntro: `The examination scheme for ${cleanName} carries 450 total marks across Paper 1 and Paper 2. Negative marking is applicable at 1/3rd mark deduction per wrong response.`,
    patternRows: [
      {
        paper: 'Paper I (General Studies)',
        questions: '75 Qs',
        marks: '150 Marks',
        duration: '1.5 Hrs',
      },
      {
        paper: 'Paper II (Subject Concerned)',
        questions: '150 Qs',
        marks: '300 Marks',
        duration: '3.0 Hrs',
      },
    ],
    eligibilityBlocks: [
      {
        title: '1. Educational Qualifications',
        body: 'Graduation / Post-graduation degree in the relevant discipline from a recognized University with required training / diploma as specified in official recruitment guidelines. Working knowledge of Hindi written in Devnagari Script and knowledge of Rajasthani culture.',
      },
      {
        title: '2. Age Limit & Relaxations',
        body: 'Minimum Age: 21 Years • Maximum Age: 40 Years. Age relaxation of 5 to 10 years is applicable for SC / ST / OBC / EWS / Women candidates as per state government reservation norms.',
      },
    ],
    importantDates: [
      { label: 'Official Notification Release', date: 'Upcoming (2026 Batch)', dotColor: '#B51419' },
      { label: 'Online Application Start', date: 'Announced Soon', dotColor: '#059669' },
      { label: 'Last Date to Apply', date: '30 Days from Notification', dotColor: '#E11D48' },
      { label: 'Admit Card Release', date: '10 Days before Exam', dotColor: '#D7191F' },
      { label: 'Exam Date', date: 'As per Commission Calendar', dotColor: '#7C3AED' },
    ],
    prepTips: [
      {
        title: '1. Master Official Syllabus',
        desc: 'Analyze topic-wise marks weightage and begin with high-scoring fundamental concepts.',
      },
      {
        title: '2. Standard Textbooks & Notes',
        desc: 'Rely on authenticated textbooks, state board NCERTs and concise revision notes.',
      },
      {
        title: '3. Timed Full-Length Mocks',
        desc: 'Attempt weekly mock tests on propira to build speed, accuracy, and negative-marking control.',
      },
      {
        title: '4. Previous Year Paper Cycles',
        desc: 'Solve at least 5 years of previous papers to understand question patterns and repeating themes.',
      },
    ],
    faqs: [
      {
        question: `Is there negative marking in ${cleanName}?`,
        answer:
          'Yes, 1/3rd of the marks prescribed for that question will be deducted for each incorrect answer in the objective type examination.',
      },
      {
        question: 'What is the language medium of the question papers?',
        answer:
          'All question papers are bilingual (Hindi and English), except for specific language literature papers which are in their respective language.',
      },
      {
        question: `Can final year students apply for ${cleanName}?`,
        answer:
          'Candidates appearing in the final year of the requisite educational qualification are usually eligible to apply, provided they submit proof of passing before the examination date.',
      },
    ],
  };
};


