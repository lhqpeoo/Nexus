export interface BuyerProfile {
  userId: string; username: string; fullName: string; email: string; phone: string;
  identityNumber: string; gender: 'MALE' | 'FEMALE' | 'OTHER' | 'UNSPECIFIED'; dateOfBirth: string | null;
  address: { recipientName: string; phone: string; addressLine: string; ward: string; district: string; province: string } | null;
}
export interface ProfileUpdateInput {
  fullName: string; gender: BuyerProfile['gender']; dateOfBirth: string;
  address: NonNullable<BuyerProfile['address']>;
}
export interface ChangePasswordInput { currentPassword: string; newPassword: string; confirmPassword: string }
export interface ProfileResponse<T> { statusCode: number; message: string; data: T; timestamp: string; traceId: string }
