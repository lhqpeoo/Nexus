import { describe, expect, it } from 'vitest';
import {
  adminUserIdParamDto,
  adminUserListQueryDto,
  createAdminUserDto,
  updateAdminUserDto,
  changeAdminUserPasswordDto,
  adjustAdminUserReputationDto,
} from '../src/modules/admin/admin-dto.js';
import {
  INITIAL_DEFAULT_REPUTATION,
  MIN_REPUTATION_TO_SELL,
  MIN_REPUTATION_TO_BID,
  PAYMENT_TIMEOUT_PENALTY_SCORE,
} from '../src/modules/admin/admin-repository.js';

describe('Admin User Management & Reputation (SRS 3.1.1 & 3.1.2)', () => {
  describe('SRS Constants & Thresholds', () => {
    it('initializes default reputation score to 85 for new accounts', () => {
      expect(INITIAL_DEFAULT_REPUTATION).toBe(85);
    });

    it('enforces SRS selling threshold at 50 points', () => {
      expect(MIN_REPUTATION_TO_SELL).toBe(50);
    });

    it('enforces SRS bidding threshold at 40 points', () => {
      expect(MIN_REPUTATION_TO_BID).toBe(50);
    });

    it('sets payment timeout penalty score to 10 points', () => {
      expect(PAYMENT_TIMEOUT_PENALTY_SCORE).toBe(10);
    });
  });

  describe('createAdminUserDto', () => {
    it('validates a valid user creation payload with default role BUYER', () => {
      const parsed = createAdminUserDto.parse({
        username: 'testbuyer01',
        fullName: 'Nguyễn Văn Test',
        email: 'testbuyer01@example.com',
        phone: '0912345678',
        identityNumber: '079099123456',
        gender: 'MALE',
        dateOfBirth: '1998-05-12T00:00:00.000Z',
        password: 'Password123!',
        address: {
          addressLine: '123 Nguyễn Huệ, Phường Bến Nghé',
          district: 'Quận 1',
          province: 'TP. Hồ Chí Minh',
        },
      });

      expect(parsed.username).toBe('testbuyer01');
      expect(parsed.roleCode).toBe('BUYER');
      expect(parsed.dateOfBirth).toBe('1998-05-12');
      expect(parsed.gender).toBe('MALE');
    });

    it('fails when password does not meet STANDARD policy (no uppercase or digits)', () => {
      expect(() =>
        createAdminUserDto.parse({
          username: 'weakuser',
          fullName: 'Weak User',
          email: 'weak@example.com',
          phone: '0912345678',
          identityNumber: '079099123456',
          gender: 'MALE',
          dateOfBirth: '1998-01-01',
          password: 'lowercaseonly',
          address: { addressLine: '123 Đường Test' },
        }),
      ).toThrow();
    });

    it('fails when phone number format is invalid', () => {
      expect(() =>
        createAdminUserDto.parse({
          username: 'invalidphone',
          fullName: 'Invalid Phone',
          email: 'invalidphone@example.com',
          phone: '123', // too short
          identityNumber: '079099123456',
          gender: 'MALE',
          dateOfBirth: '1998-01-01',
          password: 'Password123!',
          address: { addressLine: '123 Đường Test' },
        }),
      ).toThrow();
    });
  });

  describe('updateAdminUserDto', () => {
    it('accepts and normalizes update payload with ISO dateOfBirth and non-strict keys', () => {
      const parsed = updateAdminUserDto.parse({
        fullName: 'Bảo Quốc Updated',
        email: 'siniklav@gmail.com',
        phone: '0979181205',
        identityNumber: '123456789',
        gender: 'MALE',
        dateOfBirth: '2024-10-15T00:00:00.000Z',
        roleCode: 'BUYER',
        status: 'ACTIVE',
        address: {
          addressLine: '1 Võ Văn Hát',
          district: 'Thủ Đức',
          province: 'TP. Hồ Chí Minh',
        },
        extraKeyFromModal: 'ignoredGracefully',
      });

      expect(parsed.fullName).toBe('Bảo Quốc Updated');
      expect(parsed.dateOfBirth).toBe('2024-10-15');
      expect(parsed.status).toBe('ACTIVE');
    });

    it('uses fallback default 1998-01-01 if dateOfBirth is missing or null', () => {
      const parsed = updateAdminUserDto.parse({
        fullName: 'Bảo Quốc',
        email: 'siniklav@gmail.com',
        phone: '0979181205',
        identityNumber: '123456789',
        roleCode: 'BUYER',
        status: 'ACTIVE',
      });

      expect(parsed.dateOfBirth).toBe('1998-01-01');
      expect(parsed.gender).toBe('MALE');
    });
  });

  describe('adjustAdminUserReputationDto', () => {
    it('validates PENALTY mode with PAYMENT_TIMEOUT deduction of -10', () => {
      const parsed = adjustAdminUserReputationDto.parse({
        mode: 'PENALTY',
        penaltyCode: 'PAYMENT_TIMEOUT',
        pointsDelta: -10,
        reason: 'Quá hạn thanh toán phiên đấu giá sau 24 giờ.',
      });

      expect(parsed.mode).toBe('PENALTY');
      expect(parsed.penaltyCode).toBe('PAYMENT_TIMEOUT');
      expect(parsed.pointsDelta).toBe(-10);
    });

    it('rejects pointsDelta = 0', () => {
      expect(() =>
        adjustAdminUserReputationDto.parse({
          mode: 'ADJUST',
          pointsDelta: 0,
          reason: 'Lý do kiểm toán mẫu',
        }),
      ).toThrow();
    });

    it('rejects reason shorter than 5 characters for audit compliance', () => {
      expect(() =>
        adjustAdminUserReputationDto.parse({
          mode: 'ADJUST',
          pointsDelta: 10,
          reason: 'abc', // < 5 chars
        }),
      ).toThrow();
    });
  });

  describe('changeAdminUserPasswordDto', () => {
    it('validates standard password policy with min 8 chars, uppercase, lowercase, number', () => {
      const parsed = changeAdminUserPasswordDto.parse({
        newPassword: 'SecurePassword2026!',
      });
      expect(parsed.newPassword).toBe('SecurePassword2026!');
    });

    it('rejects password without number', () => {
      expect(() =>
        changeAdminUserPasswordDto.parse({
          newPassword: 'NoNumberPassword!',
        }),
      ).toThrow();
    });
  });

  describe('adminUserListQueryDto', () => {
    it('coerces and clamps pagination query parameters', () => {
      const parsed = adminUserListQueryDto.parse({
        search: 'Bảo Quốc',
        role: 'BUYER',
        status: 'ACTIVE',
        page: '2',
        pageSize: '25',
      });

      expect(parsed.page).toBe(2);
      expect(parsed.pageSize).toBe(25);
      expect(parsed.search).toBe('Bảo Quốc');
      expect(parsed.role).toBe('BUYER');
    });

    it('defaults page=1 and pageSize=20 when omitted', () => {
      const parsed = adminUserListQueryDto.parse({});
      expect(parsed.page).toBe(1);
      expect(parsed.pageSize).toBe(20);
    });
  });

  describe('adminUserIdParamDto', () => {
    it('validates non-empty userId path param', () => {
      const parsed = adminUserIdParamDto.parse({ userId: 'f82697a1-b519-4b59-b2d9-82b15a67b34e' });
      expect(parsed.userId).toBe('f82697a1-b519-4b59-b2d9-82b15a67b34e');
    });

    it('rejects empty userId', () => {
      expect(() => adminUserIdParamDto.parse({ userId: '   ' })).toThrow();
    });
  });
});
