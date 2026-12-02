import { z } from 'zod';

const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,72}$/;
const phoneRegex = /^[0-9+\-\s()]{9,20}$/;
const roleCodeDto = z
  .string()
  .trim()
  .min(1, 'Mã vai trò không được để trống.')
  .max(50, 'Mã vai trò tối đa 50 ký tự.')
  .regex(/^[A-Za-z][A-Za-z0-9_]*$/, 'Mã vai trò chỉ gồm chữ, số và dấu gạch dưới.')
  .transform((value) => value.toUpperCase());
const permissionCodesDto = z
  .array(
    z
      .string()
      .trim()
      .min(1, 'Mã quyền không được để trống.')
      .max(100)
      .transform((value) => value.toUpperCase()),
  )
  .max(500, 'Tối đa 500 quyền cho mỗi vai trò.')
  .refine((codes) => new Set(codes).size === codes.length, 'Danh sách quyền không được trùng lặp.');

export const adminUserIdParamDto = z.object({
  userId: z.string().trim().min(1, 'Mã người dùng không hợp lệ.').max(120),
});

export const adminRoleCodeParamDto = z.object({
  roleCode: roleCodeDto,
});

export const createAdminRoleDto = z.object({
  roleCode: roleCodeDto,
  roleName: z.string().trim().min(1, 'Tên vai trò không được để trống.').max(100),
  description: z.string().trim().max(500).default(''),
  permissionCodes: permissionCodesDto.default([]),
});

export const updateAdminRoleDto = z.object({
  roleName: z.string().trim().min(1, 'Tên vai trò không được để trống.').max(100),
  description: z.string().trim().max(500).default(''),
  permissionCodes: permissionCodesDto,
});

export const assignAdminUserRolesDto = z.object({
  roleCodes: z
    .array(roleCodeDto)
    .min(1, 'Người dùng phải được gán ít nhất một vai trò.')
    .max(100, 'Tối đa 100 vai trò cho mỗi người dùng.')
    .refine((codes) => new Set(codes).size === codes.length, 'Danh sách vai trò không được trùng lặp.'),
});

export const adminUserListQueryDto = z.object({
  search: z.string().trim().max(150).optional(),
  role: z.string().trim().max(40).optional(),
  status: z.string().trim().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const createAdminUserDto = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Tên đăng nhập tối thiểu 3 ký tự.')
    .max(80, 'Tên đăng nhập tối đa 80 ký tự.')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Tên đăng nhập chỉ gồm chữ, số và ký tự . _ -'),
  fullName: z.string().trim().min(2, 'Họ và tên tối thiểu 2 ký tự.').max(150),
  email: z.string().trim().email('Định dạng email không hợp lệ.').max(255),
  phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Số điện thoại không hợp lệ (9-20 ký tự số).'),
  identityNumber: z
    .string()
    .trim()
    .min(9, 'Số CCCD/CMND tối thiểu 9 ký tự.')
    .max(20, 'Số CCCD/CMND tối đa 20 ký tự.')
    .regex(/^[0-9A-Za-z-]+$/, 'Số CCCD/CMND không hợp lệ.'),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).default('MALE'),
  dateOfBirth: z
    .union([z.string(), z.date()])
    .optional()
    .nullable()
    .transform((val) => {
      if (!val) return '1998-01-01';
      const str = typeof val === 'string' ? val.trim() : val.toISOString();
      const match = str.match(/^\d{4}-\d{2}-\d{2}/);
      return match ? match[0] : '1998-01-01';
    }),
  password: z
    .string()
    .regex(
      passwordRegex,
      'Mật khẩu phải từ 8-72 ký tự, bao gồm chữ hoa, chữ thường và chữ số (PASSWORD_POLICY = STANDARD).',
    ),
  roleCode: z.enum(['BUYER', 'SELLER', 'SUPPORT', 'ADMIN']).default('BUYER'),
  address: z
    .object({
      addressLine: z.string().trim().min(1, 'Địa chỉ chi tiết không được để trống.').max(255),
      ward: z.string().trim().max(100).optional().default(''),
      district: z.string().trim().max(100).optional().default(''),
      province: z.string().trim().max(100).optional().default(''),
    })
    .default({ addressLine: 'Chưa cập nhật', ward: '', district: '', province: '' }),
});

export const updateAdminUserDto = z.object({
  fullName: z.string().trim().min(2, 'Họ và tên tối thiểu 2 ký tự.').max(150),
  email: z.string().trim().email('Định dạng email không hợp lệ.').max(255),
  phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Số điện thoại không hợp lệ (9-20 ký tự số).')
    .optional()
    .default('0900000000'),
  identityNumber: z
    .string()
    .trim()
    .min(9, 'Số CCCD/CMND tối thiểu 9 ký tự.')
    .max(20, 'Số CCCD/CMND tối đa 20 ký tự.')
    .optional()
    .default('079099000000'),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional().default('MALE'),
  dateOfBirth: z
    .union([z.string(), z.date()])
    .optional()
    .nullable()
    .transform((val) => {
      if (!val) return '1998-01-01';
      const str = typeof val === 'string' ? val.trim() : val.toISOString();
      const match = str.match(/^\d{4}-\d{2}-\d{2}/);
      return match ? match[0] : '1998-01-01';
    }),
  status: z.enum(['ACTIVE', 'LOCKED', 'PENDING']),
  address: z
    .object({
      addressLine: z.string().trim().max(255).optional().default('Chưa cập nhật'),
      ward: z.string().trim().max(100).optional().default(''),
      district: z.string().trim().max(100).optional().default(''),
      province: z.string().trim().max(100).optional().default(''),
    })
    .optional()
    .default({ addressLine: 'Chưa cập nhật', ward: '', district: '', province: '' }),
});

