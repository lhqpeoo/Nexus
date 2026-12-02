import { sql } from 'drizzle-orm';
import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  smallint,
  numeric,
  date,
  timestamp as pgTimestamp,
  jsonb,
  inet,
  check,
  primaryKey,
  unique,
  uniqueIndex,
  index,
  customType,
} from 'drizzle-orm/pg-core';

/**
 * Maps PostgreSQL `bigint` / `bigserial` (OID 20) to TypeScript `string`,
 * matching node-postgres (`pg`) default behavior for 64-bit integers.
 */
const pgBigInt = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'bigint';
  },
});

const pgBigSerial = (name: string) => pgBigInt(name).primaryKey().default(sql`DEFAULT`);

export const orderRatingImages = pgTable('order_rating_images', {
  uuid: uuid('uuid').primaryKey().defaultRandom(),
  ratingId: pgBigInt('rating_id').notNull(),
  position: integer('position').notNull(),
  contentType: text('content_type').notNull(),
  imageBytes: customType<{ data: Buffer }>({ dataType: () => 'bytea' })('image_bytes').notNull(),
}, table => [
  unique().on(table.ratingId, table.position),
  check('order_rating_images_position_check', sql`${table.position} BETWEEN 1 AND 3`),
  check('order_rating_images_content_type_check', sql`${table.contentType} IN ('image/jpeg', 'image/png', 'image/webp')`),
  check('order_rating_images_image_bytes_check', sql`octet_length(${table.imageBytes}) BETWEEN 1 AND 5242880`),
]).enableRLS();

const timestamp = (name: string, _config?: { withTimezone?: boolean }) =>
  customType<{ data: Date; driverData: Date | string }>({
    dataType() {
      return 'timestamp';
    },
    toDriver(value: Date): string {
      return value instanceof Date ? value.toISOString() : String(value);
    },
    fromDriver(value: Date | string): Date {
      if (value instanceof Date) return value;
      const trimmed = String(value).trim();
      const hasTz = /[+-]\d{2}(:?\d{2})?$|Z$/i.test(trimmed);
      return new Date(hasTz ? trimmed : `${trimmed.replace(' ', 'T')}Z`);
    },
  })(name);

// ============================================================================
// 1. System Configs & Idempotency
// ============================================================================

export const systemConfigs = pgTable('system_configs', {
  configId: pgBigSerial('config_id'),
  configKey: varchar('config_key', { length: 120 }).notNull(),
  configValue: text('config_value').notNull(),
  isSecret: boolean('is_secret').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).default(sql`now()`),
});

export const idempotencyRecords = pgTable('idempotency_records', {
  idempotencyRecordId: pgBigSerial('idempotency_record_id'),
  idempotencyKey: varchar('idempotency_key', { length: 150 }).notNull(),
  operation: varchar('operation', { length: 120 }).notNull(),
  requestHash: varchar('request_hash', { length: 128 }).notNull(),
  resourceType: varchar('resource_type', { length: 80 }),
  resourceId: varchar('resource_id', { length: 120 }),
  responseCode: integer('response_code'),
  responseBody: text('response_body'),
  status: varchar('status', { length: 30 }).notNull().default('COMPLETED'),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).default(sql`now()`),
});

// ============================================================================
// 2. IAM & User Management
// ============================================================================

