import { describe, it, expect } from 'bun:test';
import {
  validateEmail,
  validatePhone,
  validateOtp,
  sanitizeIndianPhone,
  validateAuthDetails,
  buildLoginOtpPayload,
  buildSignupOtpPayload,
  buildVerifyOtpPayload,
  extractGoogleSessionFromDeepLink,
  DEFAULT_TARGET_EXAM_OPTIONS,
} from '../src/screens/auth/authValidation';
import { ENDPOINTS } from '../src/api/endpoints';

describe('Navigation and Auth Helpers', () => {
  it('validates email addresses correctly', () => {
    expect(validateEmail('student@propira.com')).toBe(true);
    expect(validateEmail('invalid-email')).toBe(false);
    expect(validateEmail('')).toBe(false);
  });

  it('validates 10-digit Indian phone numbers', () => {
    expect(validatePhone('9876543210')).toBe(true);
    expect(validatePhone('12345')).toBe(false);
    expect(validatePhone('+919876543210')).toBe(true);
  });

  it('validates 6-digit OTP tokens', () => {
    expect(validateOtp('123456')).toBe(true);
    expect(validateOtp('12345')).toBe(false);
    expect(validateOtp('abcdef')).toBe(false);
  });

  it('sanitizes Indian phone input and builds website-matched Login & Sign Up OTP payloads', () => {
    expect(sanitizeIndianPhone('+91 98765-43210')).toBe('9876543210');
    expect(sanitizeIndianPhone('919876543210')).toBe('9876543210');
    expect(sanitizeIndianPhone('987654321099')).toBe('9876543210');

    expect(
      validateAuthDetails('login', {
        full_name: '',
        email: '  Aspirant@Gmail.com ',
        phone: '',
        student_class: 'All Classes',
      }).valid,
    ).toBe(true);

    expect(
      validateAuthDetails('signup', {
        full_name: '',
        email: 'aspirant@gmail.com',
        phone: '9876543210',
        student_class: 'All Classes',
      }).field,
    ).toBe('full_name');

    expect(buildLoginOtpPayload('  Aspirant@Gmail.com ')).toEqual({
      email: 'aspirant@gmail.com',
    });

    expect(
      buildSignupOtpPayload({
        full_name: '  Gopal Saini ',
        email: 'Gopal@Gmail.com',
        phone: '+91 9876543210',
        student_class: 'RPSC',
      }),
    ).toEqual({
      email: 'gopal@gmail.com',
      full_name: 'Gopal Saini',
      phone: '9876543210',
      student_class: 'RPSC',
      city: 'Jaipur',
      state: 'Rajasthan',
      exam_date: '2026-12-31',
      father_name: 'Parent / Guardian',
    });

    expect(buildVerifyOtpPayload(' Gopal@Gmail.com ', '12a3456')).toEqual({
      email: 'gopal@gmail.com',
      otp: '123456',
    });
  });

  it('provides all 6 website Target Exam options and parses mobile Google OAuth deep links', () => {
    expect(DEFAULT_TARGET_EXAM_OPTIONS.length).toBe(6);
    expect(DEFAULT_TARGET_EXAM_OPTIONS[0]).toEqual({
      value: 'All Classes',
      label: 'All Rajasthan Exams (General)',
    });

    expect(ENDPOINTS.AUTH.GOOGLE_MOBILE_INIT).toBe('/auth/google/mobile-init');
    expect(ENDPOINTS.AUTH.GOOGLE_MOBILE_SESSION).toBe('/auth/google/mobile-session/:sessionId');

    expect(
      extractGoogleSessionFromDeepLink('propira://auth/google?session=abc123'),
    ).toEqual({ sessionId: 'abc123', error: null });

    expect(
      extractGoogleSessionFromDeepLink('propira://auth/google?error=access_denied'),
    ).toEqual({ sessionId: null, error: 'access_denied' });

    expect(extractGoogleSessionFromDeepLink('https://example.com')).toEqual({
      sessionId: null,
      error: null,
    });
  });
});
