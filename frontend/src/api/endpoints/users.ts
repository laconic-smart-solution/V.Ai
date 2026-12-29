import { apiFetch } from '../client';
import type { MeOut, ProfileUpdate } from '../types';

export interface LcnKeyIssued {
  api_key: string;
  prefix: string;
}

export const usersApi = {
  me() {
    return apiFetch<MeOut>('/users/me', { suppressGlobalError: true });
  },
  updateMe(body: ProfileUpdate) {
    return apiFetch<MeOut>('/users/me', { method: 'PATCH', body });
  },
  changePassword(currentPassword: string, newPassword: string) {
    return apiFetch<void>('/users/me/password', {
      method: 'POST',
      body: { current_password: currentPassword, new_password: newPassword },
      suppressGlobalError: true,
    });
  },
  generateMyLcnKey() {
    return apiFetch<LcnKeyIssued>('/users/me/lcn-key', {
      method: 'POST',
      suppressGlobalError: true,
    });
  },
};