export const changeAdminUserPasswordDto = z.object({
  newPassword: z
    .string()
    .regex(
      passwordRegex,
      'Mật khẩu mới phải từ 8-72 ký tự, bao gồm chữ hoa, chữ thường và chữ số (PASSWORD_POLICY = STANDARD).',
    ),
});

export const adjustAdminUserReputationDto = z.object({
  mode: z.enum(['PENALTY', 'ADJUST']),
  penaltyCode: z
    .enum([
      'PAYMENT_TIMEOUT',
      'CANCEL_ORDER',
      'COUNTERFEIT_ITEM',
      'SHILL_BIDDING',
      'OTHER_VIOLATION',
    ])
    .optional(),
  pointsDelta: z.coerce
    .number()
    .min(-100, 'Điểm điều chỉnh tối thiểu -100.')
    .max(100, 'Điểm điều chỉnh tối đa +100.')
    .refine((val) => val !== 0, 'Số điểm thay đổi phải khác 0.'),
  reason: z
    .string()
    .trim()
    .min(5, 'Lý do điều chỉnh/trừ điểm uy tín phải tối thiểu 5 ký tự để lưu vết kiểm toán.')
    .max(500),
});

export const adminAuctionIdDto = z.string().trim().min(1).max(120);
export const adminAuctionBidHistoryQueryDto = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const adminDashboardQueryDto = z.object({
  timeRange: z.enum(['today', '7days', '30days']).default('30days'),
}).strict();

export const forceStopAuctionDto = z.object({
  reason: z
    .string()
    .trim()
    .min(5, 'Vui lòng nhập lý do dừng khẩn cấp phiên đấu giá (tối thiểu 5 ký tự).')
    .max(500),
});
export type AdminUserListQuery = z.infer<typeof adminUserListQueryDto>;
export type CreateAdminUserInput = z.infer<typeof createAdminUserDto>;
export type UpdateAdminUserInput = z.infer<typeof updateAdminUserDto>;
export type ChangeAdminUserPasswordInput = z.infer<typeof changeAdminUserPasswordDto>;
export type AdjustAdminUserReputationInput = z.infer<typeof adjustAdminUserReputationDto>;
export type ForceStopAuctionInput = z.infer<typeof forceStopAuctionDto>;
export type CreateAdminRoleInput = z.infer<typeof createAdminRoleDto>;
export type UpdateAdminRoleInput = z.infer<typeof updateAdminRoleDto>;
export type AssignAdminUserRolesInput = z.infer<typeof assignAdminUserRolesDto>;

export const adminShipmentListQueryDto = z.object({
  search: z.string().trim().max(150).optional(),
  carrier: z.string().trim().max(40).optional(),
  status: z.string().trim().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminShipmentUuidParamDto = z.object({
  shipmentUuid: z.string().uuid('Mã vận đơn phải là định dạng UUID hợp lệ.'),
});

export const createAdminShipmentDto = z.object({
  orderId: z.string().uuid('Mã đơn hàng phải là định dạng UUID hợp lệ.'),
  carrierCode: z.string().trim().min(2, 'Vui lòng chọn đơn vị vận chuyển (GHN, GHTK, Viettel Post...).').max(40),
  serviceType: z.string().trim().max(80).optional(),
  customTrackingNumber: z.string().trim().max(100).optional(),
  note: z.string().trim().max(500).optional(),
});

export const updateAdminShipmentStatusDto = z.object({
  status: z.enum([
    'READY_FOR_PICKUP',
    'PICKED_UP',
    'IN_TRANSIT',
    'DELIVERED',
    'FAILED',
    'RETURNED',
    'CANCELLED',
  ], { message: 'Trạng thái vận chuyển không hợp lệ.' }),
  note: z.string().trim().max(500).optional(),
});

export const manualOverrideShipmentDto = z.object({
  status: z.enum([
    'READY_FOR_PICKUP',
    'PICKED_UP',
    'IN_TRANSIT',
    'DELIVERED',
    'FAILED',
    'RETURNED',
    'CANCELLED',
  ], { message: 'Trạng thái vận đơn không hợp lệ.' }),
  reason: z.string().trim().min(5, 'Lý do ghi đè thủ công phải từ 5 ký tự trở lên để ghi nhận vào Audit Log.').max(500),
  location: z.string().trim().max(200).optional(),
  note: z.string().trim().max(500).optional(),
});

export const quoteAdminShipmentDto = z.union([
  z.object({
    orderId: z.string().uuid('Mã đơn hàng phải là định dạng UUID hợp lệ.'),
    toDistrictId: z.coerce.number().int().positive().optional(),
    toWardCode: z.string().trim().min(1).max(20).optional(),
    weightGrams: z.coerce.number().int().positive().max(100000).optional(),
    declaredValue: z.coerce.number().nonnegative().max(50000000).optional(),
  }).strict(),
  z.object({
    toDistrictId: z.coerce.number().int().positive(),
    toWardCode: z.string().trim().min(1).max(20),
    weightGrams: z.coerce.number().int().positive().max(100000),
    declaredValue: z.coerce.number().nonnegative().max(50000000).default(0),
  }).strict(),
]);
