import { describe, it, expect } from 'bun:test';
import {
  normalizeBestRank,
  parseNumericRank,
  formatDisplayPhone,
  formatScoreNumber,
  filterAttemptedExams,
  filterLeaderboardItems,
  getTopThreePodium,
  DASHBOARD_QUICK_SHORTCUTS,
  DASHBOARD_EXAM_SHORTCUTS,
  AttemptedExamCard,
  ExamLeaderboardItem,
} from '../src/components/Dashboard/dashboardHelpers';

const SAMPLE_ATTEMPTS: AttemptedExamCard[] = [
  {
    attempt_id: 101,
    exam_id: 56,
    exam_title: 'Sports, Awards & Rajasthan Personalities',
    category_name: 'Rajasthan Exams',
    exam_type: 'Daily Quiz',
    date: '18 Nov 2026',
    duration: '15 Mins',
    time_taken_seconds: 643,
    time_taken_str: '10m 43s',
    time_saved_str: '4m 17s',
    score: 0,
    total_marks: 1,
    percentage: 0,
    correct_count: 0,
    incorrect_count: 0,
    skipped_count: 1,
    accuracy: 0,
    rank: '1',
    total_students: '1',
    top_pct_badge: '✓ Top 50%',
    percentile: 50,
    status: 'Completed',
  },
  {
    attempt_id: 102,
    exam_id: 8,
    exam_title: 'RPSC 1st Grade Full Mock Test 01',
    category_name: 'RPSC',
    exam_type: 'Mock Test',
    date: '17 Nov 2026',
    duration: '3 Hours',
    time_taken_seconds: 5400,
    time_taken_str: '90m',
    time_saved_str: '90m',
    score: 142.5,
    total_marks: 200,
    percentage: 71.3,
    correct_count: 75,
    incorrect_count: 10,
    skipped_count: 15,
    accuracy: 88,
    rank: '12',
    total_students: '450',
    top_pct_badge: '✓ Top 5%',
    percentile: 97.3,
    status: 'Completed',
  },
];

const SAMPLE_LEADERBOARD: ExamLeaderboardItem[] = [
  { rank: 1, name: 'Anjali Sharma', city: 'Jaipur', score: 190, total_marks: 200, percentage: 95, accuracy: 96, time_taken_str: '45m', is_current_user: false },
  { rank: 2, name: 'Vikram Rathore', city: 'Jodhpur', score: 182, total_marks: 200, percentage: 91, accuracy: 93, time_taken_str: '48m', is_current_user: false },
  { rank: 3, name: 'Manisha Meena', city: 'Kota', score: 175, total_marks: 200, percentage: 87.5, accuracy: 90, time_taken_str: '50m', is_current_user: false },
  { rank: 12, name: 'Gopal Ram Saini (You)', city: 'Jaipur', score: 142.5, total_marks: 200, percentage: 71.3, accuracy: 88, time_taken_str: '90m', is_current_user: true },
];

describe('Student Dashboard Helpers', () => {
  it('normalizes best rank without double # and parses numeric rank safely', () => {
    expect(normalizeBestRank('#1')).toBe('#1');
    expect(normalizeBestRank('1')).toBe('#1');
    expect(normalizeBestRank('##12')).toBe('#12');
    expect(normalizeBestRank(null)).toBe('-');
    expect(parseNumericRank('#1,245')).toBe(1245);
  });

  it('formats Indian phone numbers and score decimals cleanly', () => {
    expect(formatDisplayPhone('7742544802')).toBe('+91 7742544802');
    expect(formatDisplayPhone('+91 7742544802')).toBe('+91 7742544802');
    expect(formatDisplayPhone('917742544802')).toBe('+91 7742544802');
    expect(formatScoreNumber(142.5)).toBe('142.5');
    expect(formatScoreNumber(0)).toBe('0');
  });

  it('filters attempted exams into All, Full Mocks, and Quizzes & Sectional matching web dashboard', () => {
    expect(filterAttemptedExams(SAMPLE_ATTEMPTS, 'all').length).toBe(2);
    expect(filterAttemptedExams(SAMPLE_ATTEMPTS, 'mock').map((a) => a.attempt_id)).toEqual([102]);
    expect(filterAttemptedExams(SAMPLE_ATTEMPTS, 'quiz').map((a) => a.attempt_id)).toEqual([101]);
  });

  it('builds Top 3 podium and filters leaderboard by tab and search query', () => {
    const podium = getTopThreePodium(SAMPLE_LEADERBOARD);
    expect(podium.rank1?.name).toBe('Anjali Sharma');
    expect(podium.rank2?.name).toBe('Vikram Rathore');
    expect(podium.rank3?.name).toBe('Manisha Meena');

    const top10 = filterLeaderboardItems(SAMPLE_LEADERBOARD, 'top10', '', 12);
    // Includes top 3 + current user row
    expect(top10.length).toBe(4);

    const searchKota = filterLeaderboardItems(SAMPLE_LEADERBOARD, 'all', 'kota', 12);
    expect(searchKota.length).toBe(1);
    expect(searchKota[0].name).toBe('Manisha Meena');

    expect(DASHBOARD_QUICK_SHORTCUTS.length).toBe(6);
    expect(DASHBOARD_EXAM_SHORTCUTS.length).toBe(7);
  });
});

