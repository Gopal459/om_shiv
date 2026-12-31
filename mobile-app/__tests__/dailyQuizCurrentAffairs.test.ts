import { describe, it, expect } from 'bun:test';
import {
  formatQuizDate,
  parseDateBadge,
  formatDailyTopicQuizCard,
  resolveTailwindBadgeColors,
} from '../src/components/DailyQuiz/quizHelpers';
import {
  filterArticlesByCategory,
  formatCurrentAffairsCard,
} from '../src/components/CurrentAffairs/affairsHelpers';

describe('Daily Quiz and Current Affairs Helpers', () => {
  it('parses date into day and short month for quiz history badge', () => {
    const badge = parseDateBadge('2025-08-12');
    expect(badge.day).toBe('12');
    expect(badge.month).toBe('Aug');
    expect(formatQuizDate('2025-08-12')).toBe('12 Aug');
  });

  it('filters current affairs articles by category', () => {
    const articles = [
      { id: '1', title: 'Rajasthan Budget', category: 'rajasthan' },
      { id: '2', title: 'National Education Policy', category: 'national' },
      { id: '3', title: 'G20 Summit', category: 'international' },
    ];

    expect(filterArticlesByCategory(articles, 'latest').length).toBe(3);
    expect(filterArticlesByCategory(articles, 'all').length).toBe(3);
    expect(filterArticlesByCategory(articles, 'rajasthan').length).toBe(1);
    expect(filterArticlesByCategory(articles, 'national').length).toBe(1);
  });

  it('formats DailyTopicQuizCard matching web card & screenshot design', () => {
    const formatted = formatDailyTopicQuizCard({
      id: 101,
      title: 'General Knowledge & Static GK Marathon',
      hindi_title: 'सामान्य ज्ञान व स्टैटिक जीके मैराथन',
      category: 'static-gk',
      category_label: 'Static GK',
      category_color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      topics: ['प्रमुख बांध व नदियां'],
      quiz_date: '28 Oct 2026',
      questions_count: 20,
      duration_minutes: 20,
      total_marks: 20,
      is_today: false,
      status: 'free',
    });

    expect(formatted.title).toBe('General Knowledge & Static GK Marathon');
    expect(formatted.categoryLabel).toBe('Static GK');
    expect(formatted.categoryColors.text).toBe('#047857');
    expect(formatted.isLive).toBe(false);
    expect(formatted.statusLabel).toBe('FREE');
    expect(formatted.topicLabel).toBe('#प्रमुख बांध व नदियां');
    expect(formatted.dateLabel).toBe('28 Oct 2026');
    expect(formatted.questionsLabel).toBe('20 Qs');
    expect(formatted.durationLabel).toBe('20 Mins');
    expect(formatted.marksLabel).toBe('20 Marks');
    expect(formatted.ctaLabel).toBe('Start Quiz');
  });

  it('formats LIVE DailyTopicQuizCard in Hindi and resolves Tailwind badge colors', () => {
    const formatted = formatDailyTopicQuizCard(
      {
        id: 102,
        title: 'Rajasthan Polity Live',
        hindi_title: 'राजस्थान राजव्यवस्था लाइव',
        category: 'polity',
        category_color: 'bg-purple-50 text-purple-700 border-purple-200',
        is_today: true,
        questions_count: 15,
        duration_minutes: 10,
        total_marks: 15,
      },
      true
    );

    expect(formatted.title).toBe('राजस्थान राजव्यवस्था लाइव');
    expect(formatted.isLive).toBe(true);
    expect(formatted.statusLabel).toBe('लाइव');
    expect(formatted.questionsLabel).toBe('15 प्रश्न');
    expect(formatted.durationLabel).toBe('10 मिनट');
    expect(formatted.marksLabel).toBe('15 अंक');
    expect(formatted.ctaLabel).toBe('क्विज़ शुरू करें');
    expect(resolveTailwindBadgeColors('bg-purple-50 text-purple-700').bg).toBe('#FAF5FF');
  });

  it('formats CurrentAffairsCard matching web CurrentAffairsSection design', () => {
    const enCard = formatCurrentAffairsCard(
      {
        id: 1,
        title: 'राजस्थान बजट 2026 मुख्य बिंदु',
        english_title: 'Rajasthan Budget 2026 Key Highlights',
        category: 'rajasthan',
        tag: 'Rajasthan',
        tag_color: 'bg-orange-50 text-orange-700 border-orange-200',
        date: '28 Oct 2026',
        read_time: '4 Min Read',
        thumbnail: '/uploads/budget.jpg',
        summary: '<p>राजस्थान सरकार ने नई योजनाएं घोषित कीं।</p>',
        english_summary: '<p>Rajasthan government announced major welfare schemes.</p>',
        target_exams: ['RPSC RAS', 'REET', 'CET', 'Patwari'],
        pdf_url: '/uploads/budget.pdf',
      },
      false
    );

    expect(enCard.title).toBe('Rajasthan Budget 2026 Key Highlights');
    expect(enCard.summary).toBe('Rajasthan government announced major welfare schemes.');
    expect(enCard.categoryLabel).toBe('Rajasthan');
    expect(enCard.tagColors.bg).toBe('#FFF7ED');
    expect(enCard.dateLabel).toBe('28 Oct 2026');
    expect(enCard.readTimeLabel).toBe('4 Min Read');
    expect(enCard.targetExams).toEqual(['RPSC RAS', 'REET']);
    expect(enCard.extraExamsCount).toBe(2);
    expect(enCard.mcqsLabel).toBe('MCQs Included');
    expect(enCard.readMoreLabel).toBe('Read Article');

    const hiCard = formatCurrentAffairsCard(
      {
        id: 1,
        title: 'राजस्थान बजट 2026 मुख्य बिंदु',
        english_title: 'Rajasthan Budget 2026 Key Highlights',
        category: 'rajasthan',
        tag: 'Rajasthan',
        read_time: '4 Min Read',
        summary: '<p>राजस्थान सरकार ने नई योजनाएं घोषित कीं।</p>',
      },
      true
    );

    expect(hiCard.title).toBe('राजस्थान बजट 2026 मुख्य बिंदु');
    expect(hiCard.categoryLabel).toBe('राजस्थान');
    expect(hiCard.readTimeLabel).toBe('4 मिनट पठन');
    expect(hiCard.mcqsLabel).toBe('MCQs शामिल');
    expect(hiCard.readMoreLabel).toBe('लेख पढ़ें');
    expect(hiCard.targetExams).toEqual(['All Exams']);
  });
});


