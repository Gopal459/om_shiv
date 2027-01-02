import { describe, it, expect } from 'bun:test';
import {
  calculateAccuracy,
  calculateAccuracyFromCounts,
  formatRankDisplay,
  formatScoreNumber,
  getPerformancePercentage,
  parseSlashNumber,
  parseSubjectScores,
  resolveTestResultSummary,
} from '../src/components/Result/resultHelpers';

describe('Test Result Helpers', () => {
  it('calculates accuracy percentage accurately', () => {
    expect(calculateAccuracy(152, 200)).toBe('76%');
    expect(calculateAccuracy(50, 50)).toBe('100%');
    expect(calculateAccuracy(0, 100)).toBe('0%');
    // Edge cases
    expect(calculateAccuracy(NaN as any, 100)).toBe('0%');
    expect(calculateAccuracy(10, NaN as any)).toBe('0%');
    expect(calculateAccuracy(0, 0)).toBe('0%');
    expect(calculateAccuracy(-5, 100)).toBe('0%');
  });

  it('calculates ratio percentage for subject progress bars', () => {
    expect(getPerformancePercentage(42, 50)).toBe(84);
    expect(getPerformancePercentage(38, 50)).toBe(76);
    expect(getPerformancePercentage(16, 50)).toBe(32);
    // Edge cases
    expect(getPerformancePercentage(0, 1)).toBe(0);
    expect(getPerformancePercentage(NaN as any, 10)).toBe(0);
    expect(getPerformancePercentage(5, NaN as any)).toBe(0);
    expect(getPerformancePercentage(0, 0)).toBe(0);
  });

  it('parses numbers and slash strings safely with parseSlashNumber', () => {
    expect(parseSlashNumber(5)).toBe(5);
    expect(parseSlashNumber(0)).toBe(0);
    expect(parseSlashNumber('10')).toBe(10);
    expect(parseSlashNumber(' 0 ')).toBe(0);
    expect(parseSlashNumber('0 / 1', 'first')).toBe(0);
    expect(parseSlashNumber('0 / 1', 'second')).toBe(1);
    expect(parseSlashNumber('2.5 / 5.0', 'first')).toBe(2.5);
    expect(parseSlashNumber('2.5 / 5.0', 'second')).toBe(5.0);
    expect(parseSlashNumber(null)).toBeNull();
    expect(parseSlashNumber(undefined)).toBeNull();
    expect(parseSlashNumber('invalid')).toBeNull();
    expect(parseSlashNumber('')).toBeNull();
    expect(parseSlashNumber(NaN)).toBeNull();
  });

  it('parses backend subject performance structures without producing NaN', () => {
    // Real backend structure from GET /dashboard/student-performance
    const rajasthanEconomy = {
      subject: 'Rajasthan Economy',
      icon: '📘',
      barColor: 'bg-emerald-500',
      attempted: '0 / 1',
      correct: 0,
      score: '0.0 / 1.0',
      accuracy: 0,
    };
    const currentAffairs = {
      subject: 'Current Affairs',
      icon: '📘',
      barColor: 'bg-blue-500',
      attempted: '0 / 1',
      correct: 0,
      score: '0.0 / 1.0',
      accuracy: 0,
    };

    const parsed1 = parseSubjectScores(rajasthanEconomy);
    expect(parsed1.scored).toBe(0);
    expect(parsed1.total).toBe(1);
    expect(isNaN(parsed1.scored)).toBe(false);
    expect(isNaN(parsed1.total)).toBe(false);

    const parsed2 = parseSubjectScores(currentAffairs);
    expect(parsed2.scored).toBe(0);
    expect(parsed2.total).toBe(1);
    expect(isNaN(parsed2.scored)).toBe(false);
    expect(isNaN(parsed2.total)).toBe(false);

    // Multiple questions attempted & correct
    const history = {
      subject: 'History',
      attempted: '3 / 5',
      correct: 2,
      score: '4.0 / 10.0',
      accuracy: 67,
    };
    const parsed3 = parseSubjectScores(history);
    expect(parsed3.scored).toBe(2);
    expect(parsed3.total).toBe(5);

    // Purely numeric fields
    const geography = {
      subject: 'Geography',
      scored: 8,
      total: 10,
    };
    const parsed4 = parseSubjectScores(geography);
    expect(parsed4.scored).toBe(8);
    expect(parsed4.total).toBe(10);

    // Detailed report 14 / 15 case (never 14 / NaN)
    const rajGk = {
      subject: 'Rajasthan General Knowledge & Culture',
      attempted: '14 / 15',
      correct: 14,
      score: '13.7 / 15.0',
      accuracy: 93,
    };
    const parsedRajGk = parseSubjectScores(rajGk);
    expect(parsedRajGk.scored).toBe(14);
    expect(parsedRajGk.total).toBe(15);

    // Empty / null object fallback
    const parsedEmpty = parseSubjectScores(null);
    expect(parsedEmpty.scored).toBe(0);
    expect(parsedEmpty.total).toBe(1);
  });

  it('computes accuracy from correct/incorrect counts and normalizes score & rank', () => {
    expect(calculateAccuracyFromCounts(3, 0)).toBe('100%');
    expect(calculateAccuracyFromCounts(3, 2)).toBe('60%');
    expect(calculateAccuracyFromCounts(0, 0, 45)).toBe('45%');
    expect(calculateAccuracyFromCounts(0, 0)).toBe('0%');

    expect(formatScoreNumber(3.0)).toBe(3);
    expect(formatScoreNumber(13.666)).toBe(13.7);
    expect(formatScoreNumber('invalid')).toBe(0);

    expect(formatRankDisplay(1)).toBe('#1');
    expect(formatRankDisplay('#2', '50')).toBe('#2 / 50');
    expect(formatRankDisplay('95%ile')).toBe('95%ile');
    expect(formatRankDisplay('-')).toBe('-');
  });

  it('resolves real score, accuracy, and rank when /attempts/:id/result returns pending_declaration (0 / 20 bug fix)', () => {
    const resolved = resolveTestResultSummary({
      attemptResult: {
        status: 'pending_declaration',
        score: 0,
        total_marks: 20,
        correct_count: 0,
        incorrect_count: 0,
        rank: null,
      },
      dashboardPerf: {
        has_attempts: true,
        kpi_metrics: {
          your_score: 3.0,
          total_marks: 20.0,
          percentage: 15.0,
          correct_count: 3,
          incorrect_count: 0,
          rank: '1',
          total_students: '1',
          performance_badge: 'Keep Practicing!',
        },
        subject_performance: [
          {
            subject: 'Rajasthan GK',
            attempted: '3 / 20',
            correct: 3,
            score: '3.0 / 20.0',
            accuracy: 100,
          },
        ],
      },
    });

    expect(resolved).not.toBeNull();
    expect(resolved?.score).toBe(3);
    expect(resolved?.maxScore).toBe(20);
    expect(resolved?.accuracy).toBe('100%');
    expect(resolved?.rank).toBe('#1');
    expect(resolved?.title).toBe('Good Start!');
    expect(resolved?.subjects[0].scored).toBe(3);
    expect(resolved?.subjects[0].total).toBe(20);
  });

  it('recovers score from subject_performance if both attemptResult and kpi your_score report 0 despite correct answers', () => {
    const resolved = resolveTestResultSummary({
      attemptResult: null,
      dashboardPerf: {
        has_attempts: true,
        kpi_metrics: {
          your_score: 0,
          total_marks: 20,
          correct_count: 3,
          incorrect_count: 1,
          rank: '1',
          total_students: '12',
        },
        subject_performance: [
          {
            subject: 'Rajasthan GK',
            attempted: '4 / 20',
            correct: 3,
            score: '3.0 / 20.0',
          },
        ],
      },
    });

    expect(resolved?.score).toBe(3);
    expect(resolved?.maxScore).toBe(20);
    expect(resolved?.accuracy).toBe('75%');
    expect(resolved?.rank).toBe('#1 / 12');
  });
});
