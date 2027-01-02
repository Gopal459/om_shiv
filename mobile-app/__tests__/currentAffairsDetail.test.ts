import { describe, it, expect } from 'bun:test';
import {
  stripHtml,
  formatKeyExamPoint,
  formatArticleSection,
  formatPracticeMcq,
} from '../src/components/CurrentAffairs/detailHelpers';
import {
  filterArticlesByCategory,
  formatCurrentAffairsCard,
} from '../src/components/CurrentAffairs/affairsHelpers';

describe('Current Affairs Detail & Crash Prevention Helpers', () => {
  it('safely strips HTML and handles non-string objects without throwing raw.replace TypeError', () => {
    expect(stripHtml('<p>Hello <b>World</b></p>')).toBe('Hello **World**');
    expect(stripHtml('<mark>Highlight</mark> & <u>Underline</u>')).toBe('==Highlight== & <u>Underline</u>');
    expect(stripHtml(null)).toBe('');
    expect(stripHtml(undefined)).toBe('');
    expect(stripHtml(42)).toBe('42');
    expect(stripHtml({ label: 'Exam', value: 'RPSC RAS' })).toBe('RPSC RAS');
    expect(stripHtml({ text: '<p>Clean Point</p>' })).toBe('Clean Point');
    expect(stripHtml({})).toBe('');
  });

  it('formats backend {label, value} key_exam_points objects and plain strings cleanly', () => {
    const pt1 = formatKeyExamPoint({ label: 'Launch Date', value: '<b>01 Dec 2026</b>' }, false);
    expect(pt1).toEqual({ label: 'Launch Date', value: '**01 Dec 2026**' });

    const pt2 = formatKeyExamPoint(
      {
        label_hi: 'योजना',
        value_hi: 'राजस्थान शिक्षा मिशन',
        label_en: 'Scheme',
        value_en: 'Rajasthan Education Mission',
      },
      true,
    );
    expect(pt2).toEqual({ label: 'योजना', value: 'राजस्थान शिक्षा मिशन' });

    const ptStr = formatKeyExamPoint('Important constitutional amendment');
    expect(ptStr).toEqual({ label: '', value: 'Important constitutional amendment' });

    expect(formatKeyExamPoint(null)).toBeNull();
  });

  it('formats backend structured sections with paragraphs, bullets, and highlightBox', () => {
    const sec = formatArticleSection(
      {
        heading_en: '<h3>Overview</h3>',
        heading_hi: 'मुख्य अवलोकन',
        paragraphs_en: ['<p>First paragraph.</p>', 'Second paragraph.'],
        bullets_en: ['Bullet one', { text: 'Bullet two' }],
        highlightBox_en: 'Key takeaway box',
      },
      0,
      false,
    );

    expect(sec).toEqual({
      heading: 'Overview',
      badge: '',
      paragraphs: ['First paragraph.', 'Second paragraph.'],
      bullets: ['Bullet one', 'Bullet two'],
      highlightBox: { title: '', text: 'Key takeaway box' },
      table: null,
    });

    const secWithTable = formatArticleSection(
      {
        heading: 'Table Section',
        highlightBox: { title: 'Note', text: 'Important ==fact==' },
        table: {
          headers: ['Metric', 'Value'],
          rows: [['MoUs', '**16**']],
        },
      },
      1,
      false,
    );
    expect(secWithTable?.highlightBox).toEqual({ title: 'Note', text: 'Important ==fact==' });
    expect(secWithTable?.table).toEqual({
      headers: ['Metric', 'Value'],
      rows: [['MoUs', '**16**']],
    });

    expect(formatArticleSection(null)).toBeNull();
  });

  it('formats practice_mcqs safely including object options and localized fields', () => {
    const mcq = formatPracticeMcq(
      {
        question_hi: 'राजस्थान की राजधानी क्या है?',
        question_en: 'What is the capital of Rajasthan?',
        options_en: ['Jaipur', { text: 'Jodhpur' }, 'Kota', 'Udaipur'],
        correctIndex: 0,
        explanation_en: '<p>Jaipur is the capital.</p>',
      },
      false,
    );

    expect(mcq).toEqual({
      question: 'What is the capital of Rajasthan?',
      options: ['Jaipur', 'Jodhpur', 'Kota', 'Udaipur'],
      correctIndex: 0,
      explanation: 'Jaipur is the capital.',
    });

    expect(formatPracticeMcq(null)).toBeNull();
  });

  it('handles malformed card fields in formatCurrentAffairsCard and filterArticlesByCategory', () => {
    expect(filterArticlesByCategory(null as any, 'rajasthan')).toEqual([]);

    const card = formatCurrentAffairsCard(
      {
        id: 5,
        title: 'Test Title',
        read_time: 4 as any,
        target_exams: [{ name: 'RAS' } as any, 'CET'],
      },
      true,
    );

    expect(card.readTimeLabel).toBe('4');
    expect(card.targetExams).toEqual(['RAS', 'CET']);
  });
});

