import { describe, it, expect, beforeEach } from 'bun:test';
import { useExamStore } from '../src/store/useExamStore';
import { parseNotificationPayload } from '../src/services/NotificationService';
import { ENDPOINTS } from '../src/api/endpoints';
import { parseMathSegments } from '../src/components/MathRenderer';

describe('Fixes Verification Test Suite', () => {
  beforeEach(() => {
    useExamStore.getState().resetExam();
  });

  it('verifies ENDPOINTS.STUDENT.AUTOSAVE includes :examId parameter', () => {
    expect(ENDPOINTS.STUDENT.AUTOSAVE).toBe('/student/exams/:examId/autosave');
  });

  it('verifies markForReview toggles marked status back to answered or not_answered', () => {
    const mockQuestions = [
      { id: 'q1', text: 'Question 1', options: [{ id: 'opt1', text: 'Option A' }] },
    ];
    useExamStore.getState().initExam('test-1', 'Exam', null, mockQuestions, 1000);

    // Initial status: not_answered
    expect(useExamStore.getState().status['q1']).toBe('not_answered');

    // First click: marked
    useExamStore.getState().markForReview('q1');
    expect(useExamStore.getState().status['q1']).toBe('marked');

    // Second click: unmark -> reverts to not_answered
    useExamStore.getState().markForReview('q1');
    expect(useExamStore.getState().status['q1']).toBe('not_answered');

    // If answered then marked then unmarked -> reverts to answered
    useExamStore.getState().answerQuestion('q1', 'opt1');
    expect(useExamStore.getState().status['q1']).toBe('answered');

    useExamStore.getState().markForReview('q1');
    expect(useExamStore.getState().status['q1']).toBe('marked');

    useExamStore.getState().markForReview('q1');
    expect(useExamStore.getState().status['q1']).toBe('answered');
  });

  it('verifies parseNotificationPayload targets existing navigation routes', () => {
    const quizRoute = parseNotificationPayload({ type: 'daily_quiz' });
    expect(quizRoute.screen).toBe('QuizTab');

    const caRoute = parseNotificationPayload({ type: 'current_affairs', id: 'ca-1' });
    expect(caRoute.screen).toBe('CurrentAffairsDetail');

    const tsRoute = parseNotificationPayload({ type: 'test_series', id: '123', title: 'RPSC 2025' });
    expect(tsRoute.screen).toBe('ExamDetail');
    expect(tsRoute.params?.examId).toBe('123');
  });

  it('verifies parseMathSegments supports \\[ ... \\] display math delimiters', () => {
    const input = 'Evaluate the integral: \\[ \\int_0^1 x^2 dx \\]';
    const segments = parseMathSegments(input);
    expect(segments.length).toBe(2);
    expect(segments[0].type).toBe('text');
    expect(segments[1].type).toBe('math');
    expect(segments[1].content).toBe('\\int_0^1 x^2 dx');
  });
});

