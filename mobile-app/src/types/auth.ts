export interface User {
  id: number;
  full_name: string;
  email: string;
  phone?: string;
  role?: string;
  student_class?: string;
  city?: string;
  state?: string;
  is_active?: boolean;
}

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

