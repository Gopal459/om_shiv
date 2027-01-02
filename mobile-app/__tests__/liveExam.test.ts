import { describe, it, expect } from 'bun:test';
import {
  getOptionLabel,
  calculateScoreSummary,
  buildWaitingRoomSummary,
} from '../src/components/Exam/examEngine';

describe('Live CBT Exam Engine', () => {
  it('converts option index 0, 1, 2, 3 to A, B, C, D labels', () => {
    expect(getOptionLabel(0)).toBe('A');
    expect(getOptionLabel(1)).toBe('B');
    expect(getOptionLabel(2)).toBe('C');
    expect(getOptionLabel(3)).toBe('D');
  });

  it('calculates score summary for submission preview', () => {
    const summary = calculateScoreSummary(100, 75, 5, 20);
    expect(summary.attempted).toBe(75);
    expect(summary.marked).toBe(5);
    expect(summary.unattempted).toBe(20);
    expect(summary.totalQuestions).toBe(100);
  });

  it('builds WaitingRoom summary matching web portal paper code, marks, and candidate roll number', () => {
    const summary = buildWaitingRoomSummary({
      examId: 56,
      meta: {
        title: 'Sports, Awards & Rajasthan Personalities',
        duration_minutes: 15,
        total_marks: 1,
        negative_marks: 0.33,
      },
      questions: [{ id: 1, marks: 1 }],
      user: { full_name: 'gopal ram saini', phone: '9876544602' },
      year: 2026,
    });

    expect(summary.paperCode).toBe('JPN-EXAM-56');
    expect(summary.durationMinutes).toBe(15);
    expect(summary.questionsCount).toBe(1);
    expect(summary.totalMarks).toBe(1);
    expect(summary.marksPerCorrect).toBe('1.00');
    expect(summary.negativeMarks).toBe(0.33);
    expect(summary.candidateName).toBe('gopal ram saini');
    expect(summary.candidateRollNo).toBe('JPN-2026-4602-EX56');
  });
});


