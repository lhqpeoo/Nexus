import { request } from '../../../api/client';
import type { BuyerProfile, ChangePasswordInput, ProfileResponse, ProfileUpdateInput } from '../types/profile-types';

export const profileService = {
  get: (signal?: AbortSignal) => request<ProfileResponse<BuyerProfile>>('/profile', { signal }, true),
  update: (input: ProfileUpdateInput) => request<ProfileResponse<BuyerProfile>>('/profile', { method: 'PATCH', body: JSON.stringify(input) }, true),
  changePassword: (input: ChangePasswordInput) => request<ProfileResponse<null>>('/profile/change-password', { method: 'POST', body: JSON.stringify(input) }, true),
};