export const users = pgTable('users', {
  userId: pgBigSerial('user_id'),
  uuid: uuid('uuid').defaultRandom().notNull(),
  username: varchar('username', { length: 100 }).notNull(),
  fullName: varchar('full_name', { length: 150 }).notNull(),
  email: varchar('email', { length: 255 }).notNull(),
  phone: varchar('phone', { length: 30 }),
  identityNumber: varchar('identity_number', { length: 50 }),
  gender: varchar('gender', { length: 30 }),
  dateOfBirth: date('date_of_birth'),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  status: varchar('status', { length: 30 }).notNull().default('ACTIVE'),
  reputationScore: numeric('reputation_score', { precision: 5, scale: 2 }),
  trustLevel: varchar('trust_level', { length: 30 }),
  failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  emailVerificationRequired: boolean('email_verification_required').notNull().default(false),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().default(sql`now()`),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const roles = pgTable('roles', {
  roleId: pgBigSerial('role_id'),
  roleCode: varchar('role_code', { length: 50 }).notNull(),
  roleName: varchar('role_name', { length: 100 }).notNull(),
  description: varchar('description', { length: 500 }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().default(sql`now()`),
});

export const permissions = pgTable('permissions', {
  permissionId: pgBigSerial('permission_id'),
  permissionCode: varchar('permission_code', { length: 100 }).notNull(),
  permissionName: varchar('permission_name', { length: 150 }).notNull(),
  moduleName: varchar('module_name', { length: 50 }),
  description: varchar('description', { length: 500 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
});

export const rolePermissions = pgTable(
  'role_permissions',
  {
    roleId: pgBigInt('role_id').notNull(),
    permissionId: pgBigInt('permission_id').notNull(),
  },
  (table) => [primaryKey({ columns: [table.roleId, table.permissionId] })],
);

export const userRoles = pgTable(
  'user_roles',
  {
    userId: pgBigInt('user_id').notNull(),
    roleId: pgBigInt('role_id').notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.roleId] })],
);

export const userAddresses = pgTable('user_addresses', {
  addressId: pgBigSerial('address_id'),
  userId: pgBigInt('user_id').notNull(),
  recipientName: varchar('recipient_name', { length: 150 }).notNull(),
  phone: varchar('phone', { length: 30 }).notNull(),
  addressLine: varchar('address_line', { length: 255 }).notNull(),
  ward: varchar('ward', { length: 100 }),
  district: varchar('district', { length: 100 }),
  province: varchar('province', { length: 100 }),
  postalCode: varchar('postal_code', { length: 20 }),
  country: varchar('country', { length: 100 }),
  ghnProvinceId: integer('ghn_province_id'),
  ghnDistrictId: integer('ghn_district_id'),
  ghnWardCode: varchar('ghn_ward_code', { length: 32 }),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
});

export const userSessions = pgTable('user_sessions', {
  sessionId: pgBigSerial('session_id'),
  userId: pgBigInt('user_id').notNull(),
  activeRoleId: pgBigInt('active_role_id'),
  tokenHash: varchar('token_hash', { length: 128 }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  ipAddress: varchar('ip_address', { length: 50 }),
  userAgent: varchar('user_agent', { length: 500 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
});

export const refreshTokens = pgTable('refresh_tokens', {
  refreshTokenId: pgBigSerial('refresh_token_id'),
  userId: pgBigInt('user_id').notNull(),
  sessionId: pgBigInt('session_id').notNull(),
  tokenHash: varchar('token_hash', { length: 128 }).notNull(),
  issuedAt: timestamp('issued_at', { withTimezone: true }).default(sql`now()`),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  replacedByTokenId: pgBigInt('replaced_by_token_id'),
  ipAddress: varchar('ip_address', { length: 50 }),
  userAgent: varchar('user_agent', { length: 500 }),
});

export const loginAttempts = pgTable('login_attempts', {
  loginAttemptId: pgBigSerial('login_attempt_id'),
  userId: pgBigInt('user_id'),
  loginIdentifier: varchar('login_identifier', { length: 255 }).notNull(),
  succeeded: boolean('succeeded').notNull(),
  failureReason: varchar('failure_reason', { length: 100 }),
  ipAddress: varchar('ip_address', { length: 50 }),
  userAgent: varchar('user_agent', { length: 500 }),
  attemptedAt: timestamp('attempted_at', { withTimezone: true }).notNull().default(sql`now()`),
});

export const passwordResetTokens = pgTable('password_reset_tokens', {
  resetId: pgBigSerial('reset_id'),
  userId: pgBigInt('user_id').notNull(),
  tokenHash: varchar('token_hash', { length: 128 }).notNull(),
  otpHash: varchar('otp_hash', { length: 128 }),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: false }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: false }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: false }),
  revokedAt: timestamp('revoked_at', { withTimezone: false }),
});

export const emailVerificationTokens = pgTable('email_verification_tokens', {
  verificationId: pgBigSerial('verification_id'),
  userId: pgBigInt('user_id').notNull(),
  tokenHash: varchar('token_hash', { length: 128 }).notNull(),
  otpHash: varchar('otp_hash', { length: 128 }),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
});

export const reputationSummaries = pgTable('reputation_summaries', {
  userId: pgBigSerial('user_id'),
  reputationScore: numeric('reputation_score', { precision: 5, scale: 2 }).notNull().default('85.00'),
  trustLevel: varchar('trust_level', { length: 30 }).notNull().default('HIGH'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).default(sql`now()`),
});

export const reputationPenalties = pgTable('reputation_penalties', {
  penaltyId: pgBigSerial('penalty_id'),
  uuid: uuid('uuid').defaultRandom().notNull().unique(),
  userId: pgBigInt('user_id').notNull().references(() => users.userId),
  penaltyType: varchar('penalty_type').notNull(),
  pointsDelta: numeric('points_delta').notNull(),
  reason: varchar('reason').notNull(),
  referenceType: varchar('reference_type'),
  referenceId: pgBigInt('reference_id'),
  appliedBy: pgBigInt('applied_by').references(() => users.userId),
  status: varchar('status').notNull().default('ACTIVE'),
  createdAt: timestamp('created_at').notNull().default(sql`now()`),
  revokedAt: timestamp('revoked_at'),
  complaintMonth: date('complaint_month'),
  complaintMonthlyNumber: integer('complaint_monthly_number'),
  complaintDecisionSource: text('complaint_decision_source'),
  complaintPenaltyPoints: smallint('complaint_penalty_points'),
  complaintScoreBefore: numeric('complaint_score_before', { precision: 5, scale: 2 }),
  complaintScoreAfter: numeric('complaint_score_after', { precision: 5, scale: 2 }),
}, table => {
  const complaint = sql`${table.penaltyType} = 'SELLER_ORDER_COMPLAINT' AND ${table.referenceType} = 'SUPPORT_REQUEST'`;
  return [
    uniqueIndex('reputation_penalties_order_complaint_uq').on(table.referenceId).where(complaint),
    uniqueIndex('reputation_penalties_seller_month_number_uq').on(table.userId, table.complaintMonth, table.complaintMonthlyNumber).where(complaint),
    index('seller_complaint_violations_month_order_idx').on(table.complaintMonth, table.createdAt.desc(), table.penaltyId.desc()).where(complaint),
    check('reputation_penalties_complaint_month_check', sql`extract(day FROM ${table.complaintMonth}) = 1`),
    check('reputation_penalties_complaint_monthly_number_check', sql`${table.complaintMonthlyNumber} >= 1`),
    check('reputation_penalties_complaint_decision_source_check', sql`${table.complaintDecisionSource} IN ('SELLER_ACCEPTED', 'SUPPORT_REVIEW', 'SUPPORT_TIMEOUT')`),
    check('reputation_penalties_complaint_penalty_points_check', sql`${table.complaintPenaltyPoints} = CASE ${table.complaintMonthlyNumber} WHEN 1 THEN 5 WHEN 2 THEN 15 ELSE 30 END`),
    check('reputation_penalties_complaint_score_before_check', sql`${table.complaintScoreBefore} BETWEEN 0 AND 100`),
    check('reputation_penalties_complaint_score_after_check', sql`${table.complaintScoreAfter} = greatest(${table.complaintScoreBefore} - ${table.complaintPenaltyPoints}, 0)`),
  ];
});

// ============================================================================
// 3. Catalog & Trust
// ============================================================================

export const categories = pgTable('categories', {
  categoryId: pgBigSerial('category_id'),
  uuid: uuid('uuid').defaultRandom().notNull(),
  parentCategoryId: pgBigInt('parent_category_id'),
  categoryName: varchar('category_name', { length: 150 }).notNull(),
  categorySlug: varchar('category_slug', { length: 180 }).notNull(),
  description: text('description'),
  sortOrder: integer('sort_order').default(0),
  status: varchar('status', { length: 30 }).notNull().default('ACTIVE'),
  createdAt: timestamp('created_at', { withTimezone: true }).default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).default(sql`now()`),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const products = pgTable('products', {
  productId: pgBigSerial('product_id'),
  uuid: uuid('uuid').defaultRandom().notNull(),
  sellerId: pgBigInt('seller_id').notNull(),
  categoryId: pgBigInt('category_id').notNull(),
  productName: varchar('product_name', { length: 255 }).notNull(),
  slug: varchar('slug', { length: 280 }).notNull(),
  description: text('description'),
  conditionType: varchar('condition_type', { length: 30 }).default('NEW'),
  status: varchar('status', { length: 30 }).notNull().default('DRAFT'),
  listingType: varchar('listing_type', { length: 30 }).default('FIXED_PRICE'),
  basePrice: numeric('base_price', { precision: 18, scale: 2 }).notNull(),
  currency: varchar('currency', { length: 10 }).default('VND'),
  brand: varchar('brand', { length: 120 }),
  weightGrams: integer('weight_grams'),
  viewCount: integer('view_count').default(0),
  soldCount: integer('sold_count').default(0),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: true }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const productSkus = pgTable('product_skus', {
  skuId: pgBigSerial('sku_id'),
  uuid: uuid('uuid').defaultRandom().notNull(),
  productId: pgBigInt('product_id').notNull(),
  skuCode: varchar('sku_code', { length: 100 }).notNull(),
  variantName: varchar('variant_name', { length: 200 }),
  attributes: jsonb('attributes'),
  price: numeric('price', { precision: 18, scale: 2 }).notNull(),
  weightGrams: integer('weight_grams'),
  status: varchar('status', { length: 30 }).notNull().default('ACTIVE'),
  createdAt: timestamp('created_at', { withTimezone: true }).default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: true }),
});

export const productImages = pgTable('product_images', {
  imageId: pgBigSerial('image_id'),
  productId: pgBigInt('product_id').notNull(),
  imageUrl: varchar('image_url', { length: 500 }).notNull(),
  altText: varchar('alt_text', { length: 255 }),
  sortOrder: integer('sort_order').default(0),
  isPrimary: boolean('is_primary').default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).default(sql`now()`),
});

