export interface TargetExamOption {
  value: string;
  label: string;
}

export const DEFAULT_TARGET_EXAM_OPTIONS: TargetExamOption[] = [
  { value: 'All Classes', label: 'All Rajasthan Exams (General)' },
  { value: 'RPSC', label: 'RPSC (RAS, Grade 1, Grade 2)' },
  { value: 'RSSB', label: 'RSSB (Patwari, VDO, Junior Accountant)' },
  { value: 'CET', label: 'CET (Graduation & 12th Level)' },
  { value: 'Police', label: 'Rajasthan Police (Constable / SI)' },
  { value: 'REET', label: 'REET (Level 1 & Level 2)' },
];

export const validateEmail = (email: string): boolean => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email.trim());
};

export const sanitizeIndianPhone = (input: string): string => {
  let raw = (input || '').replace(/\D/g, '');
  if (raw.startsWith('91') && raw.length > 10) {
    raw = raw.slice(2);
  }
  return raw.slice(0, 10);
};

export const validatePhone = (phone: string): boolean => {
  const clean = phone.replace(/\D/g, '');
  if (clean.startsWith('91') && clean.length === 12) {
    return true;
  }
  return clean.length === 10;
};

export const validateOtp = (otp: string): boolean => {
  return /^\d{6}$/.test(otp.trim());
};

export interface AuthFormInput {
  full_name: string;
  email: string;
  phone: string;
  student_class: string;
}

export const validateAuthDetails = (
  mode: 'login' | 'signup',
  form: AuthFormInput,
): { valid: boolean; error?: string; field?: keyof AuthFormInput } => {
  if (!form.email || !validateEmail(form.email)) {
    return {
      valid: false,
      field: 'email',
      error: 'Please enter a valid email address (e.g. name@gmail.com)',
    };
  }

  if (mode === 'signup') {
    if (!form.full_name || !form.full_name.trim()) {
      return {
        valid: false,
        field: 'full_name',
        error: 'Please enter your full name',
      };
    }

    const cleanPhone = sanitizeIndianPhone(form.phone);
    if (cleanPhone.length !== 10) {
      return {
        valid: false,
        field: 'phone',
        error: 'Please enter a valid 10-digit mobile number',
      };
    }

    if (!form.student_class || !form.student_class.trim()) {
      return {
        valid: false,
        field: 'student_class',
        error: 'Please select your Target Exam / Stream',
      };
    }
  }

  return { valid: true };
};

export const buildLoginOtpPayload = (email: string) => ({
  email: email.trim().toLowerCase(),
});

export const buildSignupOtpPayload = (form: AuthFormInput) => ({
  email: form.email.trim().toLowerCase(),
  full_name: form.full_name.trim(),
  phone: sanitizeIndianPhone(form.phone),
  student_class: (form.student_class || 'All Classes').trim() || 'All Classes',
  city: 'Jaipur',
  state: 'Rajasthan',
  exam_date: '2026-12-31',
  father_name: 'Parent / Guardian',
});

export const buildVerifyOtpPayload = (email: string, otp: string) => ({
  email: email.trim().toLowerCase(),
  otp: otp.replace(/\D/g, '').slice(0, 6),
});

export const extractAuthErrorMessage = (err: any, fallback: string): string => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (typeof first === 'string') return first;
    if (first?.msg) return String(first.msg);
  }
  if (typeof err?.message === 'string' && err.message.trim() && !err.message.includes('status code')) {
    return err.message;
  }
  return fallback;
};

export const extractGoogleSessionFromDeepLink = (
  url: string,
): { sessionId: string | null; error: string | null } => {
  if (!url || typeof url !== 'string' || !url.startsWith('propira://auth/google')) {
    return { sessionId: null, error: null };
  }
  const queryStart = url.indexOf('?');
  if (queryStart === -1) {
    return { sessionId: null, error: null };
  }
  try {
    const queryString = url.slice(queryStart + 1);
    const getParam = (name: string): string | null => {
      const match = queryString.match(new RegExp(`(?:^|&)${name}=([^&]*)`));
      return match ? decodeURIComponent(match[1].replace(/\+/g, ' ')) : null;
    };
    return {
      sessionId: getParam('session'),
      error: getParam('error'),
    };
  } catch {
    return { sessionId: null, error: null };
  }
};
