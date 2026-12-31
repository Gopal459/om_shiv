import { describe, it, expect } from 'bun:test';
import { apiClient, setAuthToken, clearAuthToken, getBaseUrl } from '../src/api/client';
import { ENDPOINTS } from '../src/api/endpoints';

describe('API Client Configuration', () => {
  it('defines required live endpoints according to FastAPI routes', () => {
    expect(ENDPOINTS.AUTH.LOGIN_SEND_OTP).toBe('/auth/login/send-otp');
    expect(ENDPOINTS.AUTH.REGISTER_SEND_OTP).toBe('/auth/register/send-otp');
    expect(ENDPOINTS.AUTH.VERIFY_OTP).toBe('/auth/verify-otp');
    expect(ENDPOINTS.AUTH.ME).toBe('/auth/me');
    expect(ENDPOINTS.EXAMS.LIST).toBe('/exams');
    expect(ENDPOINTS.EXAMS.CATEGORIES).toBe('/exam-categories');
    expect(ENDPOINTS.EXAMS.TYPES).toBe('/exam-types');
    expect(ENDPOINTS.EXAMS.QUESTIONS).toBe('/exams/:id/questions');
    expect(ENDPOINTS.ATTEMPTS.SUBMIT).toBe('/attempts/:examId/submit');
    expect(ENDPOINTS.ATTEMPTS.RESULT).toBe('/attempts/:examId/result');
    expect(ENDPOINTS.STUDENT.AUTOSAVE).toBe('/student/exams/:examId/autosave');
    expect(ENDPOINTS.STUDENT.PERFORMANCE).toBe('/dashboard/student-performance');
    expect(ENDPOINTS.DAILY_QUIZ.TODAY).toBe('/daily-quiz/today');
    expect(ENDPOINTS.DAILY_QUIZ.HISTORY).toBe('/daily-quiz/history');
    expect(ENDPOINTS.CURRENT_AFFAIRS.LIST).toBe('/current-affairs');
    expect(ENDPOINTS.PREVIOUS_PAPERS.LIST).toBe('/previous-papers');
    expect(ENDPOINTS.PLANS.LIST).toBe('/plans');
    expect(ENDPOINTS.CONTACT.SUBMIT).toBe('/contact');
  });

  it('attaches Authorization header when token is set and clears it', () => {
    setAuthToken('sample-jwt-token-xyz');
    expect(apiClient.defaults.headers.common['Authorization']).toBe('Bearer sample-jwt-token-xyz');
    clearAuthToken();
    expect(apiClient.defaults.headers.common['Authorization']).toBeUndefined();
  });

  it('has base URL pointing to FastAPI api/v1', () => {
    expect(getBaseUrl()).toContain('/api/v1');
  });
});