export const productReviews = pgTable('product_reviews', {
  reviewId: pgBigSerial('review_id'),
  productId: pgBigInt('product_id').notNull(),
  buyerId: pgBigInt('buyer_id').notNull(),
  orderId: pgBigInt('order_id').notNull(),
  rating: integer('rating').notNull(),
  reviewText: text('review_text'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
});

export const productVerifications = pgTable('product_verifications', {
  verificationId: pgBigSerial('verification_id'),
  productId: pgBigInt('product_id').notNull(),
  issuingOrganization: varchar('issuing_organization', { length: 200 }).notNull(),
  certificateNumber: varchar('certificate_number', { length: 120 }).notNull(),
  result: varchar('result', { length: 40 }).notNull(),
  inspectedAt: timestamp('inspected_at', { withTimezone: true }).notNull(),
  documentUrl: varchar('document_url', { length: 500 }).notNull(),
  createdBy: pgBigInt('created_by'),
  updatedBy: pgBigInt('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().default(sql`now()`),
});

// ============================================================================
// 4. Fulfillment & Inventory
// ============================================================================

export const warehouses = pgTable('warehouses', {
  warehouseId: pgBigSerial('warehouse_id'),
  uuid: uuid('uuid').defaultRandom().notNull(),
  warehouseCode: varchar('warehouse_code', { length: 50 }).notNull(),
  warehouseName: varchar('warehouse_name', { length: 150 }).notNull(),
  status: varchar('status', { length: 30 }).notNull().default('ACTIVE'),
  createdAt: timestamp('created_at', { withTimezone: true }).default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).default(sql`now()`),
});

export const inventory = pgTable('inventory', {
  inventoryId: pgBigSerial('inventory_id'),
  uuid: uuid('uuid').defaultRandom().notNull(),
  skuId: pgBigInt('sku_id').notNull(),
  warehouseId: pgBigInt('warehouse_id').notNull(),
  totalQuantity: integer('total_quantity').notNull().default(0),
  reservedQuantity: integer('reserved_quantity').notNull().default(0),
  unavailableQuantity: integer('unavailable_quantity').notNull().default(0),
  availableQuantity: integer('available_quantity').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).default(sql`now()`),
});

