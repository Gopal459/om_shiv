import { describe, it, expect } from 'bun:test';
import {
  formatTestDuration,
  getExamFilterScope,
  formatTestSeriesPackageMeta,
  resolveSeriesBadgeImage,
  filterTestSeriesPackages,
  computeTestSeriesCatalogStats,
  extractChildTestsFromSeriesResponse,
  resolveExamTypeSectionContent,
} from '../src/components/Exams/examHelpers';

describe('Exams and Test Series Helpers', () => {
  it('formats exam duration into readable hours or minutes', () => {
    expect(formatTestDuration(180)).toBe('3 Hours');
    expect(formatTestDuration(150)).toBe('2.5 Hours');
    expect(formatTestDuration(60)).toBe('1 Hour');
    expect(formatTestDuration(45)).toBe('45 Mins');
  });

  it('determines correct filter scope from segment tab index', () => {
    expect(getExamFilterScope(0)).toBe('rajasthan');
    expect(getExamFilterScope(1)).toBe('all_india');
  });

  it('formats TestSeriesPackageCard metadata matching web card layout', () => {
    const formatted = formatTestSeriesPackageMeta({
      id: 12,
      title: 'High Court LDC Test Series',
      title_hi: 'हाई कोर्ट एलडीसी टेस्ट सीरीज़',
      img: '/uploads/ldc.jpg',
      badge: '/uploads/ldc-badge.png',
      mock_tests: 1,
      subject_tests: 3,
      total_tests: '4 Tests',
      lang: 'Bilingual',
      price: '₹299',
      old_price: '₹599',
      discount: '50% OFF',
    });

    expect(formatted.title).toBe('High Court LDC Test Series');
    expect(formatted.bannerImage).toBe('/uploads/ldc.jpg');
    expect(formatted.badgeImage).toBe('/uploads/ldc-badge.png');
    expect(formatted.mockTestsLabel).toBe('Mock Tests 1');
    expect(formatted.subjectTestsLabel).toBe('Subject Tests 3');
    expect(formatted.totalTestsLabel).toBe('4 Tests');
    expect(formatted.langLabel).toBe('Bilingual');
    expect(formatted.price).toBe('₹299');
    expect(formatted.oldPrice).toBe('₹599');
    expect(formatted.discount).toBe('50% OFF');
    expect(formatted.ctaLabel).toBe('View Test Series');
  });

  it('applies Hindi labels and safe image/count fallbacks when fields are missing', () => {
    const formatted = formatTestSeriesPackageMeta(
      {
        id: 13,
        title: 'RPSC RAS Test Series',
        title_hi: 'आरपीएससी आरएएस टेस्ट सीरीज़',
        mock_tests: 5,
        subject_tests: 10,
      },
      true
    );

    expect(formatted.title).toBe('आरपीएससी आरएएस टेस्ट सीरीज़');
    expect(formatted.bannerImage).toBe('/images/test-card-rpsc.png');
    expect(formatted.badgeImage).toBe('/images/badge-rpsc.png');
    expect(formatted.mockTestsLabel).toBe('मॉक टेस्ट 5');
    expect(formatted.subjectTestsLabel).toBe('विषयवार टेस्ट 10');
    expect(formatted.totalTestsLabel).toBe('15 टेस्ट');
    expect(formatted.langLabel).toBe('द्विभाषी');
    expect(formatted.price).toBe('निःशुल्क');
    expect(formatted.oldPrice).toBeNull();
    expect(formatted.discount).toBeNull();
    expect(formatted.ctaLabel).toBe('टेस्ट सीरीज़ देखें');
  });

  it('resolves non-image text badge tags to category emblem images', () => {
    expect(resolveSeriesBadgeImage('Popular Series', 'rssb')).toBe('/images/badge-rssb.png');
    expect(resolveSeriesBadgeImage('Exam Preparation', 'cet')).toBe('/images/badge-cet.png');
    expect(resolveSeriesBadgeImage('/uploads/custom-badge.png', 'rpsc')).toBe('/uploads/custom-badge.png');
  });

  it('filters test series packages by plan and search and computes live stats', () => {
    const list = [
      { id: 1, title: 'High Court LDC Test Series', price: '₹299', student_class: 'Pro', mock_tests: 1, subject_tests: 3 },
      { id: 2, title: 'RPSC Free Practice Series', price: 'Free', student_class: 'Free', mock_tests: 2, subject_tests: 4 },
    ];

    expect(filterTestSeriesPackages(list, { planFilter: 'free' }).map((i) => i.id)).toEqual([2]);
    expect(filterTestSeriesPackages(list, { planFilter: 'paid' }).map((i) => i.id)).toEqual([1]);
    expect(filterTestSeriesPackages(list, { search: 'ldc' }).map((i) => i.id)).toEqual([1]);

    const stats = computeTestSeriesCatalogStats(list);
    expect(stats).toEqual({
      totalSeries: 2,
      totalMockTests: 3,
      totalSubjectTests: 7,
      freeCount: 1,
      paidCount: 1,
    });
  });

  it('extracts and classifies real child_exams from /test-series list & detail responses matching backend rules', () => {
    const apiListResponse = [
      {
        id: 10,
        title: 'RPSC 1st Grade Test Series',
        price: '₹299',
        student_class: 'Pro',
        lang: 'Bilingual',
        child_exams: [
          {
            id: 101,
            title: 'RPSC 1st Grade Full Mock Test 01',
            title_hi: 'आरपीएससी 1st ग्रेड फुल मॉक टेस्ट 01',
            exam_type: 'Mock Test',
            duration_minutes: 180,
            questions_count: 150,
            is_free: false,
          },
          {
            id: 102,
            title: 'RPSC Geography & Natural Resources',
            exam_type: 'Chapter Test',
            duration_minutes: 60,
            questions_count: 50,
            is_free: true,
          },
          {
            id: 103,
            title: 'Rajasthan History Paper',
            exam_type: 'Subject Test',
            duration_minutes: 45,
            questions_count: 0,
          },
        ],
      },
    ];

    const { mockTests, subjectTests } = extractChildTestsFromSeriesResponse(apiListResponse, false);
    expect(mockTests.map((t) => t.id)).toEqual([101]);
    expect(subjectTests.map((t) => t.id)).toEqual([102, 103]);
    expect(mockTests[0].total_questions).toBe(150);
    expect(subjectTests[0].is_free).toBe(true);
    expect(subjectTests[1].total_questions).toBe(0);

    const hiRes = extractChildTestsFromSeriesResponse(apiListResponse[0], true);
    expect(hiRes.mockTests[0].title).toBe('आरपीएससी 1st ग्रेड फुल मॉक टेस्ट 01');
  });

  it('prefers live API HTML content for ExamType tabs and falls back to website-matched structured content when null', () => {
    const fromApi = resolveExamTypeSectionContent(
      'syllabus',
      'Rajasthan Patwari',
      '<p>Custom DB Syllabus Content</p>'
    );
    expect(fromApi.source).toBe('api');
    expect(fromApi.apiText).toBe('Custom DB Syllabus Content');

    const fallbackSyllabus = resolveExamTypeSectionContent('syllabus', 'Rajasthan Patwari', null);
    expect(fallbackSyllabus.source).toBe('default');
    expect(fallbackSyllabus.syllabusPapers.length).toBe(2);
    expect(fallbackSyllabus.syllabusPapers[0].bullets.length).toBeGreaterThan(0);

    const fallbackPattern = resolveExamTypeSectionContent('pattern', 'Rajasthan Patwari', '');
    expect(fallbackPattern.patternRows.length).toBe(2);

    const fallbackDates = resolveExamTypeSectionContent('dates', 'Rajasthan Patwari', undefined);
    expect(fallbackDates.importantDates.length).toBe(5);

    const fallbackPrep = resolveExamTypeSectionContent('prep', 'Rajasthan Patwari', null);
    expect(fallbackPrep.prepTips.length).toBe(4);

    const fallbackFaqs = resolveExamTypeSectionContent('faqs', 'Rajasthan Patwari', null);
    expect(fallbackFaqs.faqs.length).toBe(3);
  });
});


