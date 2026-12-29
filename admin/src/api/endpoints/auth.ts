import { apiFetch } from '../client';
import type { DevTokenRequest, Message, TokenOut } from '../types';

export interface SsoSessionOut {
  otp_required: boolean;
  email?: string | null;
  access_token?: string | null;
  refresh_token?: string | null;
  token_type?: string;
  expires_at?: number | null;
}

export const authApi = {
  devToken(body: DevTokenRequest) {
    return apiFetch<TokenOut>('/auth/dev-token', {
      method: 'POST',
      body,
      skipAuth: true,
      suppressGlobalError: true,
    });
  },
  ssoLogin(body: DevTokenRequest) {
    return apiFetch<SsoSessionOut>('/auth/sso/login', {
      method: 'POST',
      body,
      skipAuth: true,
      suppressGlobalError: true,
    });
  },
  ssoVerifyOtp(body: { email: string; otp: string }) {
    return apiFetch<SsoSessionOut>('/auth/sso/verify-otp', {
      method: 'POST',
      body,
      skipAuth: true,
      suppressGlobalError: true,
    });
  },
  ssoResendOtp(email: string) {
    return apiFetch<Message>('/auth/sso/resend-otp', {
      method: 'POST',
      body: { email },
      skipAuth: true,
      suppressGlobalError: true,
    });
  },
  logout() {
    return apiFetch<Message>('/auth/logout', {
      method: 'POST',
      suppressGlobalError: true,
    });
  },
};