export const inventoryReservations = pgTable('inventory_reservations', {
  reservationId: pgBigSerial('reservation_id'),
  skuId: pgBigInt('sku_id').notNull(),
  warehouseId: pgBigInt('warehouse_id').notNull(),
  quantity: integer('quantity').notNull(),
  referenceType: varchar('reference_type', { length: 40 }).notNull(),
  referenceId: pgBigInt('reference_id').notNull(),
  status: varchar('status', { length: 30 }).notNull(),
  idempotencyKey: varchar('idempotency_key', { length: 120 }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: false }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: false }).default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: false }).default(sql`now()`),
});

export const inventoryAllocations = pgTable('inventory_allocations', {
  allocationId: pgBigSerial('allocation_id'),
  orderId: pgBigInt('order_id').notNull(),
  orderItemId: pgBigInt('order_item_id').notNull(),
  skuId: pgBigInt('sku_id').notNull(),
  warehouseId: pgBigInt('warehouse_id').notNull(),
  reservationId: pgBigInt('reservation_id').notNull(),
  quantity: integer('quantity').notNull(),
  status: varchar('status', { length: 30 }).notNull().default('ALLOCATED'),
  updatedAt: timestamp('updated_at', { withTimezone: false }).default(sql`now()`),
});

export const inventoryMovements = pgTable('inventory_movements', {
  movementId: pgBigSerial('movement_id'),
  skuId: pgBigInt('sku_id').notNull(),
  warehouseId: pgBigInt('warehouse_id').notNull(),
  movementType: varchar('movement_type', { length: 30 }).notNull(),
  quantityDelta: integer('quantity_delta').notNull(),
  referenceType: varchar('reference_type', { length: 50 }).notNull(),
  referenceId: pgBigInt('reference_id').notNull(),
  idempotencyKey: varchar('idempotency_key', { length: 120 }).notNull(),
  note: varchar('note', { length: 500 }),
  createdBy: pgBigInt('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
});

// ============================================================================
// 5. Commerce, Checkout & Shipping
// ============================================================================

export const carts = pgTable('carts', {
  cartId: pgBigSerial('cart_id'),
  userId: pgBigInt('user_id').notNull(),
  status: varchar('status', { length: 30 }).notNull().default('ACTIVE'),
  currency: varchar('currency', { length: 10 }).notNull().default('VND'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().default(sql`now()`),
});

export const cartItems = pgTable('cart_items', {
  cartItemId: pgBigSerial('cart_item_id'),
  cartId: pgBigInt('cart_id').notNull(),
  skuId: pgBigInt('sku_id').notNull(),
  quantity: integer('quantity').notNull(),
  unitPriceSnapshot: numeric('unit_price_snapshot', { precision: 18, scale: 2 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).default(sql`now()`),
});

export const orders = pgTable('orders', {
  orderId: pgBigSerial('order_id'),
  uuid: uuid('uuid').defaultRandom().notNull(),
  orderCode: varchar('order_code', { length: 60 }).notNull(),
  buyerId: pgBigInt('buyer_id').notNull(),
  sellerId: pgBigInt('seller_id').notNull(),
  shippingMethod: varchar('shipping_method', { length: 30 }),
  sourceType: varchar('source_type', { length: 30 }).notNull().default('CART'),
  auctionId: pgBigInt('auction_id'),
  status: varchar('status', { length: 30 }).notNull().default('PENDING_PAYMENT'),
  currency: varchar('currency', { length: 10 }).notNull().default('VND'),
  subtotal: numeric('subtotal', { precision: 18, scale: 2 }).notNull(),
  discountAmount: numeric('discount_amount', { precision: 18, scale: 2 }).default('0'),
  taxAmount: numeric('tax_amount', { precision: 18, scale: 2 }).default('0'),
  shippingFee: numeric('shipping_fee', { precision: 18, scale: 2 }).notNull().default('0'),
  totalAmount: numeric('total_amount', { precision: 18, scale: 2 }).notNull(),
  shippingRecipient: varchar('shipping_recipient', { length: 150 }),
  shippingPhone: varchar('shipping_phone', { length: 30 }),
  shippingAddressSnapshot: jsonb('shipping_address_snapshot'),
  cancelReason: varchar('cancel_reason', { length: 255 }),
  idempotencyKey: varchar('idempotency_key', { length: 120 }),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().default(sql`now()`),
});

export const supportRequests = pgTable('support_requests', {
  requestId: pgBigSerial('request_id'),
  uuid: uuid('uuid').defaultRandom().notNull().unique(),
  requestCode: varchar('request_code', { length: 40 }).notNull(),
  requesterId: pgBigInt('requester_id').notNull().references(() => users.userId),
  assignedTo: pgBigInt('assigned_to').references(() => users.userId),
  orderId: pgBigInt('order_id').references(() => orders.orderId),
  allowReceiptConfirmation: boolean('allow_receipt_confirmation'),
  sellerAgrees: boolean('seller_agrees'),
  sellerAtFault: boolean('seller_at_fault'),
  sellerResponseDueAt: pgTimestamp('seller_response_due_at', { withTimezone: true, mode: 'string' }),
  subject: varchar('subject', { length: 200 }).notNull(),
  description: text('description').notNull(),
  priority: varchar('priority', { length: 20 }).notNull().default('NORMAL'),
  status: varchar('status', { length: 30 }).notNull().default('OPEN'),
  createdAt: timestamp('created_at').notNull().default(sql`now()`),
  updatedAt: timestamp('updated_at').notNull().default(sql`now()`),
}, table => [
  uniqueIndex('support_requests_order_requester_uq').on(table.orderId, table.requesterId)
    .where(sql`${table.orderId} IS NOT NULL`),
]);

export const orderComplaintEvidence = pgTable('order_complaint_evidence', {
  uuid: uuid('uuid').primaryKey().defaultRandom(),
  requestId: pgBigInt('request_id').notNull().references(() => supportRequests.requestId),
  party: text('party').notNull(),
  position: smallint('position').notNull(),
  contentType: text('content_type').notNull(),
  imageBytes: customType<{ data: Buffer }>({ dataType: () => 'bytea' })('image_bytes').notNull(),
}, table => [
  unique().on(table.requestId, table.party, table.position),
  check('order_complaint_evidence_party_check', sql`${table.party} IN ('BUYER', 'SELLER')`),
  check('order_complaint_evidence_position_check', sql`${table.position} BETWEEN 1 AND 3`),
  check('order_complaint_evidence_content_type_check', sql`${table.contentType} IN ('image/jpeg', 'image/png')`),
  check('order_complaint_evidence_image_bytes_check', sql`octet_length(${table.imageBytes}) BETWEEN 1 AND 5242880`),
]).enableRLS();

export const orderItems = pgTable('order_items', {
  orderItemId: pgBigSerial('order_item_id'),
  uuid: uuid('uuid').defaultRandom().notNull(),
  orderId: pgBigInt('order_id').notNull(),
  productId: pgBigInt('product_id').notNull(),
  skuId: pgBigInt('sku_id').notNull(),
  productNameSnapshot: varchar('product_name_snapshot', { length: 255 }).notNull(),
  skuCodeSnapshot: varchar('sku_code_snapshot', { length: 100 }).notNull(),
  attributesSnapshot: jsonb('attributes_snapshot'),
  unitPrice: numeric('unit_price', { precision: 18, scale: 2 }).notNull(),
  quantity: integer('quantity').notNull(),
  lineSubtotal: numeric('line_subtotal', { precision: 18, scale: 2 }).notNull(),
});

export const orderStatusHistory = pgTable('order_status_history', {
  historyId: pgBigSerial('history_id'),
  orderId: pgBigInt('order_id').notNull(),
  changedBy: pgBigInt('changed_by'),
  oldStatus: varchar('old_status', { length: 30 }),
  newStatus: varchar('new_status', { length: 30 }).notNull(),
  note: varchar('note', { length: 500 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
});

export const payments = pgTable('payments', {
  paymentId: pgBigSerial('payment_id'),
  orderId: pgBigInt('order_id').notNull(),
  userId: pgBigInt('user_id').notNull(),
  provider: varchar('provider', { length: 40 }).notNull(),
  paymentMethod: varchar('payment_method', { length: 40 }).notNull(),
  amount: numeric('amount', { precision: 18, scale: 2 }).notNull(),
  currency: varchar('currency', { length: 10 }).notNull().default('VND'),
  status: varchar('status', { length: 30 }).notNull().default('PENDING'),
  providerPaymentId: varchar('provider_payment_id', { length: 120 }),
  transferContent: varchar('transfer_content', { length: 120 }),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  idempotencyKey: varchar('idempotency_key', { length: 120 }).notNull(),
  initiatedAt: timestamp('initiated_at', { withTimezone: true }).default(sql`now()`),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).default(sql`now()`),
});

export const paymentLogs = pgTable('payment_logs', {
  logId: pgBigSerial('log_id'),
  gateway: varchar('gateway', { length: 40 }).notNull(),
  rawData: jsonb('raw_data').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
});

export const paymentCallbacks = pgTable('payment_callbacks', {
  callbackId: pgBigSerial('callback_id'),
  paymentId: pgBigInt('payment_id').notNull(),
  provider: varchar('provider', { length: 40 }).notNull(),
  providerEventId: varchar('provider_event_id', { length: 120 }).notNull(),
  eventType: varchar('event_type', { length: 60 }).notNull(),
  payloadSanitized: jsonb('payload_sanitized').notNull(),
  signatureValid: boolean('signature_valid').notNull().default(true),
  processingStatus: varchar('processing_status', { length: 30 }).notNull(),
  errorMessage: varchar('error_message', { length: 500 }),
  receivedAt: timestamp('received_at', { withTimezone: true }).default(sql`now()`),
  processedAt: timestamp('processed_at', { withTimezone: true }),
});

export const shipments = pgTable('shipments', {
  shipmentId: pgBigSerial('shipment_id'),
  uuid: uuid('uuid').defaultRandom().notNull(),
  shipmentCode: varchar('shipment_code', { length: 60 }).notNull(),
  orderId: pgBigInt('order_id').notNull(),
  carrierCode: varchar('carrier_code', { length: 40 }).notNull(),
  serviceType: varchar('service_type', { length: 80 }).notNull(),
  trackingNumber: varchar('tracking_number', { length: 100 }).notNull(),
  shippingFee: numeric('shipping_fee', { precision: 18, scale: 2 }).notNull().default('0'),
  status: varchar('status', { length: 30 }).notNull(),
  orderStatusBeforeShipping: varchar('order_status_before_shipping', { length: 30 }),
  estimatedDeliveryAt: timestamp('estimated_delivery_at', { withTimezone: true }),
  shippedAt: timestamp('shipped_at', { withTimezone: true }),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  recipientSnapshot: jsonb('recipient_snapshot'),
  failureReason: varchar('failure_reason', { length: 500 }),
  idempotencyKey: varchar('idempotency_key', { length: 120 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().default(sql`now()`),
});

export const shipmentItems = pgTable('shipment_items', {
  shipmentItemId: pgBigSerial('shipment_item_id'),
  shipmentId: pgBigInt('shipment_id').notNull(),
  orderItemId: pgBigInt('order_item_id').notNull(),
  skuId: pgBigInt('sku_id').notNull(),
  quantity: integer('quantity').notNull(),
});

export const shipmentStatusHistory = pgTable('shipment_status_history', {
  shipmentHistoryId: pgBigSerial('shipment_history_id'),
  uuid: uuid('uuid').defaultRandom().notNull(),
  shipmentId: pgBigInt('shipment_id').notNull(),
  internalStatus: varchar('internal_status', { length: 40 }).notNull(),
  description: varchar('description', { length: 500 }),
  location: varchar('location', { length: 200 }),
  eventKey: varchar('event_key', { length: 120 }).notNull(),
  occurredAt: timestamp('occurred_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
});

// ============================================================================
// 6. Auctions
// ============================================================================

export const auctions = pgTable('auctions', {
  auctionId: pgBigSerial('auction_id'),
  uuid: uuid('uuid').defaultRandom().notNull(),
  auctionCode: varchar('auction_code', { length: 50 }).notNull(),
  productId: pgBigInt('product_id').notNull(),
  skuId: pgBigInt('sku_id').notNull(),
  sellerId: pgBigInt('seller_id').notNull(),
  startingPrice: numeric('starting_price', { precision: 18, scale: 2 }).notNull(),
  currentPrice: numeric('current_price', { precision: 18, scale: 2 }).notNull(),
  bidIncrement: numeric('bid_increment', { precision: 18, scale: 2 }).notNull(),
  reservePrice: numeric('reserve_price', { precision: 18, scale: 2 }),
  finalPrice: numeric('final_price', { precision: 18, scale: 2 }),
  startAt: timestamp('start_at', { withTimezone: false }).notNull(),
  endAt: timestamp('end_at', { withTimezone: false }).notNull(),
  originalEndAt: timestamp('original_end_at', { withTimezone: false }).notNull(),
  visibility: varchar('visibility', { length: 30 }).notNull().default('PUBLIC'),
  status: varchar('status', { length: 30 }).notNull().default('DRAFT'),
  winnerUserId: pgBigInt('winner_user_id'),
  winningBidId: pgBigInt('winning_bid_id'),
  paymentDeadlineAt: timestamp('payment_deadline_at', { withTimezone: false }),
  cancelledBy: pgBigInt('cancelled_by'),
  cancellationReason: varchar('cancellation_reason', { length: 500 }),
  settledAt: timestamp('settled_at', { withTimezone: false }),
  extensionCount: integer('extension_count').notNull().default(0),
  maxExtensionCount: integer('max_extension_count').notNull().default(10),
  rowVersion: integer('row_version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: false }).notNull().default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: false }).notNull().default(sql`now()`),
});

export const auctionAccess = pgTable('auction_access', {
  accessId: pgBigSerial('access_id'),
  auctionId: pgBigInt('auction_id').notNull(),
  userId: pgBigInt('user_id').notNull(),
});

export const auctionBids = pgTable('auction_bids', {
  bidId: pgBigSerial('bid_id'),
  uuid: uuid('uuid').defaultRandom().notNull(),
  auctionId: pgBigInt('auction_id').notNull(),
  bidderId: pgBigInt('bidder_id').notNull(),
  bidAmount: numeric('bid_amount', { precision: 18, scale: 2 }).notNull(),
  status: varchar('status', { length: 30 }).notNull().default('VALID'),
  idempotencyKey: varchar('idempotency_key', { length: 120 }).notNull(),
  placedAt: timestamp('placed_at', { withTimezone: false }).notNull().default(sql`now()`),
});

export const auctionSettlements = pgTable('auction_settlements', {
  settlementId: pgBigSerial('settlement_id'),
  auctionId: pgBigInt('auction_id').notNull(),
  winnerUserId: pgBigInt('winner_user_id'),
  winningBidId: pgBigInt('winning_bid_id'),
  finalPrice: numeric('final_price', { precision: 18, scale: 2 }),
  orderId: pgBigInt('order_id'),
  status: varchar('status', { length: 30 }).notNull().default('PENDING'),
  paymentDeadlineAt: timestamp('payment_deadline_at', { withTimezone: false }),
  idempotencyKey: varchar('idempotency_key', { length: 120 }),
  settledAt: timestamp('settled_at', { withTimezone: false }),
});

export const auctionStatusHistory = pgTable('auction_status_history', {
  auctionStatusHistoryId: pgBigSerial('auction_status_history_id'),
  auctionId: pgBigInt('auction_id').notNull(),
  oldStatus: varchar('old_status', { length: 30 }),
  newStatus: varchar('new_status', { length: 30 }).notNull(),
  changedBy: pgBigInt('changed_by'),
  reason: varchar('reason', { length: 500 }),
  createdAt: timestamp('created_at', { withTimezone: false }).notNull().default(sql`now()`),
});

// ============================================================================
// 7. Notifications, Outbox & Audit
// ============================================================================

export const notifications = pgTable('notifications', {
  notificationId: pgBigSerial('notification_id'),
  uuid: uuid('uuid').defaultRandom().notNull(),
  userId: pgBigInt('user_id').notNull(),
  eventId: varchar('event_id', { length: 120 }),
  notificationType: varchar('notification_type', { length: 80 }).notNull(),
  channel: varchar('channel', { length: 30 }).notNull().default('IN_APP'),
  title: varchar('title', { length: 255 }).notNull(),
  content: text('content').notNull(),
  status: varchar('status', { length: 30 }).default('SENT'),
  mandatory: boolean('mandatory').default(false),
  relatedEntityType: varchar('related_entity_type', { length: 50 }),
  relatedEntityId: pgBigInt('related_entity_id'),
  retryCount: integer('retry_count').default(0),
  readAt: timestamp('read_at', { withTimezone: false }),
  sentAt: timestamp('sent_at', { withTimezone: false }),
  createdAt: timestamp('created_at', { withTimezone: false }).notNull().default(sql`now()`),
});

export const notificationDeliveryAttempts = pgTable('notification_delivery_attempts', {
  attemptId: pgBigSerial('attempt_id'),
  notificationId: pgBigInt('notification_id').notNull(),
  attemptNumber: integer('attempt_number').notNull().default(1),
  status: varchar('status', { length: 30 }).notNull(),
  providerResponse: text('provider_response'),
  attemptedAt: timestamp('attempted_at', { withTimezone: false }).default(sql`now()`),
});

export const notificationPreferences = pgTable('notification_preferences', {
  preferenceId: pgBigSerial('preference_id'),
  userId: pgBigInt('user_id').notNull(),
  notificationType: varchar('notification_type', { length: 80 }).notNull(),
  channel: varchar('channel', { length: 30 }).notNull(),
  enabled: boolean('enabled').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: false }).default(sql`now()`),
});

export const auditLogs = pgTable('audit_logs', {
  auditLogId: pgBigSerial('audit_log_id'),
  actorUserId: pgBigInt('actor_user_id'),
  action: varchar('action', { length: 100 }).notNull(),
  entityType: varchar('entity_type', { length: 80 }).notNull(),
  entityId: varchar('entity_id', { length: 100 }).notNull(),
  oldValues: text('old_values'),
  newValues: text('new_values'),
  ipAddress: varchar('ip_address', { length: 50 }),
  userAgent: varchar('user_agent', { length: 500 }),
  createdAt: timestamp('created_at', { withTimezone: false }).notNull().default(sql`now()`),
});

export const eventLogs = pgTable('event_logs', {
  eventLogId: pgBigSerial('event_log_id'),
  eventId: varchar('event_id', { length: 120 }).notNull(),
  eventType: varchar('event_type', { length: 120 }).notNull(),
  aggregateType: varchar('aggregate_type', { length: 80 }).notNull(),
  aggregateId: varchar('aggregate_id', { length: 120 }).notNull(),
  operatorUserId: pgBigInt('operator_user_id'),
  message: text('message'),
  payload: text('payload'),
  traceId: varchar('trace_id', { length: 120 }),
  deletedAt: timestamp('deleted_at', { withTimezone: false }),
  occurredAt: timestamp('occurred_at', { withTimezone: false }).notNull().default(sql`now()`),
  createdAt: timestamp('created_at', { withTimezone: false }).default(sql`now()`),
});

export const integrationOutbox = pgTable('integration_outbox', {
  outboxId: pgBigSerial('outbox_id'),
  eventId: uuid('event_id').defaultRandom(),
  eventType: varchar('event_type', { length: 120 }).notNull(),
  aggregateType: varchar('aggregate_type', { length: 80 }).notNull(),
  aggregateId: varchar('aggregate_id', { length: 120 }).notNull(),
  payload: text('payload').notNull(),
  correlationId: varchar('correlation_id', { length: 120 }),
  createdAt: timestamp('created_at', { withTimezone: false }).default(sql`now()`),
});

export const integrationInbox = pgTable('integration_inbox', {
  inboxId: pgBigSerial('inbox_id'),
  eventId: uuid('event_id').notNull(),
  eventType: varchar('event_type', { length: 120 }).notNull(),
  consumer: varchar('consumer', { length: 120 }).notNull(),
  processingStatus: varchar('processing_status', { length: 30 }).notNull().default('PROCESSED'),
  processedAt: timestamp('processed_at', { withTimezone: false }).default(sql`now()`),
});

// ============================================================================
// 11. Buyer <-> Seller Real-time Chat & Auto-Reply
// ============================================================================

export const chatConversations = pgTable('chat_conversations', {
  conversationId: pgBigSerial('conversation_id'),
  uuid: uuid('uuid').defaultRandom().notNull(),
  buyerId: pgBigInt('buyer_id').notNull(),
  sellerId: pgBigInt('seller_id').notNull(),
  lastMessageId: pgBigInt('last_message_id'),
  lastMessagePreview: varchar('last_message_preview', { length: 255 }),
  lastMessageType: varchar('last_message_type', { length: 30 }).default('TEXT'),
  lastMessageSenderId: pgBigInt('last_message_sender_id'),
  lastMessageAt: timestamp('last_message_at', { withTimezone: false }),
  buyerUnreadCount: integer('buyer_unread_count').notNull().default(0),
  sellerUnreadCount: integer('seller_unread_count').notNull().default(0),
  buyerLastReadAt: timestamp('buyer_last_read_at', { withTimezone: false }),
  sellerLastReadAt: timestamp('seller_last_read_at', { withTimezone: false }),
  lastAutoReplyAt: timestamp('last_auto_reply_at', { withTimezone: false }),
  status: varchar('status', { length: 30 }).notNull().default('ACTIVE'),
  createdAt: timestamp('created_at', { withTimezone: false }).notNull().default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: false }).notNull().default(sql`now()`),
});

export const chatMessages = pgTable('chat_messages', {
  messageId: pgBigSerial('message_id'),
  uuid: uuid('uuid').defaultRandom().notNull(),
  conversationId: pgBigInt('conversation_id').notNull(),
  senderId: pgBigInt('sender_id').notNull(),
  messageType: varchar('message_type', { length: 30 }).notNull().default('TEXT'),
  content: text('content'),
  attachmentUrl: text('attachment_url'),
  contextType: varchar('context_type', { length: 30 }),
  contextEntityId: pgBigInt('context_entity_id'),
  contextSnapshot: jsonb('context_snapshot'),
  isAutoReply: boolean('is_auto_reply').notNull().default(false),
  readAt: timestamp('read_at', { withTimezone: false }),
  deletedAt: timestamp('deleted_at', { withTimezone: false }),
  createdAt: timestamp('created_at', { withTimezone: false }).notNull().default(sql`now()`),
});

export const sellerChatSettings = pgTable('seller_chat_settings', {
  sellerId: pgBigInt('seller_id').primaryKey().notNull(),
  autoReplyEnabled: boolean('auto_reply_enabled').notNull().default(false),
  autoReplyMode: varchar('auto_reply_mode', { length: 30 }).notNull().default('OFFLINE_ONLY'),
  workStartTime: varchar('work_start_time', { length: 5 }).notNull().default('08:00'),
  workEndTime: varchar('work_end_time', { length: 5 }).notNull().default('22:00'),
  selectedTemplateCode: varchar('selected_template_code', { length: 50 }).notNull().default('AWAY_DEFAULT'),
  autoReplyMessage: text('auto_reply_message')
    .notNull()
    .default(
      'Chào bạn! Cảm ơn bạn đã nhắn tin cho Shop. Hiện tại mình đang bận hoặc tạm thời ngoại tuyến, mình sẽ phản hồi bạn trong thời gian sớm nhất nhé!',
    ),
  cooldownMinutes: integer('cooldown_minutes').notNull().default(60),
  quickFaqs: jsonb('quick_faqs').notNull().default(sql`'[]'::jsonb`),
  updatedAt: timestamp('updated_at', { withTimezone: false }).notNull().default(sql`now()`),
});

