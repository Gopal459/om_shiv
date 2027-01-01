export interface AdminUser {
  id?: number;
  employee_id: string;
  name: string;
  username?: string | null;
  email?: string | null;
  mobile: string;
  department?: string | null;
  role?: string | null;
  permissions?: Record<string, string[]> | null;
  is_active?: boolean;
  // Legacy optional fields preserved until unused exam screens are removed in Task 4
  full_name?: string;
  phone?: string;
  student_class?: string;
  city?: string;
  state?: string;
}

export interface AdminLoginPayload {
  username: string;
  password: string;
}

export interface AdminLoginResponse {
  access_token: string;
  token_type: string;
  user: AdminUser;
}

export interface RequestOtpPayload {
  mobile: string;
}

export interface RequestOtpResponse {
  session_id: string;
  channel: 'WHATSAPP' | 'SMS_FALLBACK' | string;
  expires_in_seconds: number;
  message: string;
}

export interface VerifyAdminOtpPayload {
  session_id: string;
  otp: string;
}

// Legacy aliases preserved for backward compatibility until Task 4
export type User = AdminUser;

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface SendOtpPayload {
  email: string;
  full_name?: string;
  phone?: string;
  student_class?: string;
  city?: string;
  state?: string;
}

export interface VerifyOtpPayload {
  email: string;
  otp: string;
}
