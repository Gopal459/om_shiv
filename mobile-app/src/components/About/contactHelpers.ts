export interface ContactOption {
  value: string;
  labelEn: string;
  labelHi: string;
}

export const TARGET_EXAM_OPTIONS: ContactOption[] = [
  { value: 'RPSC RAS', labelEn: 'RPSC RAS', labelHi: 'RPSC RAS' },
  { value: 'RSSB CET', labelEn: 'RSSB CET (Graduation / 12th)', labelHi: 'RSSB CET (स्नातक / 12वीं)' },
  { value: 'REET Level 1 & 2', labelEn: 'REET Level 1 & 2', labelHi: 'REET लेवल 1 व 2' },
  { value: 'Rajasthan Patwari', labelEn: 'Rajasthan Patwari', labelHi: 'राजस्थान पटवारी' },
  { value: 'Rajasthan Police SI', labelEn: 'Rajasthan Police SI', labelHi: 'राजस्थान पुलिस SI' },
  { value: 'Other', labelEn: 'Other Exam', labelHi: 'अन्य परीक्षा (Other)' },
];

export const QUERY_TYPE_OPTIONS: ContactOption[] = [
  {
    value: 'Test Series Access',
    labelEn: 'Test Series Access / Unlock Issue',
    labelHi: 'टेस्ट सीरीज एक्सेस / अनलॉक समस्या',
  },
  {
    value: 'Payment & Billing',
    labelEn: 'Payment & Billing Query',
    labelHi: 'पेमेंट व बिलिंग संबंधी प्रश्न',
  },
  {
    value: 'Technical Issue',
    labelEn: 'App or CBT Test Technical Error',
    labelHi: 'ऐप या CBT टेस्ट में तकनीकी त्रुटि',
  },
  {
    value: 'Academic Question',
    labelEn: 'Question Paper / Answer Key Doubt',
    labelHi: 'प्रश्न पत्र या उत्तर कुंजी में संदेह',
  },
  {
    value: 'General Enquiry',
    labelEn: 'General Enquiry',
    labelHi: 'सामान्य पूछताछ',
  },
];

export interface ContactFormInput {
  name: string;
  mobile: string;
  email: string;
  exam: string;
  queryType: string;
  message: string;
}

export interface ContactApiPayload {
  name: string;
  mobile: string;
  email: string | null;
  exam: string;
  query_type: string;
  message: string;
}

export interface ContactValidationResult {
  valid: boolean;
  error?: string;
  payload?: ContactApiPayload;
}

/**
 * Validates contact form fields matching backend ContactMessageCreate schema:
 * - name (required, min 1)
 * - mobile (required, 10 digits or min 5 digits)
 * - email (optional; validated if provided)
 * - exam, query_type (optional)
 * - message (required, min 1)
 */
export const validateAndBuildContactPayload = (
  form: ContactFormInput,
  isHindi = false
): ContactValidationResult => {
  const name = form.name.trim();
  const digits = form.mobile.replace(/\D/g, '');
  const email = form.email.trim();
  const message = form.message.trim();

  if (!name || !digits || !message) {
    return {
      valid: false,
      error: isHindi
        ? 'कृपया अपना नाम, मोबाइल नंबर और संदेश दर्ज करें।'
        : 'Please enter your full name, mobile number, and message.',
    };
  }

  if (digits.length < 10) {
    return {
      valid: false,
      error: isHindi
        ? 'कृपया वैध 10-अंकों का मोबाइल नंबर दर्ज करें।'
        : 'Please enter a valid 10-digit mobile number.',
    };
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      valid: false,
      error: isHindi
        ? 'कृपया सही ईमेल पता दर्ज करें या इसे खाली छोड़ें।'
        : 'Please enter a valid email address or leave it blank.',
    };
  }

  return {
    valid: true,
    payload: {
      name,
      mobile: digits,
      email: email || null,
      exam: form.exam || 'RPSC RAS',
      query_type: form.queryType || 'Test Series Access',
      message,
    },
  };
};

export const extractApiErrorMessage = (err: any, isHindi = false): string => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const firstMsg = detail[0]?.msg;
    if (typeof firstMsg === 'string') return firstMsg;
  }
  return isHindi
    ? 'संदेश भेजने में समस्या आई। कृपया पुनः प्रयास करें।'
    : 'Failed to send message. Please check your connection and try again.';
};

