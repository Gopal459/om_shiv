import { describe, it, expect } from 'bun:test';
import { parseNotificationPayload, NOTIFICATION_CHANNELS } from '../src/services/NotificationService';
import { ENDPOINTS } from '../src/api/endpoints';

describe('Firebase Notification Service', () => {
  it('maps notification types to target navigation screens and params', () => {
    expect(parseNotificationPayload({ type: 'daily_quiz' })).toEqual({
      screen: 'QuizTab',
    });

    expect(parseNotificationPayload({ type: 'test_series', id: '123' })).toEqual({
      screen: 'ExamDetail',
      params: { examId: '123', title: 'Test Series' },
    });

    expect(parseNotificationPayload({ type: 'current_affairs', id: '456' })).toEqual({
      screen: 'CurrentAffairsDetail',
      params: { id: '456' },
    });

    expect(parseNotificationPayload({ type: 'current_affairs', id: '456', slug: 'raj-budget' })).toEqual({
      screen: 'CurrentAffairsDetail',
      params: { id: '456', slug: 'raj-budget' },
    });

    expect(parseNotificationPayload({ type: 'exam', id: '77', title: 'RPSC RAS Mock' })).toEqual({
      screen: 'WaitingRoom',
      params: { examId: '77', title: 'RPSC RAS Mock' },
    });

    expect(parseNotificationPayload({ type: 'result', id: '77' })).toEqual({
      screen: 'TestResult',
      params: { examId: '77' },
    });

    expect(parseNotificationPayload({ type: 'admit_card' })).toEqual({
      screen: 'AdmitCard',
    });

    expect(parseNotificationPayload({ type: 'previous_paper' })).toEqual({
      screen: 'PreviousPapers',
    });

    expect(ENDPOINTS.NOTIFICATIONS.REGISTER_TOKEN).toBe('/notifications/register-token');
    expect(ENDPOINTS.NOTIFICATIONS.FEED).toBe('/notifications/feed');
  });

  it('defines required Android notification channels matching spec', () => {
    expect(NOTIFICATION_CHANNELS.EXAMS.id).toBe('propira_exams');
    expect(NOTIFICATION_CHANNELS.DAILY.id).toBe('propira_daily');
  });
});

