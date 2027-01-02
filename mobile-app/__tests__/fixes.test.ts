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
    const leadTarget = parseNotificationPayload({
      target_screen: 'LeadDetail',
      lead_id: 'OB-2027-000012',
    });
    expect(leadTarget).toEqual({
      name: 'LeadDetail',
      params: { leadId: 'OB-2027-000012' },
    });

    const propTarget = parseNotificationPayload({
      target_screen: 'PropertyForm',
      property_id: '123',
    });
    expect(propTarget).toEqual({
      name: 'PropertyForm',
      params: { propertyId: 123, mode: 'edit' },
    });

    const fallbackTarget = parseNotificationPayload({ type: 'system_notice' });
    expect(fallbackTarget).toEqual({ name: 'Notifications' });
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

