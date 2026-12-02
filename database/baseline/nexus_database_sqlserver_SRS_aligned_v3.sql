-- Nexus Marketplace database for Microsoft SQL Server (SSMS)
-- Converted from the MySQL design; timestamps updated by application/service logic.
IF DB_ID(N'nexus_marketplace') IS NULL CREATE DATABASE nexus_marketplace;
GO
USE nexus_marketplace;
GO
CREATE TABLE dbo.users (
  user_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  phone VARCHAR(30) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(200) NOT NULL,
  identity_number VARCHAR(50) NOT NULL UNIQUE,
  gender VARCHAR(40) NOT NULL DEFAULT 'UNSPECIFIED',
  date_of_birth DATE NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'ACTIVE',
  reputation_score DECIMAL(8,2) NOT NULL DEFAULT 50,
  trust_level VARCHAR(30) NOT NULL DEFAULT 'STANDARD',
  failed_login_attempts INT NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  deleted_at DATETIME NULL
);
GO
CREATE NONCLUSTERED INDEX idx_users_name ON dbo.users (full_name);
GO
CREATE NONCLUSTERED INDEX idx_users_status ON dbo.users (status);
GO
CREATE TABLE dbo.user_addresses (
  address_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  user_id BIGINT NOT NULL,
  recipient_name VARCHAR(200) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  address_line VARCHAR(255) NOT NULL,
  ward VARCHAR(100),
  district VARCHAR(100),
  province VARCHAR(100),
  postal_code VARCHAR(20),
  country VARCHAR(100) NOT NULL DEFAULT 'Vietnam',
  is_default BIT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(user_id) REFERENCES users(user_id)
);
GO
CREATE NONCLUSTERED INDEX idx_address_user ON dbo.user_addresses (user_id);
GO
CREATE TABLE dbo.roles (
  role_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  role_code VARCHAR(60) NOT NULL UNIQUE,
  role_name VARCHAR(100) NOT NULL,
  description VARCHAR(500),
  is_system_role BIT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  deleted_at DATETIME NULL
);
GO
CREATE TABLE dbo.permissions (
  permission_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  permission_code VARCHAR(100) NOT NULL UNIQUE,
  description VARCHAR(255)
);
GO
CREATE TABLE dbo.role_permissions (
  role_id BIGINT NOT NULL,
  permission_id BIGINT NOT NULL,
  PRIMARY KEY(role_id, permission_id),
  FOREIGN KEY(role_id) REFERENCES roles(role_id),
  FOREIGN KEY(permission_id) REFERENCES permissions(permission_id)
);
GO
CREATE TABLE dbo.user_roles (
  user_id BIGINT NOT NULL,
  role_id BIGINT NOT NULL,
  assigned_by BIGINT NULL,
  assigned_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  PRIMARY KEY(user_id, role_id),
  FOREIGN KEY(user_id) REFERENCES users(user_id),
  FOREIGN KEY(role_id) REFERENCES roles(role_id),
  FOREIGN KEY(assigned_by) REFERENCES users(user_id)
);
GO
CREATE TABLE dbo.user_sessions (
  session_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  user_id BIGINT NOT NULL,
  token_hash VARCHAR(255) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  ip_address VARCHAR(45),
  user_agent VARCHAR(500),
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(user_id) REFERENCES users(user_id)
);
GO
CREATE NONCLUSTERED INDEX idx_session_expiry ON dbo.user_sessions (expires_at);
GO
CREATE TABLE dbo.password_reset_tokens (
  reset_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  user_id BIGINT NOT NULL,
  token_hash VARCHAR(255) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(user_id) REFERENCES users(user_id)
);
GO
CREATE TABLE dbo.categories (
  category_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  parent_category_id BIGINT NULL,
  category_name VARCHAR(150) NOT NULL,
  category_slug VARCHAR(180) NOT NULL UNIQUE,
  description NVARCHAR(MAX),
  sort_order INT NOT NULL DEFAULT 0,
  status VARCHAR(40) NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  deleted_at DATETIME NULL,
  FOREIGN KEY(parent_category_id) REFERENCES categories(category_id)
);
GO
CREATE NONCLUSTERED INDEX idx_category_parent ON dbo.categories (parent_category_id);
GO
CREATE NONCLUSTERED INDEX idx_category_name ON dbo.categories (category_name);
GO
CREATE TABLE dbo.products (
  product_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  seller_id BIGINT NOT NULL,
  category_id BIGINT NOT NULL,
  product_name VARCHAR(255) NOT NULL,
  slug VARCHAR(280) NOT NULL UNIQUE,
  description NVARCHAR(MAX),
  condition_type VARCHAR(40) NOT NULL DEFAULT 'NEW',
  status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
  listing_type VARCHAR(40) NOT NULL DEFAULT 'FIXED_PRICE',
  base_price DECIMAL(14,2) NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL DEFAULT 'VND',
  brand VARCHAR(120),
  weight_grams INT NULL,
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  deleted_at DATETIME NULL,
  FOREIGN KEY(seller_id) REFERENCES users(user_id),
  FOREIGN KEY(category_id) REFERENCES categories(category_id)
);
GO
CREATE NONCLUSTERED INDEX idx_products_seller ON dbo.products (seller_id);
GO
CREATE NONCLUSTERED INDEX idx_products_category ON dbo.products (category_id);
GO
CREATE NONCLUSTERED INDEX idx_products_status_price ON dbo.products (status, base_price);
GO
-- NVARCHAR(MAX) cannot be used as an index key in SQL Server. Index product_name only.
CREATE NONCLUSTERED INDEX idx_products_name ON dbo.products (product_name);
GO
CREATE TABLE dbo.product_images (
  image_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  product_id BIGINT NOT NULL,
  image_url VARCHAR(1000) NOT NULL,
  alt_text VARCHAR(255),
  sort_order INT NOT NULL DEFAULT 0,
  is_primary BIT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(product_id) REFERENCES products(product_id) ON DELETE CASCADE
);
GO
CREATE NONCLUSTERED INDEX idx_product_images ON dbo.product_images (product_id, sort_order);
GO
CREATE TABLE dbo.product_skus (
  sku_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  product_id BIGINT NOT NULL,
  sku_code VARCHAR(100) NOT NULL UNIQUE,
  variant_name VARCHAR(150),
  attributes NVARCHAR(MAX) NULL,
  price DECIMAL(14,2) NOT NULL,
  weight_grams INT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(product_id) REFERENCES products(product_id)
);
GO
CREATE NONCLUSTERED INDEX idx_sku_product ON dbo.product_skus (product_id);
GO
CREATE TABLE dbo.carts (
  cart_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  user_id BIGINT NULL,
  guest_token VARCHAR(128) NULL UNIQUE,
  status VARCHAR(40) NOT NULL DEFAULT 'ACTIVE',
  currency CHAR(3) NOT NULL DEFAULT 'VND',
  expires_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(user_id) REFERENCES users(user_id)
);
GO
CREATE NONCLUSTERED INDEX idx_cart_user_status ON dbo.carts (user_id, status);
GO
CREATE TABLE dbo.cart_items (
  cart_item_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  cart_id BIGINT NOT NULL,
  sku_id BIGINT NOT NULL,
  quantity INT NOT NULL,
  unit_price_snapshot DECIMAL(14,2) NOT NULL,
  added_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(cart_id) REFERENCES carts(cart_id) ON DELETE CASCADE,
  FOREIGN KEY(sku_id) REFERENCES product_skus(sku_id),
  CHECK(quantity > 0)
);
GO
CREATE UNIQUE NONCLUSTERED INDEX uq_cart_sku ON dbo.cart_items (cart_id, sku_id);
GO
CREATE TABLE dbo.promotions (
  promotion_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  code VARCHAR(80) NOT NULL UNIQUE,
  name VARCHAR(180) NOT NULL,
  description NVARCHAR(MAX),
  discount_type VARCHAR(40) NOT NULL,
  discount_value DECIMAL(14,2) NOT NULL DEFAULT 0,
  min_order_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  max_discount_amount DECIMAL(14,2) NULL,
  starts_at DATETIME NOT NULL,
  ends_at DATETIME NOT NULL,
  usage_limit INT NULL,
  usage_count INT NOT NULL DEFAULT 0,
  status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
  created_by BIGINT NULL,
  FOREIGN KEY(created_by) REFERENCES users(user_id)
);
GO
CREATE TABLE dbo.orders (
  order_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  order_code VARCHAR(40) NOT NULL UNIQUE,
  buyer_id BIGINT NOT NULL,
  seller_id BIGINT NOT NULL,
  source_type VARCHAR(40) NOT NULL DEFAULT 'CART',
  auction_id BIGINT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'PENDING_PAYMENT',
  currency CHAR(3) NOT NULL DEFAULT 'VND',
  subtotal DECIMAL(14,2) NOT NULL DEFAULT 0,
  discount_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  tax_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  shipping_fee DECIMAL(14,2) NOT NULL DEFAULT 0,
  total_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  promotion_id BIGINT NULL,
  shipping_recipient VARCHAR(200) NOT NULL,
  shipping_phone VARCHAR(30) NOT NULL,
  shipping_address_snapshot NVARCHAR(MAX) NOT NULL,
  idempotency_key VARCHAR(150) NULL UNIQUE,
  paid_at DATETIME NULL,
  completed_at DATETIME NULL,
  cancelled_at DATETIME NULL,
  cancel_reason VARCHAR(500),
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(buyer_id) REFERENCES users(user_id),
  FOREIGN KEY(seller_id) REFERENCES users(user_id),
  FOREIGN KEY(promotion_id) REFERENCES promotions(promotion_id)
);
GO
CREATE NONCLUSTERED INDEX idx_orders_buyer_date ON dbo.orders (buyer_id, created_at);
GO
CREATE NONCLUSTERED INDEX idx_orders_seller_status ON dbo.orders (seller_id, status);
GO
CREATE TABLE dbo.order_items (
  order_item_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  order_id BIGINT NOT NULL,
  product_id BIGINT NOT NULL,
  sku_id BIGINT NOT NULL,
  product_name_snapshot VARCHAR(255) NOT NULL,
  sku_code_snapshot VARCHAR(100) NOT NULL,
  attributes_snapshot NVARCHAR(MAX) NULL,
  unit_price DECIMAL(14,2) NOT NULL,
  quantity INT NOT NULL,
  line_subtotal DECIMAL(14,2) NOT NULL,
  FOREIGN KEY(order_id) REFERENCES orders(order_id),
  FOREIGN KEY(product_id) REFERENCES products(product_id),
  FOREIGN KEY(sku_id) REFERENCES product_skus(sku_id),
  CHECK(quantity > 0)
);
GO
CREATE TABLE dbo.order_status_history (
  history_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  order_id BIGINT NOT NULL,
  old_status VARCHAR(40),
  new_status VARCHAR(40) NOT NULL,
  changed_by BIGINT NULL,
  note VARCHAR(500),
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(order_id) REFERENCES orders(order_id),
  FOREIGN KEY(changed_by) REFERENCES users(user_id)
);
GO
CREATE NONCLUSTERED INDEX idx_order_history ON dbo.order_status_history (order_id, created_at);
GO
CREATE TABLE dbo.payments (
  payment_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  order_id BIGINT NOT NULL,
  provider VARCHAR(60) NOT NULL DEFAULT 'STRIPE',
  provider_payment_id VARCHAR(180) NULL UNIQUE,
  payment_method VARCHAR(60) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'VND',
  status VARCHAR(40) NOT NULL DEFAULT 'INITIATED',
  idempotency_key VARCHAR(150) NULL UNIQUE,
  provider_response NVARCHAR(MAX) NULL,
  initiated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  confirmed_at DATETIME NULL,
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(order_id) REFERENCES orders(order_id)
);
GO
CREATE NONCLUSTERED INDEX idx_payment_order_status ON dbo.payments (order_id, status);
GO
CREATE TABLE dbo.refunds (
  refund_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  payment_id BIGINT NOT NULL,
  order_id BIGINT NOT NULL,
  requested_by BIGINT NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  reason VARCHAR(500),
  status VARCHAR(40) NOT NULL DEFAULT 'REQUESTED',
  provider_refund_id VARCHAR(180) NULL UNIQUE,
  idempotency_key VARCHAR(150) NULL UNIQUE,
  requested_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  completed_at DATETIME NULL,
  FOREIGN KEY(payment_id) REFERENCES payments(payment_id),
  FOREIGN KEY(order_id) REFERENCES orders(order_id),
  FOREIGN KEY(requested_by) REFERENCES users(user_id)
);
GO
CREATE TABLE dbo.warehouses (
  warehouse_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  warehouse_code VARCHAR(40) NOT NULL UNIQUE,
  warehouse_name VARCHAR(150) NOT NULL,
  address NVARCHAR(MAX) NOT NULL,
  provider_name VARCHAR(120) NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME()
);
GO
CREATE TABLE dbo.inventory (
  inventory_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  sku_id BIGINT NOT NULL,
  warehouse_id BIGINT NOT NULL,
  total_quantity INT NOT NULL DEFAULT 0,
  reserved_quantity INT NOT NULL DEFAULT 0,
  unavailable_quantity INT NOT NULL DEFAULT 0,
  available_quantity AS (total_quantity - reserved_quantity - unavailable_quantity) PERSISTED,
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(sku_id) REFERENCES product_skus(sku_id),
  FOREIGN KEY(warehouse_id) REFERENCES warehouses(warehouse_id),
  CHECK(reserved_quantity + unavailable_quantity <= total_quantity)
);
GO
CREATE UNIQUE NONCLUSTERED INDEX uq_inventory_sku_warehouse ON dbo.inventory (sku_id, warehouse_id);
GO
CREATE TABLE dbo.inventory_reservations (
  reservation_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  sku_id BIGINT NOT NULL,
  warehouse_id BIGINT NOT NULL,
  quantity INT NOT NULL,
  reference_type VARCHAR(40) NOT NULL,
  reference_id BIGINT NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'RESERVED',
  idempotency_key VARCHAR(150) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(sku_id) REFERENCES product_skus(sku_id),
  FOREIGN KEY(warehouse_id) REFERENCES warehouses(warehouse_id),
  CHECK(quantity > 0)
);
GO
CREATE NONCLUSTERED INDEX idx_reservation_expiry ON dbo.inventory_reservations (status, expires_at);
GO
CREATE NONCLUSTERED INDEX idx_reservation_reference ON dbo.inventory_reservations (reference_type, reference_id);
GO
CREATE TABLE dbo.inventory_movements (
  movement_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  sku_id BIGINT NOT NULL,
  warehouse_id BIGINT NOT NULL,
  movement_type VARCHAR(40) NOT NULL,
  quantity_delta INT NOT NULL,
  reference_type VARCHAR(40),
  reference_id BIGINT,
  idempotency_key VARCHAR(150) NOT NULL UNIQUE,
  note VARCHAR(500),
  created_by BIGINT NULL,
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(sku_id) REFERENCES product_skus(sku_id),
  FOREIGN KEY(warehouse_id) REFERENCES warehouses(warehouse_id),
  FOREIGN KEY(created_by) REFERENCES users(user_id)
);
GO
CREATE NONCLUSTERED INDEX idx_inventory_ledger ON dbo.inventory_movements (sku_id, warehouse_id, created_at);
GO
CREATE TABLE dbo.auctions (
  auction_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  auction_code VARCHAR(40) NOT NULL UNIQUE,
  product_id BIGINT NOT NULL,
  sku_id BIGINT NOT NULL,
  seller_id BIGINT NOT NULL,
  starting_price DECIMAL(14,2) NOT NULL,
  current_price DECIMAL(14,2) NOT NULL,
  bid_increment DECIMAL(14,2) NOT NULL,
  reserve_price DECIMAL(14,2) NULL,
  start_at DATETIME NOT NULL,
  end_at DATETIME NOT NULL,
  original_end_at DATETIME NOT NULL,
  visibility VARCHAR(40) NOT NULL DEFAULT 'PUBLIC',
  status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
  winner_user_id BIGINT NULL,
  winning_bid_id BIGINT NULL,
  final_price DECIMAL(14,2) NULL,
  payment_deadline_at DATETIME NULL,
  settled_at DATETIME NULL,
  cancelled_by BIGINT NULL,
  cancellation_reason VARCHAR(500),
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(product_id) REFERENCES products(product_id),
  FOREIGN KEY(sku_id) REFERENCES product_skus(sku_id),
  FOREIGN KEY(seller_id) REFERENCES users(user_id),
  FOREIGN KEY(winner_user_id) REFERENCES users(user_id),
  FOREIGN KEY(cancelled_by) REFERENCES users(user_id),
  CHECK(end_at > start_at)
);
GO
CREATE NONCLUSTERED INDEX idx_auction_status_end ON dbo.auctions (status, end_at);
GO
CREATE NONCLUSTERED INDEX idx_auction_seller ON dbo.auctions (seller_id, status);
GO
CREATE NONCLUSTERED INDEX idx_auction_product ON dbo.auctions (product_id, status);
GO
CREATE TABLE dbo.auction_bids (
  bid_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  auction_id BIGINT NOT NULL,
  bidder_id BIGINT NOT NULL,
  bid_amount DECIMAL(14,2) NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'VALID',
  idempotency_key VARCHAR(150) NOT NULL UNIQUE,
  placed_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(auction_id) REFERENCES auctions(auction_id),
  FOREIGN KEY(bidder_id) REFERENCES users(user_id)
);
GO
CREATE NONCLUSTERED INDEX idx_bids_auction_amount ON dbo.auction_bids (auction_id, bid_amount DESC, placed_at);
GO
CREATE NONCLUSTERED INDEX idx_bids_bidder ON dbo.auction_bids (bidder_id, placed_at);
GO
CREATE TABLE dbo.auction_settlements (
  settlement_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  auction_id BIGINT NOT NULL UNIQUE,
  winner_user_id BIGINT NULL,
  winning_bid_id BIGINT NULL,
  final_price DECIMAL(14,2) NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'PENDING',
  order_id BIGINT NULL,
  payment_deadline_at DATETIME NULL,
  idempotency_key VARCHAR(150) NOT NULL UNIQUE,
  settled_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(auction_id) REFERENCES auctions(auction_id),
  FOREIGN KEY(winner_user_id) REFERENCES users(user_id),
  FOREIGN KEY(winning_bid_id) REFERENCES auction_bids(bid_id),
  FOREIGN KEY(order_id) REFERENCES orders(order_id)
);
GO
CREATE TABLE dbo.shipments (
  shipment_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  shipment_code VARCHAR(40) NOT NULL UNIQUE,
  order_id BIGINT NOT NULL,
  warehouse_id BIGINT NOT NULL,
  carrier_code VARCHAR(30) NOT NULL,
  service_type VARCHAR(80),
  carrier_shipment_id VARCHAR(180) NULL,
  tracking_number VARCHAR(180) NULL,
  shipping_fee DECIMAL(14,2) NOT NULL DEFAULT 0,
  status VARCHAR(40) NOT NULL DEFAULT 'PENDING',
  estimated_delivery_at DATETIME NULL,
  shipped_at DATETIME NULL,
  delivered_at DATETIME NULL,
  recipient_snapshot NVARCHAR(MAX) NOT NULL,
  last_carrier_payload NVARCHAR(MAX) NULL,
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(order_id) REFERENCES orders(order_id),
  FOREIGN KEY(warehouse_id) REFERENCES warehouses(warehouse_id)
);
GO
CREATE NONCLUSTERED INDEX idx_shipment_order ON dbo.shipments (order_id);
GO
CREATE NONCLUSTERED INDEX idx_shipment_tracking ON dbo.shipments (tracking_number);
GO
CREATE TABLE dbo.shipment_status_history (
  shipment_history_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  shipment_id BIGINT NOT NULL,
  carrier_status VARCHAR(100),
  internal_status VARCHAR(40) NOT NULL,
  description VARCHAR(500),
  location VARCHAR(255),
  event_key VARCHAR(180) NULL UNIQUE,
  occurred_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(shipment_id) REFERENCES shipments(shipment_id)
);
GO
CREATE NONCLUSTERED INDEX idx_shipment_history ON dbo.shipment_status_history (shipment_id, created_at);
GO
CREATE TABLE dbo.ratings (
  rating_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  transaction_type VARCHAR(40) NOT NULL,
  order_id BIGINT NULL,
  auction_id BIGINT NULL,
  rater_id BIGINT NOT NULL,
  ratee_id BIGINT NOT NULL,
  score TINYINT NOT NULL,
  comment NVARCHAR(MAX),
  status VARCHAR(40) NOT NULL DEFAULT 'VISIBLE',
  submitted_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(order_id) REFERENCES orders(order_id),
  FOREIGN KEY(auction_id) REFERENCES auctions(auction_id),
  FOREIGN KEY(rater_id) REFERENCES users(user_id),
  FOREIGN KEY(ratee_id) REFERENCES users(user_id),
  CHECK(score BETWEEN 1 AND 5),
  CHECK(rater_id <> ratee_id),
  CHECK((transaction_type='ORDER' AND order_id IS NOT NULL) OR (transaction_type='AUCTION' AND auction_id IS NOT NULL))
);
GO
CREATE UNIQUE NONCLUSTERED INDEX uq_order_rating ON dbo.ratings (order_id, rater_id, ratee_id);
GO
CREATE UNIQUE NONCLUSTERED INDEX uq_auction_rating ON dbo.ratings (auction_id, rater_id, ratee_id);
GO
CREATE NONCLUSTERED INDEX idx_rating_ratee ON dbo.ratings (ratee_id, submitted_at);
GO
CREATE TABLE dbo.reputation_summaries (
  user_id BIGINT PRIMARY KEY,
  reputation_score DECIMAL(8,2) NOT NULL DEFAULT 50,
  trust_level VARCHAR(30) NOT NULL DEFAULT 'STANDARD',
  total_transactions INT NOT NULL DEFAULT 0,
  successful_transactions INT NOT NULL DEFAULT 0,
  failed_transactions INT NOT NULL DEFAULT 0,
  auctions_won INT NOT NULL DEFAULT 0,
  auctions_lost INT NOT NULL DEFAULT 0,
  average_rating DECIMAL(3,2) NULL,
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(user_id) REFERENCES users(user_id)
);
GO
CREATE TABLE dbo.reputation_penalties (
  penalty_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  user_id BIGINT NOT NULL,
  penalty_type VARCHAR(80) NOT NULL,
  points_delta DECIMAL(8,2) NOT NULL,
  reason VARCHAR(500) NOT NULL,
  reference_type VARCHAR(40),
  reference_id BIGINT,
  applied_by BIGINT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  revoked_at DATETIME NULL,
  FOREIGN KEY(user_id) REFERENCES users(user_id),
  FOREIGN KEY(applied_by) REFERENCES users(user_id)
);
GO
CREATE NONCLUSTERED INDEX idx_penalty_user ON dbo.reputation_penalties (user_id, created_at);
GO
CREATE TABLE dbo.disputes (
  dispute_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  dispute_code VARCHAR(40) NOT NULL UNIQUE,
  opened_by BIGINT NOT NULL,
  against_user_id BIGINT NOT NULL,
  order_id BIGINT NULL,
  auction_id BIGINT NULL,
  rating_id BIGINT NULL,
  subject VARCHAR(200) NOT NULL,
  description NVARCHAR(MAX) NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'OPEN',
  resolution NVARCHAR(MAX),
  assigned_to BIGINT NULL,
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  resolved_at DATETIME NULL,
  FOREIGN KEY(opened_by) REFERENCES users(user_id),
  FOREIGN KEY(against_user_id) REFERENCES users(user_id),
  FOREIGN KEY(order_id) REFERENCES orders(order_id),
  FOREIGN KEY(auction_id) REFERENCES auctions(auction_id),
  FOREIGN KEY(rating_id) REFERENCES ratings(rating_id),
  FOREIGN KEY(assigned_to) REFERENCES users(user_id)
);
GO
CREATE TABLE dbo.notification_preferences (
  preference_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  user_id BIGINT NOT NULL,
  notification_type VARCHAR(80) NOT NULL,
  channel VARCHAR(40) NOT NULL,
  enabled BIT NOT NULL DEFAULT 1,
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(user_id) REFERENCES users(user_id)
);
GO
CREATE UNIQUE NONCLUSTERED INDEX uq_user_notification_pref ON dbo.notification_preferences (user_id, notification_type, channel);
GO
CREATE TABLE dbo.notifications (
  notification_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  user_id BIGINT NOT NULL,
  event_id VARCHAR(100) NULL,
  notification_type VARCHAR(80) NOT NULL,
  channel VARCHAR(40) NOT NULL,
  title VARCHAR(255) NOT NULL,
  content NVARCHAR(MAX) NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'PENDING',
  mandatory BIT NOT NULL DEFAULT 0,
  related_entity_type VARCHAR(50),
  related_entity_id BIGINT,
  scheduled_at DATETIME NULL,
  sent_at DATETIME NULL,
  read_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(user_id) REFERENCES users(user_id)
);
GO
CREATE NONCLUSTERED INDEX idx_notifications_user ON dbo.notifications (user_id, created_at);
GO
CREATE NONCLUSTERED INDEX idx_notifications_delivery ON dbo.notifications (status, created_at);
GO
CREATE TABLE dbo.notification_delivery_attempts (
  attempt_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  notification_id BIGINT NOT NULL,
  attempt_number INT NOT NULL,
  status VARCHAR(40) NOT NULL,
  provider_response NVARCHAR(MAX) NULL,
  error_message NVARCHAR(MAX) NULL,
  attempted_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(notification_id) REFERENCES notifications(notification_id)
);
GO
CREATE UNIQUE NONCLUSTERED INDEX uq_notification_attempt ON dbo.notification_delivery_attempts (notification_id, attempt_number);
GO
CREATE TABLE dbo.event_logs (
  event_log_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  event_id VARCHAR(100) NOT NULL,
  event_type VARCHAR(120) NOT NULL,
  aggregate_type VARCHAR(80),
  aggregate_id VARCHAR(100),
  operator_user_id BIGINT NULL,
  message NVARCHAR(MAX) NOT NULL,
  payload NVARCHAR(MAX) NULL,
  correlation_id VARCHAR(120) NULL,
  occurred_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(operator_user_id) REFERENCES users(user_id)
);
GO
CREATE NONCLUSTERED INDEX idx_event_type_date ON dbo.event_logs (event_type, created_at);
GO
CREATE NONCLUSTERED INDEX idx_event_aggregate ON dbo.event_logs (aggregate_type, aggregate_id);
GO
CREATE NONCLUSTERED INDEX idx_event_correlation ON dbo.event_logs (correlation_id);
GO
CREATE TABLE dbo.audit_logs (
  audit_log_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  actor_user_id BIGINT NULL,
  action VARCHAR(120) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id VARCHAR(100) NOT NULL,
  old_values NVARCHAR(MAX) NULL,
  new_values NVARCHAR(MAX) NULL,
  ip_address VARCHAR(45),
  user_agent VARCHAR(500),
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(actor_user_id) REFERENCES users(user_id)
);
GO
CREATE NONCLUSTERED INDEX idx_audit_actor ON dbo.audit_logs (actor_user_id, created_at);
GO
CREATE NONCLUSTERED INDEX idx_audit_entity ON dbo.audit_logs (entity_type, entity_id, created_at);
GO
CREATE TABLE dbo.system_configs (
  config_key VARCHAR(120) PRIMARY KEY,
  config_value NVARCHAR(MAX) NOT NULL,
  description VARCHAR(500),
  is_secret BIT NOT NULL DEFAULT 0,
  updated_by BIGINT NULL,
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(updated_by) REFERENCES users(user_id)
);
GO
CREATE TABLE dbo.system_health_checks (
  health_check_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  component_name VARCHAR(120) NOT NULL,
  status VARCHAR(40) NOT NULL,
  latency_ms INT NULL,
  details NVARCHAR(MAX) NULL,
  checked_at DATETIME NOT NULL DEFAULT SYSDATETIME()
);
GO
CREATE NONCLUSTERED INDEX idx_health_component ON dbo.system_health_checks (component_name, checked_at);
GO
CREATE TABLE dbo.support_requests (
  request_id BIGINT IDENTITY(1,1) PRIMARY KEY,
  request_code VARCHAR(40) NOT NULL UNIQUE,
  requester_id BIGINT NOT NULL,
  assigned_to BIGINT NULL,
  subject VARCHAR(200) NOT NULL,
  description NVARCHAR(MAX) NOT NULL,
  priority VARCHAR(40) NOT NULL DEFAULT 'NORMAL',
  status VARCHAR(40) NOT NULL DEFAULT 'OPEN',
  created_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME NOT NULL DEFAULT SYSDATETIME(),
  FOREIGN KEY(requester_id) REFERENCES users(user_id),
  FOREIGN KEY(assigned_to) REFERENCES users(user_id)
);
GO
-- Seed standard roles (safe to rerun)
IF NOT EXISTS (SELECT 1 FROM dbo.roles WHERE role_code='ADMIN') INSERT INTO dbo.roles(role_code, role_name, description, is_system_role) VALUES ('ADMIN','Administrator','Platform governance and administration',1);
IF NOT EXISTS (SELECT 1 FROM dbo.roles WHERE role_code='SELLER') INSERT INTO dbo.roles(role_code, role_name, description, is_system_role) VALUES ('SELLER','Seller','Manage products, inventory, orders and auctions',1);
IF NOT EXISTS (SELECT 1 FROM dbo.roles WHERE role_code='BUYER') INSERT INTO dbo.roles(role_code, role_name, description, is_system_role) VALUES ('BUYER','Buyer','Browse, purchase, bid and review',1);
IF NOT EXISTS (SELECT 1 FROM dbo.roles WHERE role_code='SUPPORT') INSERT INTO dbo.roles(role_code, role_name, description, is_system_role) VALUES ('SUPPORT','Support Staff','Handle inquiries, complaints and disputes',1);
IF NOT EXISTS (SELECT 1 FROM dbo.roles WHERE role_code='USER') INSERT INTO dbo.roles(role_code, role_name, description, is_system_role) VALUES ('USER','Default User','Default role for self-registration',1);
GO

-- Seed system configuration (safe to rerun)
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'SYSTEM_ENV') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'SYSTEM_ENV', N'"DEV"', N'DEV / STAGING / PROD');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'SYSTEM_TIMEZONE') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'SYSTEM_TIMEZONE', N'"UTC"', N'System default time zone');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'SESSION_TIMEOUT_MINUTES') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'SESSION_TIMEOUT_MINUTES', '30', N'User session timeout');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'MAX_LOGIN_ATTEMPTS') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'MAX_LOGIN_ATTEMPTS', '5', N'Maximum failed login attempts');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'ACCESS_TOKEN_EXPIRY_MINUTES') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'ACCESS_TOKEN_EXPIRY_MINUTES', '60', N'Access token expiry');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'ALLOW_SELF_REGISTRATION') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'ALLOW_SELF_REGISTRATION', 'true', N'Allow self registration');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'MAX_PRODUCT_IMAGES') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'MAX_PRODUCT_IMAGES', '5', N'Maximum images per product');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'CATEGORY_MAX_LEVEL') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'CATEGORY_MAX_LEVEL', '3', N'Maximum category hierarchy depth');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'MAX_ACTIVE_CART_PER_USER') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'MAX_ACTIVE_CART_PER_USER', '1', N'Maximum active cart per user');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'CART_EXPIRATION_DAYS') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'CART_EXPIRATION_DAYS', '7', N'Cart expiration');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'CHECKOUT_PRICE_REVALIDATION') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'CHECKOUT_PRICE_REVALIDATION', 'true', N'Recalculate price at checkout');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'PAYMENT_RETRY_LIMIT') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'PAYMENT_RETRY_LIMIT', '3', N'Payment retry attempts');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'AUCTION_MIN_DURATION_MINUTES') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'AUCTION_MIN_DURATION_MINUTES', '60', N'Minimum auction duration');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'AUCTION_MAX_DURATION_HOURS') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'AUCTION_MAX_DURATION_HOURS', '168', N'Maximum auction duration');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'DEFAULT_BID_INCREMENT') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'DEFAULT_BID_INCREMENT', '10', N'Default bid increment');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'MAX_ACTIVE_AUCTIONS_PER_SELLER') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'MAX_ACTIVE_AUCTIONS_PER_SELLER', '5', N'Max active auctions per seller');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'ANTI_SNIPING_ENABLED') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'ANTI_SNIPING_ENABLED', 'true', N'Enable anti-sniping');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'ANTI_SNIPING_EXTENSION_MINUTES') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'ANTI_SNIPING_EXTENSION_MINUTES', '5', N'Anti-sniping extension');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'AUCTION_PAYMENT_DEADLINE_HOURS') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'AUCTION_PAYMENT_DEADLINE_HOURS', '24', N'Winner payment deadline');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'INVENTORY_RESERVATION_TIMEOUT_MINUTES') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'INVENTORY_RESERVATION_TIMEOUT_MINUTES', '30', N'Inventory reservation timeout');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'ALLOW_OVERSELL') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'ALLOW_OVERSELL', 'false', N'Allow overselling');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'SUPPORTED_CARRIERS') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'SUPPORTED_CARRIERS', N'["GHN","GHTK"]', N'Supported shipping carriers');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'DEFAULT_CARRIER') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'DEFAULT_CARRIER', N'"GHN"', N'Default shipping carrier');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'EMAIL_NOTIFICATION_ENABLED') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'EMAIL_NOTIFICATION_ENABLED', 'true', N'Enable email notifications');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'PUSH_NOTIFICATION_ENABLED') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'PUSH_NOTIFICATION_ENABLED', 'true', N'Enable push notifications');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'SMS_NOTIFICATION_ENABLED') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'SMS_NOTIFICATION_ENABLED', 'false', N'Enable SMS notifications');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'MIN_REPUTATION_TO_BID') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'MIN_REPUTATION_TO_BID', '40', N'Minimum reputation score to bid');
IF NOT EXISTS (SELECT 1 FROM dbo.system_configs WHERE config_key=N'MIN_REPUTATION_TO_SELL') INSERT INTO dbo.system_configs(config_key, config_value, description) VALUES (N'MIN_REPUTATION_TO_SELL', '50', N'Minimum reputation score to create auction');
GO

-- Notes:
-- 1. SQL Server uses VARCHAR for enum-like values; validate allowed values in application logic or add CHECK constraints.
-- 2. Updated_at columns do not auto-update as in MySQL; update them in application queries or add triggers.
-- 3. MySQL FULLTEXT was converted to a normal index; configure SQL Server Full-Text Search separately if needed.
-- 4. Enforce transactional bid concurrency, stock reservations, auction settlement and rating eligibility in backend logic.

/* ============================================================================
   PROJECT NEXUS — SRS ALIGNMENT PATCH v3
   Appended to the original schema so this file can be run as a complete setup.

   IMPORTANT ARCHITECTURE NOTE:
   SRS §4.1 requires each service to own its data and forbids direct access to
   another service's database/schema. This consolidated SQL Server database is
   suitable for a modular-monolith/course implementation. For strict
   microservice deployment, split the tables by bounded context and replace
   cross-context FKs with API/event references.
   ============================================================================ */

/* ---------------------------------------------------------------------------
   1) IAM / SECURITY HARDENING
   --------------------------------------------------------------------------- */

-- SRS Login says username + password. Keep email/phone and add an optional username.
IF COL_LENGTH('dbo.users', 'username') IS NULL
BEGIN
    ALTER TABLE dbo.users ADD username VARCHAR(100) NULL;
END;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'uq_users_username' AND object_id = OBJECT_ID('dbo.users'))
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX uq_users_username ON dbo.users(username) WHERE username IS NOT NULL;
END;
GO

-- OAuth2/JWT refresh-token support required by SRS §5.4.
IF OBJECT_ID('dbo.refresh_tokens', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.refresh_tokens (
      refresh_token_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      user_id BIGINT NOT NULL,
      token_hash VARCHAR(255) NOT NULL UNIQUE,
      session_id BIGINT NULL,
      issued_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      expires_at DATETIME2 NOT NULL,
      revoked_at DATETIME2 NULL,
      replaced_by_token_id BIGINT NULL,
      ip_address VARCHAR(45) NULL,
      user_agent VARCHAR(500) NULL,
      FOREIGN KEY(user_id) REFERENCES dbo.users(user_id),
      FOREIGN KEY(session_id) REFERENCES dbo.user_sessions(session_id),
      FOREIGN KEY(replaced_by_token_id) REFERENCES dbo.refresh_tokens(refresh_token_id),
      CHECK(expires_at > issued_at)
    );
    CREATE NONCLUSTERED INDEX idx_refresh_token_user ON dbo.refresh_tokens(user_id, expires_at);
END;
GO

-- Detailed login tracking supports MAX_LOGIN_ATTEMPTS and auditing.
IF OBJECT_ID('dbo.login_attempts', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.login_attempts (
      login_attempt_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      user_id BIGINT NULL,
      login_identifier VARCHAR(255) NOT NULL,
      succeeded BIT NOT NULL,
      failure_reason VARCHAR(120) NULL,
      ip_address VARCHAR(45) NULL,
      user_agent VARCHAR(500) NULL,
      attempted_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      FOREIGN KEY(user_id) REFERENCES dbo.users(user_id)
    );
    CREATE NONCLUSTERED INDEX idx_login_attempt_identifier ON dbo.login_attempts(login_identifier, attempted_at DESC);
    CREATE NONCLUSTERED INDEX idx_login_attempt_user ON dbo.login_attempts(user_id, attempted_at DESC);
END;
GO

/* ---------------------------------------------------------------------------
   2) REPUTATION COMPLETENESS
   --------------------------------------------------------------------------- */

IF OBJECT_ID('dbo.reputation_adjustments', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.reputation_adjustments (
      adjustment_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      user_id BIGINT NOT NULL,
      old_score DECIMAL(8,2) NULL,
      new_score DECIMAL(8,2) NOT NULL,
      points_delta DECIMAL(8,2) NOT NULL,
      reason VARCHAR(500) NOT NULL,
      adjusted_by BIGINT NOT NULL,
      created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      FOREIGN KEY(user_id) REFERENCES dbo.users(user_id),
      FOREIGN KEY(adjusted_by) REFERENCES dbo.users(user_id)
    );
    CREATE NONCLUSTERED INDEX idx_reputation_adjustment_user ON dbo.reputation_adjustments(user_id, created_at DESC);
END;
GO

-- Fix SQL Server NULL behavior for transaction-specific one-rating-per-party rules.
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'uq_order_rating' AND object_id = OBJECT_ID('dbo.ratings'))
    DROP INDEX uq_order_rating ON dbo.ratings;
GO
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'uq_auction_rating' AND object_id = OBJECT_ID('dbo.ratings'))
    DROP INDEX uq_auction_rating ON dbo.ratings;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'uq_order_rating_filtered' AND object_id = OBJECT_ID('dbo.ratings'))
    CREATE UNIQUE NONCLUSTERED INDEX uq_order_rating_filtered
      ON dbo.ratings(order_id, rater_id, ratee_id)
      WHERE order_id IS NOT NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'uq_auction_rating_filtered' AND object_id = OBJECT_ID('dbo.ratings'))
    CREATE UNIQUE NONCLUSTERED INDEX uq_auction_rating_filtered
      ON dbo.ratings(auction_id, rater_id, ratee_id)
      WHERE auction_id IS NOT NULL;
GO

IF COL_LENGTH('dbo.ratings', 'is_disputed') IS NULL
    ALTER TABLE dbo.ratings ADD is_disputed BIT NOT NULL CONSTRAINT DF_ratings_is_disputed DEFAULT 0;
GO

/* ---------------------------------------------------------------------------
   3) EVENT LOG / NOTIFICATION TRACEABILITY
   --------------------------------------------------------------------------- */

IF COL_LENGTH('dbo.event_logs', 'deleted_at') IS NULL
    ALTER TABLE dbo.event_logs ADD deleted_at DATETIME2 NULL;
GO
IF COL_LENGTH('dbo.event_logs', 'trace_id') IS NULL
    ALTER TABLE dbo.event_logs ADD trace_id VARCHAR(120) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='idx_event_trace' AND object_id=OBJECT_ID('dbo.event_logs'))
    CREATE NONCLUSTERED INDEX idx_event_trace ON dbo.event_logs(trace_id);
GO

IF COL_LENGTH('dbo.notifications', 'retry_count') IS NULL
    ALTER TABLE dbo.notifications ADD retry_count INT NOT NULL CONSTRAINT DF_notifications_retry_count DEFAULT 0;
GO
IF COL_LENGTH('dbo.notifications', 'last_error') IS NULL
    ALTER TABLE dbo.notifications ADD last_error NVARCHAR(1000) NULL;
GO

/* ---------------------------------------------------------------------------
   4) CATALOG / DISCOVERY SUPPORT
   --------------------------------------------------------------------------- */

IF COL_LENGTH('dbo.products', 'view_count') IS NULL
    ALTER TABLE dbo.products ADD view_count BIGINT NOT NULL CONSTRAINT DF_products_view_count DEFAULT 0;
GO
IF COL_LENGTH('dbo.products', 'sold_count') IS NULL
    ALTER TABLE dbo.products ADD sold_count BIGINT NOT NULL CONSTRAINT DF_products_sold_count DEFAULT 0;
GO
IF COL_LENGTH('dbo.products', 'published_at') IS NULL
    ALTER TABLE dbo.products ADD published_at DATETIME2 NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='idx_products_discovery' AND object_id=OBJECT_ID('dbo.products'))
    CREATE NONCLUSTERED INDEX idx_products_discovery ON dbo.products(status, sold_count DESC, view_count DESC, created_at DESC);
GO

/* ---------------------------------------------------------------------------
   5) PROMOTION / DISCOUNT-CODE SCOPE COMPLETENESS
   --------------------------------------------------------------------------- */

IF OBJECT_ID('dbo.promotion_usages', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.promotion_usages (
      promotion_usage_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      promotion_id BIGINT NOT NULL,
      user_id BIGINT NOT NULL,
      order_id BIGINT NOT NULL,
      discount_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
      used_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      FOREIGN KEY(promotion_id) REFERENCES dbo.promotions(promotion_id),
      FOREIGN KEY(user_id) REFERENCES dbo.users(user_id),
      FOREIGN KEY(order_id) REFERENCES dbo.orders(order_id),
      UNIQUE(promotion_id, order_id)
    );
    CREATE NONCLUSTERED INDEX idx_promotion_usage_user ON dbo.promotion_usages(user_id, used_at DESC);
END;
GO

/* ---------------------------------------------------------------------------
   6) SHOPPING CART / CHECKOUT CONSISTENCY
   --------------------------------------------------------------------------- */

-- A cart belongs to either an authenticated user or a guest, not both/neither.
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name='CK_carts_owner')
BEGIN
    ALTER TABLE dbo.carts WITH NOCHECK ADD CONSTRAINT CK_carts_owner
    CHECK ((user_id IS NOT NULL AND guest_token IS NULL) OR (user_id IS NULL AND guest_token IS NOT NULL));
END;
GO

-- SRS: each user has at most one ACTIVE cart.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='uq_active_cart_per_user' AND object_id=OBJECT_ID('dbo.carts'))
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX uq_active_cart_per_user
      ON dbo.carts(user_id)
      WHERE user_id IS NOT NULL AND status='ACTIVE';
END;
GO

IF OBJECT_ID('dbo.checkout_sessions', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.checkout_sessions (
      checkout_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      cart_id BIGINT NOT NULL,
      user_id BIGINT NOT NULL,
      idempotency_key VARCHAR(150) NOT NULL UNIQUE,
      shipping_address_snapshot NVARCHAR(MAX) NOT NULL,
      payment_method VARCHAR(60) NOT NULL,
      subtotal DECIMAL(14,2) NOT NULL,
      discount_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
      tax_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
      shipping_fee DECIMAL(14,2) NOT NULL DEFAULT 0,
      final_total DECIMAL(14,2) NOT NULL,
      status VARCHAR(40) NOT NULL DEFAULT 'STARTED',
      expires_at DATETIME2 NOT NULL,
      completed_at DATETIME2 NULL,
      created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      FOREIGN KEY(cart_id) REFERENCES dbo.carts(cart_id),
      FOREIGN KEY(user_id) REFERENCES dbo.users(user_id),
      CHECK(expires_at > created_at)
    );
    CREATE NONCLUSTERED INDEX idx_checkout_user_status ON dbo.checkout_sessions(user_id, status, created_at DESC);
END;
GO

/* ---------------------------------------------------------------------------
   7) ORDER / PAYMENT / REFUND / INVOICE COMPLETENESS
   --------------------------------------------------------------------------- */

IF COL_LENGTH('dbo.orders', 'checkout_id') IS NULL
    ALTER TABLE dbo.orders ADD checkout_id BIGINT NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name='FK_orders_checkout')
    ALTER TABLE dbo.orders ADD CONSTRAINT FK_orders_checkout FOREIGN KEY(checkout_id) REFERENCES dbo.checkout_sessions(checkout_id);
GO

IF OBJECT_ID('dbo.payment_callbacks', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.payment_callbacks (
      callback_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      payment_id BIGINT NULL,
      provider VARCHAR(60) NOT NULL,
      provider_event_id VARCHAR(180) NOT NULL,
      event_type VARCHAR(100) NOT NULL,
      payload_sanitized NVARCHAR(MAX) NULL,
      signature_valid BIT NULL,
      processing_status VARCHAR(40) NOT NULL DEFAULT 'RECEIVED',
      error_message NVARCHAR(1000) NULL,
      received_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      processed_at DATETIME2 NULL,
      FOREIGN KEY(payment_id) REFERENCES dbo.payments(payment_id),
      UNIQUE(provider, provider_event_id)
    );
    CREATE NONCLUSTERED INDEX idx_payment_callback_status ON dbo.payment_callbacks(processing_status, received_at);
END;
GO

IF OBJECT_ID('dbo.payment_attempts', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.payment_attempts (
      payment_attempt_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      payment_id BIGINT NOT NULL,
      attempt_number INT NOT NULL,
      status VARCHAR(40) NOT NULL,
      provider_reference VARCHAR(180) NULL,
      error_code VARCHAR(100) NULL,
      error_message NVARCHAR(1000) NULL,
      attempted_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      FOREIGN KEY(payment_id) REFERENCES dbo.payments(payment_id),
      UNIQUE(payment_id, attempt_number)
    );
END;
GO

IF OBJECT_ID('dbo.refund_status_history', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.refund_status_history (
      refund_history_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      refund_id BIGINT NOT NULL,
      old_status VARCHAR(40) NULL,
      new_status VARCHAR(40) NOT NULL,
      changed_by BIGINT NULL,
      note VARCHAR(500) NULL,
      created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      FOREIGN KEY(refund_id) REFERENCES dbo.refunds(refund_id),
      FOREIGN KEY(changed_by) REFERENCES dbo.users(user_id)
    );
    CREATE NONCLUSTERED INDEX idx_refund_history ON dbo.refund_status_history(refund_id, created_at DESC);
END;
GO

IF OBJECT_ID('dbo.invoices', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.invoices (
      invoice_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      order_id BIGINT NOT NULL UNIQUE,
      invoice_number VARCHAR(60) NOT NULL UNIQUE,
      document_url VARCHAR(1000) NULL,
      document_hash VARCHAR(128) NULL,
      issued_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      sent_at DATETIME2 NULL,
      FOREIGN KEY(order_id) REFERENCES dbo.orders(order_id)
    );
END;
GO

-- Generic API idempotency registry for critical operations.
IF OBJECT_ID('dbo.idempotency_records', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.idempotency_records (
      idempotency_record_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      idempotency_key VARCHAR(150) NOT NULL,
      operation VARCHAR(100) NOT NULL,
      request_hash VARCHAR(128) NULL,
      resource_type VARCHAR(80) NULL,
      resource_id VARCHAR(100) NULL,
      response_code INT NULL,
      response_body NVARCHAR(MAX) NULL,
      status VARCHAR(40) NOT NULL DEFAULT 'PROCESSING',
      expires_at DATETIME2 NULL,
      created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      completed_at DATETIME2 NULL,
      UNIQUE(operation, idempotency_key)
    );
    CREATE NONCLUSTERED INDEX idx_idempotency_expiry ON dbo.idempotency_records(expires_at);
END;
GO

/* ---------------------------------------------------------------------------
   8) AUCTION COMPLETENESS / CONCURRENCY / RESTRICTED ACCESS
   --------------------------------------------------------------------------- */

IF COL_LENGTH('dbo.auctions', 'extension_count') IS NULL
    ALTER TABLE dbo.auctions ADD extension_count INT NOT NULL CONSTRAINT DF_auction_extension_count DEFAULT 0;
GO
IF COL_LENGTH('dbo.auctions', 'max_extension_count') IS NULL
    ALTER TABLE dbo.auctions ADD max_extension_count INT NOT NULL CONSTRAINT DF_auction_max_extension_count DEFAULT 10;
GO
IF COL_LENGTH('dbo.auctions', 'row_version') IS NULL
    ALTER TABLE dbo.auctions ADD row_version ROWVERSION;
GO

IF OBJECT_ID('dbo.auction_access', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.auction_access (
      auction_access_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      auction_id BIGINT NOT NULL,
      user_id BIGINT NOT NULL,
      access_type VARCHAR(40) NOT NULL DEFAULT 'PARTICIPANT',
      granted_by BIGINT NULL,
      granted_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      FOREIGN KEY(auction_id) REFERENCES dbo.auctions(auction_id),
      FOREIGN KEY(user_id) REFERENCES dbo.users(user_id),
      FOREIGN KEY(granted_by) REFERENCES dbo.users(user_id),
      UNIQUE(auction_id, user_id, access_type)
    );
END;
GO

IF OBJECT_ID('dbo.auction_status_history', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.auction_status_history (
      auction_status_history_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      auction_id BIGINT NOT NULL,
      old_status VARCHAR(40) NULL,
      new_status VARCHAR(40) NOT NULL,
      changed_by BIGINT NULL,
      reason VARCHAR(500) NULL,
      created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      FOREIGN KEY(auction_id) REFERENCES dbo.auctions(auction_id),
      FOREIGN KEY(changed_by) REFERENCES dbo.users(user_id)
    );
    CREATE NONCLUSTERED INDEX idx_auction_history ON dbo.auction_status_history(auction_id, created_at DESC);
END;
GO

-- Complete circular relationships after both sides exist.
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name='FK_auctions_winning_bid')
    ALTER TABLE dbo.auctions ADD CONSTRAINT FK_auctions_winning_bid FOREIGN KEY(winning_bid_id) REFERENCES dbo.auction_bids(bid_id);
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name='FK_orders_auction')
    ALTER TABLE dbo.orders ADD CONSTRAINT FK_orders_auction FOREIGN KEY(auction_id) REFERENCES dbo.auctions(auction_id);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='uq_order_per_auction' AND object_id=OBJECT_ID('dbo.orders'))
    CREATE UNIQUE NONCLUSTERED INDEX uq_order_per_auction ON dbo.orders(auction_id) WHERE auction_id IS NOT NULL;
GO

/* ---------------------------------------------------------------------------
   9) FULFILLMENT: ALLOCATION / PICK / PACK / SHIP / CARRIERS / QUOTES
   --------------------------------------------------------------------------- */

IF OBJECT_ID('dbo.carriers', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.carriers (
      carrier_code VARCHAR(30) PRIMARY KEY,
      carrier_name VARCHAR(120) NOT NULL,
      adapter_type VARCHAR(120) NOT NULL,
      status VARCHAR(40) NOT NULL DEFAULT 'ACTIVE',
      api_base_url VARCHAR(500) NULL,
      priority INT NOT NULL DEFAULT 100,
      created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      updated_at DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );
END;
GO

IF OBJECT_ID('dbo.carrier_status_mappings', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.carrier_status_mappings (
      carrier_status_mapping_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      carrier_code VARCHAR(30) NOT NULL,
      carrier_status VARCHAR(100) NOT NULL,
      internal_status VARCHAR(40) NOT NULL,
      FOREIGN KEY(carrier_code) REFERENCES dbo.carriers(carrier_code),
      UNIQUE(carrier_code, carrier_status)
    );
END;
GO

IF OBJECT_ID('dbo.shipping_quotes', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.shipping_quotes (
      shipping_quote_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      quote_request_key VARCHAR(150) NOT NULL,
      user_id BIGINT NULL,
      order_id BIGINT NULL,
      carrier_code VARCHAR(30) NOT NULL,
      service_type VARCHAR(80) NULL,
      shipping_fee DECIMAL(14,2) NOT NULL,
      estimated_days_min INT NULL,
      estimated_days_max INT NULL,
      expires_at DATETIME2 NULL,
      selected BIT NOT NULL DEFAULT 0,
      created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      FOREIGN KEY(user_id) REFERENCES dbo.users(user_id),
      FOREIGN KEY(order_id) REFERENCES dbo.orders(order_id),
      FOREIGN KEY(carrier_code) REFERENCES dbo.carriers(carrier_code)
    );
    CREATE NONCLUSTERED INDEX idx_shipping_quote_request ON dbo.shipping_quotes(quote_request_key, created_at DESC);
END;
GO

IF OBJECT_ID('dbo.inventory_allocations', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.inventory_allocations (
      allocation_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      order_id BIGINT NOT NULL,
      order_item_id BIGINT NOT NULL,
      sku_id BIGINT NOT NULL,
      warehouse_id BIGINT NOT NULL,
      reservation_id BIGINT NULL,
      quantity INT NOT NULL,
      status VARCHAR(40) NOT NULL DEFAULT 'ALLOCATED',
      created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      updated_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      FOREIGN KEY(order_id) REFERENCES dbo.orders(order_id),
      FOREIGN KEY(order_item_id) REFERENCES dbo.order_items(order_item_id),
      FOREIGN KEY(sku_id) REFERENCES dbo.product_skus(sku_id),
      FOREIGN KEY(warehouse_id) REFERENCES dbo.warehouses(warehouse_id),
      FOREIGN KEY(reservation_id) REFERENCES dbo.inventory_reservations(reservation_id),
      CHECK(quantity > 0)
    );
    CREATE NONCLUSTERED INDEX idx_allocation_order ON dbo.inventory_allocations(order_id, status);
END;
GO

IF OBJECT_ID('dbo.pick_tasks', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.pick_tasks (
      pick_task_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      order_id BIGINT NOT NULL,
      warehouse_id BIGINT NOT NULL,
      assigned_to BIGINT NULL,
      status VARCHAR(40) NOT NULL DEFAULT 'PENDING',
      started_at DATETIME2 NULL,
      completed_at DATETIME2 NULL,
      created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      FOREIGN KEY(order_id) REFERENCES dbo.orders(order_id),
      FOREIGN KEY(warehouse_id) REFERENCES dbo.warehouses(warehouse_id),
      FOREIGN KEY(assigned_to) REFERENCES dbo.users(user_id)
    );
END;
GO

IF OBJECT_ID('dbo.pick_task_items', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.pick_task_items (
      pick_task_item_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      pick_task_id BIGINT NOT NULL,
      allocation_id BIGINT NOT NULL,
      sku_id BIGINT NOT NULL,
      quantity_required INT NOT NULL,
      quantity_picked INT NOT NULL DEFAULT 0,
      status VARCHAR(40) NOT NULL DEFAULT 'PENDING',
      FOREIGN KEY(pick_task_id) REFERENCES dbo.pick_tasks(pick_task_id),
      FOREIGN KEY(allocation_id) REFERENCES dbo.inventory_allocations(allocation_id),
      FOREIGN KEY(sku_id) REFERENCES dbo.product_skus(sku_id),
      CHECK(quantity_required > 0),
      CHECK(quantity_picked >= 0 AND quantity_picked <= quantity_required)
    );
END;
GO

IF OBJECT_ID('dbo.shipment_items', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.shipment_items (
      shipment_item_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      shipment_id BIGINT NOT NULL,
      order_item_id BIGINT NOT NULL,
      sku_id BIGINT NOT NULL,
      quantity INT NOT NULL,
      FOREIGN KEY(shipment_id) REFERENCES dbo.shipments(shipment_id),
      FOREIGN KEY(order_item_id) REFERENCES dbo.order_items(order_item_id),
      FOREIGN KEY(sku_id) REFERENCES dbo.product_skus(sku_id),
      CHECK(quantity > 0),
      UNIQUE(shipment_id, order_item_id)
    );
END;
GO

IF OBJECT_ID('dbo.carrier_request_attempts', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.carrier_request_attempts (
      carrier_request_attempt_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      carrier_code VARCHAR(30) NOT NULL,
      operation VARCHAR(80) NOT NULL,
      reference_type VARCHAR(40) NULL,
      reference_id BIGINT NULL,
      attempt_number INT NOT NULL,
      succeeded BIT NOT NULL,
      latency_ms INT NULL,
      error_code VARCHAR(100) NULL,
      error_message NVARCHAR(1000) NULL,
      created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      FOREIGN KEY(carrier_code) REFERENCES dbo.carriers(carrier_code)
    );
    CREATE NONCLUSTERED INDEX idx_carrier_attempt ON dbo.carrier_request_attempts(carrier_code, operation, created_at DESC);
END;
GO

IF OBJECT_ID('dbo.carrier_performance_metrics', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.carrier_performance_metrics (
      carrier_metric_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      carrier_code VARCHAR(30) NOT NULL,
      metric_date DATE NOT NULL,
      total_shipments INT NOT NULL DEFAULT 0,
      delivered_shipments INT NOT NULL DEFAULT 0,
      failed_shipments INT NOT NULL DEFAULT 0,
      avg_delivery_hours DECIMAL(10,2) NULL,
      success_rate DECIMAL(6,3) NULL,
      created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      updated_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      FOREIGN KEY(carrier_code) REFERENCES dbo.carriers(carrier_code),
      UNIQUE(carrier_code, metric_date)
    );
END;
GO

-- Link shipment carrier code to configured carriers after carrier table exists.
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name='FK_shipments_carrier')
BEGIN
    ALTER TABLE dbo.shipments WITH NOCHECK ADD CONSTRAINT FK_shipments_carrier
      FOREIGN KEY(carrier_code) REFERENCES dbo.carriers(carrier_code);
END;
GO

/* ---------------------------------------------------------------------------
   10) SUPPORT / DISPUTE WORKFLOW
   --------------------------------------------------------------------------- */

IF OBJECT_ID('dbo.support_request_messages', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.support_request_messages (
      support_message_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      request_id BIGINT NOT NULL,
      sender_id BIGINT NOT NULL,
      message NVARCHAR(MAX) NOT NULL,
      is_internal_note BIT NOT NULL DEFAULT 0,
      created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      FOREIGN KEY(request_id) REFERENCES dbo.support_requests(request_id),
      FOREIGN KEY(sender_id) REFERENCES dbo.users(user_id)
    );
    CREATE NONCLUSTERED INDEX idx_support_message_request ON dbo.support_request_messages(request_id, created_at);
END;
GO

IF OBJECT_ID('dbo.dispute_actions', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.dispute_actions (
      dispute_action_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      dispute_id BIGINT NOT NULL,
      actor_user_id BIGINT NULL,
      action_type VARCHAR(80) NOT NULL,
      old_status VARCHAR(40) NULL,
      new_status VARCHAR(40) NULL,
      note NVARCHAR(MAX) NULL,
      created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      FOREIGN KEY(dispute_id) REFERENCES dbo.disputes(dispute_id),
      FOREIGN KEY(actor_user_id) REFERENCES dbo.users(user_id)
    );
END;
GO

/* ---------------------------------------------------------------------------
   11) RELIABLE EVENTING FOR CROSS-SERVICE / ASYNC FLOWS
   --------------------------------------------------------------------------- */

IF OBJECT_ID('dbo.integration_outbox', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.integration_outbox (
      outbox_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      event_id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() UNIQUE,
      event_type VARCHAR(120) NOT NULL,
      aggregate_type VARCHAR(80) NULL,
      aggregate_id VARCHAR(100) NULL,
      payload NVARCHAR(MAX) NOT NULL,
      correlation_id VARCHAR(120) NULL,
      status VARCHAR(40) NOT NULL DEFAULT 'PENDING',
      retry_count INT NOT NULL DEFAULT 0,
      next_retry_at DATETIME2 NULL,
      created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      published_at DATETIME2 NULL
    );
    CREATE NONCLUSTERED INDEX idx_outbox_pending ON dbo.integration_outbox(status, next_retry_at, created_at);
END;
GO

IF OBJECT_ID('dbo.integration_inbox', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.integration_inbox (
      inbox_id BIGINT IDENTITY(1,1) PRIMARY KEY,
      event_id UNIQUEIDENTIFIER NOT NULL UNIQUE,
      event_type VARCHAR(120) NOT NULL,
      consumer VARCHAR(120) NOT NULL,
      received_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
      processed_at DATETIME2 NULL,
      processing_status VARCHAR(40) NOT NULL DEFAULT 'RECEIVED',
      error_message NVARCHAR(1000) NULL
    );
    CREATE NONCLUSTERED INDEX idx_inbox_status ON dbo.integration_inbox(consumer, processing_status, received_at);
END;
GO

/* ---------------------------------------------------------------------------
   12) IMMUTABILITY RULES REQUIRED BY SRS
   --------------------------------------------------------------------------- */

CREATE OR ALTER TRIGGER dbo.trg_audit_logs_immutable
ON dbo.audit_logs
INSTEAD OF UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 51000, 'Audit logs are immutable and cannot be updated or deleted.', 1;
END;
GO

CREATE OR ALTER TRIGGER dbo.trg_inventory_movements_immutable
ON dbo.inventory_movements
INSTEAD OF UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 51001, 'Inventory ledger records are immutable and cannot be updated or deleted.', 1;
END;
GO

/* ---------------------------------------------------------------------------
   13) CORE DATA VALIDATION CHECKS
   --------------------------------------------------------------------------- */

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name='CK_orders_amounts_nonnegative')
    ALTER TABLE dbo.orders WITH NOCHECK ADD CONSTRAINT CK_orders_amounts_nonnegative
    CHECK(subtotal >= 0 AND discount_amount >= 0 AND tax_amount >= 0 AND shipping_fee >= 0 AND total_amount >= 0);
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name='CK_payments_amount_positive')
    ALTER TABLE dbo.payments WITH NOCHECK ADD CONSTRAINT CK_payments_amount_positive CHECK(amount > 0);
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name='CK_refunds_amount_positive')
    ALTER TABLE dbo.refunds WITH NOCHECK ADD CONSTRAINT CK_refunds_amount_positive CHECK(amount > 0);
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name='CK_auctions_price_rules')
    ALTER TABLE dbo.auctions WITH NOCHECK ADD CONSTRAINT CK_auctions_price_rules
    CHECK(starting_price >= 0 AND current_price >= 0 AND bid_increment > 0 AND (reserve_price IS NULL OR reserve_price >= starting_price));
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name='CK_inventory_nonnegative')
    ALTER TABLE dbo.inventory WITH NOCHECK ADD CONSTRAINT CK_inventory_nonnegative
    CHECK(total_quantity >= 0 AND reserved_quantity >= 0 AND unavailable_quantity >= 0);
GO

/* ---------------------------------------------------------------------------
   14) CARRIER SEED DATA
   --------------------------------------------------------------------------- */

IF NOT EXISTS (SELECT 1 FROM dbo.carriers WHERE carrier_code='GHN')
    INSERT INTO dbo.carriers(carrier_code, carrier_name, adapter_type, priority) VALUES('GHN', N'Giao Hàng Nhanh', 'GHN_ADAPTER', 10);
IF NOT EXISTS (SELECT 1 FROM dbo.carriers WHERE carrier_code='GHTK')
    INSERT INTO dbo.carriers(carrier_code, carrier_name, adapter_type, priority) VALUES('GHTK', N'Giao Hàng Tiết Kiệm', 'GHTK_ADAPTER', 20);
GO

/* ---------------------------------------------------------------------------
   15) COMPLETE SYSTEM CONFIG SEED FROM SRS §2.6
   --------------------------------------------------------------------------- */

DECLARE @cfg TABLE(config_key VARCHAR(120), config_value NVARCHAR(MAX), description VARCHAR(500));
INSERT INTO @cfg(config_key, config_value, description) VALUES
('PASSWORD_POLICY', N'"STANDARD"', 'Password validation rules'),
('DEFAULT_USER_ROLE', N'"USER"', 'Default role assigned to new users'),
('USER_SOFT_DELETE', N'true', 'Use soft delete for user accounts'),
('DEFAULT_ROLE_PRIVILEGES', N'"READ_ONLY"', 'Default privileges for new roles'),
('PRODUCT_STATUSES', N'["DRAFT","ACTIVE","INACTIVE"]', 'Supported product statuses'),
('ALLOW_PRODUCT_DELETE_WITH_ORDER', N'false', 'Allow deleting product with orders'),
('PRODUCT_AUCTION_ENABLED', N'true', 'Allow products to be listed in auctions'),
('ALLOW_CATEGORY_DELETE_WITH_PRODUCT', N'false', 'Allow deleting category with products'),
('CATEGORY_DEFAULT_SORT', N'"NAME_ASC"', 'Default category sort order'),
('ALLOW_GUEST_CART', N'true', 'Allow guest cart'),
('CART_MERGE_ON_LOGIN', N'true', 'Merge guest cart on login'),
('CHECKOUT_TIMEOUT_MINUTES', N'15', 'Checkout timeout'),
('ORDER_IDEMPOTENCY_ENABLED', N'true', 'Enable idempotent order creation'),
('PAYMENT_PROVIDER', N'"STRIPE"', 'Payment provider'),
('PAYMENT_CALLBACK_TIMEOUT_MINUTES', N'10', 'Payment callback timeout'),
('PAYMENT_IDEMPOTENCY_WINDOW_MINUTES', N'60', 'Payment idempotency window'),
('DEFAULT_WAREHOUSE_ID', N'"WH_001"', 'Default warehouse identifier'),
('MAX_WAREHOUSES_PER_ORDER', N'2', 'Maximum warehouses per order'),
('SHIPPING_API_TIMEOUT_MS', N'3000', 'Carrier API timeout'),
('SHIPPING_RETRY_LIMIT', N'3', 'Carrier retry limit'),
('FREE_SHIPPING_THRESHOLD', N'100', 'Free shipping threshold'),
('NOTIFICATION_RETRY_LIMIT', N'3', 'Notification retry limit'),
('TRANSACTIONAL_NOTIFICATION_MANDATORY', N'true', 'Transactional notifications mandatory'),
('TRUST_LEVEL_THRESHOLDS', N'"CONFIGURED"', 'Trust-level thresholds'),
('PAYMENT_TIMEOUT_PENALTY_SCORE', N'10', 'Auction payment-timeout reputation penalty'),
('FEATURE_AUCTION_ENABLED', N'true', 'Enable auction feature'),
('FEATURE_MULTI_WAREHOUSE_ENABLED', N'false', 'Enable multi-warehouse support'),
('FEATURE_SMS_NOTIFICATION_ENABLED', N'false', 'Enable SMS notification feature'),
('FEATURE_REPUTATION_ENFORCEMENT', N'true', 'Enable reputation enforcement');

INSERT INTO dbo.system_configs(config_key, config_value, description)
SELECT c.config_key, c.config_value, c.description
FROM @cfg c
WHERE NOT EXISTS (SELECT 1 FROM dbo.system_configs s WHERE s.config_key=c.config_key);
GO

/* ---------------------------------------------------------------------------
   16) PRIVILEGES FROM SRS §2.7 + ROLE MAPPINGS
   --------------------------------------------------------------------------- */

DECLARE @p TABLE(permission_code VARCHAR(100), description VARCHAR(255));
INSERT INTO @p VALUES
('AUTH.LOGIN','Login to the system'),
('AUTH.LOGOUT','Logout from the system'),
('PROFILE.VIEW','View own profile'),
('PROFILE.UPDATE','Update own profile'),
('PROFILE.CHANGE_PASSWORD','Change own password'),
('PROFILE.RESET_PASSWORD','Reset forgotten password'),
('USER.CREATE','Create user account'),
('USER.UPDATE','Update user information'),
('USER.DELETE','Delete user account'),
('USER.VIEW','View user details'),
('USER.LIST','View user list'),
('USER.CHANGE_PASSWORD','Change user password'),
('USER.REPUTATION.VIEW','View user reputation'),
('USER.REPUTATION.ADJUST','Adjust user reputation'),
('ROLE.CREATE','Create role'),
('ROLE.UPDATE','Update role'),
('ROLE.DELETE','Delete role'),
('ROLE.VIEW','View role details'),
('ROLE.LIST','View role list'),
('PRODUCT.CREATE','Create product'),
('PRODUCT.UPDATE','Update product'),
('PRODUCT.DELETE','Delete product'),
('PRODUCT.VIEW','View product details'),
('PRODUCT.LIST','View product list'),
('PRODUCT.SEARCH','Search products'),
('CATEGORY.CREATE','Create category'),
('CATEGORY.UPDATE','Update category'),
('CATEGORY.DELETE','Delete category'),
('CATEGORY.VIEW','View category details'),
('CATEGORY.LIST','View category list'),
('CART.CREATE','Create shopping cart'),
('CART.UPDATE','Update cart items'),
('CART.REMOVE_ITEM','Remove cart item'),
('CART.VIEW','View shopping cart'),
('CHECKOUT.START','Start checkout process'),
('ORDER.CREATE','Create order'),
('ORDER.CANCEL','Cancel order'),
('ORDER.VIEW','View order details'),
('ORDER.LIST','View order list/history'),
('ORDER.REFUND','Request or process refund'),
('AUCTION.CREATE','Create auction'),
('AUCTION.UPDATE','Update auction configuration'),
('AUCTION.CANCEL','Cancel auction'),
('AUCTION.ADMIN_CANCEL','Admin force cancel auction'),
('AUCTION.VIEW','View auction details'),
('AUCTION.LIST','View auction list'),
('AUCTION.BID','Place bid'),
('AUCTION.VIEW_BID_HISTORY','View bid history'),
('SHIPPING.QUOTE','Get shipping fee quote'),
('SHIPPING.CREATE_SHIPMENT','Create shipment'),
('SHIPPING.VIEW_SHIPMENT','View shipment details'),
('SHIPPING.UPDATE_STATUS','Update shipment status'),
('SHIPPING.MANUAL_OVERRIDE','Manual shipment override'),
('REPUTATION.VIEW','View reputation summary'),
('REPUTATION.RATE','Rate transaction partner'),
('REPUTATION.PENALTY.VIEW','View penalty history'),
('REPUTATION.PENALTY.APPLY','Apply reputation penalty'),
('NOTIFICATION.VIEW','View notification history'),
('NOTIFICATION.MANAGE_PREFERENCE','Manage notification preferences'),
('EVENT_LOG.VIEW','View event log list'),
('EVENT_LOG.VIEW_DETAIL','View event log details'),
('AUDIT_LOG.VIEW','View audit logs'),
('SYSTEM.CONFIG.VIEW','View system configuration'),
('SYSTEM.CONFIG.UPDATE','Update system configuration'),
('SYSTEM.HEALTH.VIEW','View system health status');

INSERT INTO dbo.permissions(permission_code, description)
SELECT p.permission_code, p.description
FROM @p p
WHERE NOT EXISTS (SELECT 1 FROM dbo.permissions x WHERE x.permission_code=p.permission_code);
GO

-- Common permissions for all four SRS actors.
DECLARE @common TABLE(code VARCHAR(100));
INSERT INTO @common VALUES
('AUTH.LOGIN'),('AUTH.LOGOUT'),('PROFILE.VIEW'),('PROFILE.UPDATE'),
('PROFILE.CHANGE_PASSWORD'),('PROFILE.RESET_PASSWORD'),
('PRODUCT.VIEW'),('PRODUCT.LIST'),('PRODUCT.SEARCH'),
('CATEGORY.VIEW'),('CATEGORY.LIST'),
('ORDER.VIEW'),('ORDER.LIST'),
('AUCTION.VIEW'),('AUCTION.LIST'),('AUCTION.VIEW_BID_HISTORY'),
('SHIPPING.QUOTE'),('SHIPPING.VIEW_SHIPMENT'),
('REPUTATION.VIEW'),('NOTIFICATION.VIEW');

INSERT INTO dbo.role_permissions(role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM dbo.roles r
JOIN (SELECT role_code FROM dbo.roles WHERE role_code IN ('ADMIN','SELLER','BUYER','SUPPORT')) rr ON rr.role_code=r.role_code
CROSS JOIN @common c
JOIN dbo.permissions p ON p.permission_code=c.code
WHERE NOT EXISTS (
  SELECT 1 FROM dbo.role_permissions rp WHERE rp.role_id=r.role_id AND rp.permission_id=p.permission_id
);
GO

-- Admin-specific privileges from SRS matrix.
DECLARE @admin TABLE(code VARCHAR(100));
INSERT INTO @admin VALUES
('USER.CREATE'),('USER.UPDATE'),('USER.DELETE'),('USER.VIEW'),('USER.LIST'),('USER.CHANGE_PASSWORD'),
('USER.REPUTATION.VIEW'),('USER.REPUTATION.ADJUST'),
('ROLE.CREATE'),('ROLE.UPDATE'),('ROLE.DELETE'),('ROLE.VIEW'),('ROLE.LIST'),
('PRODUCT.CREATE'),('PRODUCT.UPDATE'),('PRODUCT.DELETE'),
('CATEGORY.CREATE'),('CATEGORY.UPDATE'),('CATEGORY.DELETE'),
('ORDER.CANCEL'),('ORDER.REFUND'),
('AUCTION.CREATE'),('AUCTION.UPDATE'),('AUCTION.CANCEL'),('AUCTION.ADMIN_CANCEL'),
('SHIPPING.CREATE_SHIPMENT'),('SHIPPING.UPDATE_STATUS'),('SHIPPING.MANUAL_OVERRIDE'),
('REPUTATION.PENALTY.VIEW'),('REPUTATION.PENALTY.APPLY'),
('EVENT_LOG.VIEW'),('EVENT_LOG.VIEW_DETAIL'),('AUDIT_LOG.VIEW'),
('SYSTEM.CONFIG.VIEW'),('SYSTEM.CONFIG.UPDATE'),('SYSTEM.HEALTH.VIEW');
INSERT INTO dbo.role_permissions(role_id, permission_id)
SELECT r.role_id, p.permission_id FROM dbo.roles r CROSS JOIN @admin a JOIN dbo.permissions p ON p.permission_code=a.code
WHERE r.role_code='ADMIN' AND NOT EXISTS (SELECT 1 FROM dbo.role_permissions rp WHERE rp.role_id=r.role_id AND rp.permission_id=p.permission_id);
GO

-- Seller-specific privileges.
DECLARE @seller TABLE(code VARCHAR(100));
INSERT INTO @seller VALUES
('PRODUCT.CREATE'),('PRODUCT.UPDATE'),('PRODUCT.DELETE'),
('AUCTION.CREATE'),('AUCTION.UPDATE'),('AUCTION.CANCEL'),
('REPUTATION.RATE'),('NOTIFICATION.MANAGE_PREFERENCE');
INSERT INTO dbo.role_permissions(role_id, permission_id)
SELECT r.role_id, p.permission_id FROM dbo.roles r CROSS JOIN @seller a JOIN dbo.permissions p ON p.permission_code=a.code
WHERE r.role_code='SELLER' AND NOT EXISTS (SELECT 1 FROM dbo.role_permissions rp WHERE rp.role_id=r.role_id AND rp.permission_id=p.permission_id);
GO

-- Buyer-specific privileges.
DECLARE @buyer TABLE(code VARCHAR(100));
INSERT INTO @buyer VALUES
('CART.CREATE'),('CART.UPDATE'),('CART.REMOVE_ITEM'),('CART.VIEW'),('CHECKOUT.START'),('ORDER.CREATE'),('ORDER.CANCEL'),
('AUCTION.BID'),('REPUTATION.RATE'),('NOTIFICATION.MANAGE_PREFERENCE');
INSERT INTO dbo.role_permissions(role_id, permission_id)
SELECT r.role_id, p.permission_id FROM dbo.roles r CROSS JOIN @buyer a JOIN dbo.permissions p ON p.permission_code=a.code
WHERE r.role_code='BUYER' AND NOT EXISTS (SELECT 1 FROM dbo.role_permissions rp WHERE rp.role_id=r.role_id AND rp.permission_id=p.permission_id);
GO

-- Support Staff-specific privileges.
DECLARE @support TABLE(code VARCHAR(100));
INSERT INTO @support VALUES
('USER.UPDATE'),('USER.VIEW'),('USER.LIST'),('USER.REPUTATION.VIEW'),
('ROLE.VIEW'),('ROLE.LIST'),
('ORDER.CANCEL'),('ORDER.REFUND'),
('SHIPPING.CREATE_SHIPMENT'),('SHIPPING.UPDATE_STATUS'),('SHIPPING.MANUAL_OVERRIDE'),
('REPUTATION.PENALTY.VIEW'),('EVENT_LOG.VIEW'),('EVENT_LOG.VIEW_DETAIL'),('SYSTEM.HEALTH.VIEW');
INSERT INTO dbo.role_permissions(role_id, permission_id)
SELECT r.role_id, p.permission_id FROM dbo.roles r CROSS JOIN @support a JOIN dbo.permissions p ON p.permission_code=a.code
WHERE r.role_code='SUPPORT' AND NOT EXISTS (SELECT 1 FROM dbo.role_permissions rp WHERE rp.role_id=r.role_id AND rp.permission_id=p.permission_id);
GO

/* ---------------------------------------------------------------------------
   17) EVENT TYPE CATALOG (SRS §2.8)
   --------------------------------------------------------------------------- */

IF OBJECT_ID('dbo.event_types', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.event_types (
      event_type VARCHAR(120) PRIMARY KEY,
      description VARCHAR(500) NOT NULL,
      is_active BIT NOT NULL DEFAULT 1
    );
END;
GO

DECLARE @events TABLE(event_type VARCHAR(120), description VARCHAR(500));
INSERT INTO @events VALUES
('UserRegistered','A new user account has been successfully created'),
('UserUpdated','User information has been updated'),
('UserDeleted','A user account has been deleted'),
('UserPasswordChanged','A user password has been changed'),
('UserPasswordReset','A user password has been reset via forgot-password process'),
('UserLoggedIn','A user has successfully logged into the system'),
('UserLoggedOut','A user has logged out of the system'),
('UserRoleAssigned','A role has been assigned or updated for a user'),
('ProductCreated','A new product has been created'),
('ProductUpdated','Product information has been updated'),
('ProductDeleted','A product has been deleted'),
('ProductStatusChanged','Product status has been changed'),
('CategoryCreated','A new category has been created'),
('CategoryUpdated','Category information has been updated'),
('CategoryDeleted','A category has been deleted'),
('CartCreated','A shopping cart has been created'),
('CartItemAdded','An item has been added to the cart'),
('CartItemUpdated','A cart item has been updated'),
('CartItemRemoved','An item has been removed from the cart'),
('CartExpired','A shopping cart has expired'),
('CheckoutStarted','Checkout process has been initiated'),
('OrderCreated','An order has been created'),
('OrderCancelled','An order has been cancelled'),
('OrderPaid','An order payment has been completed successfully'),
('OrderPaymentFailed','An order payment has failed'),
('OrderCompleted','An order has been completed'),
('OrderRefundRequested','A refund has been requested'),
('OrderRefundCompleted','A refund has been completed'),
('AuctionCreated','A new auction has been created'),
('AuctionScheduled','An auction has been scheduled'),
('AuctionStarted','An auction has started'),
('BidPlaced','A bid has been placed on an auction'),
('Outbid','A bidder has been outbid'),
('AuctionCancelled','An auction has been cancelled'),
('AuctionEnded','An auction has ended'),
('AuctionWon','An auction has been won by a bidder'),
('AuctionFailed','An auction has ended without a winner'),
('AuctionPaymentTimeout','Auction winner failed to pay within the allowed time'),
('AuctionSettled','Auction settlement has been finalized'),
('InventoryChecked','Inventory availability has been checked'),
('InventoryReserved','Inventory has been reserved'),
('InventoryReleased','Reserved inventory has been released'),
('InventoryCommitted','Inventory has been committed (OUT)'),
('InventoryAdjusted','Inventory quantity has been adjusted'),
('InventoryReservationExpired','Inventory reservation has expired'),
('ShippingQuoteRequested','Shipping fee quotation has been requested'),
('ShipmentCreated','A shipment has been created'),
('ShipmentPickedUp','A shipment has been picked up'),
('ShipmentInTransit','A shipment is in transit'),
('ShipmentDelivered','A shipment has been delivered'),
('ShipmentFailed','Shipment delivery has failed'),
('ShipmentReturned','Shipment has been returned'),
('NotificationCreated','A notification has been created'),
('NotificationSent','A notification has been sent'),
('NotificationFailed','A notification delivery has failed'),
('UserRated','A user has been rated'),
('ReputationScoreUpdated','User reputation score has been updated'),
('ReputationPenaltyApplied','A reputation penalty has been applied'),
('TrustLevelChanged','User trust level has changed'),
('SystemConfigUpdated','System configuration has been updated'),
('SystemHealthCheckFailed','A system health check has failed'),
('SystemHealthCheckRecovered','A system health check has recovered'),
('MessageBrokerUnavailable','Message broker is unavailable'),
('MessageBrokerRecovered','Message broker has recovered');
INSERT INTO dbo.event_types(event_type, description)
SELECT e.event_type, e.description FROM @events e
WHERE NOT EXISTS (SELECT 1 FROM dbo.event_types x WHERE x.event_type=e.event_type);
GO

/* ---------------------------------------------------------------------------
   18) RECOMMENDED INDEXES FOR SRS PERFORMANCE PATHS
   --------------------------------------------------------------------------- */

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='idx_orders_status_created' AND object_id=OBJECT_ID('dbo.orders'))
    CREATE NONCLUSTERED INDEX idx_orders_status_created ON dbo.orders(status, created_at DESC);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='idx_payments_provider_id' AND object_id=OBJECT_ID('dbo.payments'))
    CREATE NONCLUSTERED INDEX idx_payments_provider_id ON dbo.payments(provider, provider_payment_id);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='idx_bids_auction_time' AND object_id=OBJECT_ID('dbo.auction_bids'))
    CREATE NONCLUSTERED INDEX idx_bids_auction_time ON dbo.auction_bids(auction_id, placed_at DESC) INCLUDE(bidder_id, bid_amount, status);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='idx_inventory_sku_available' AND object_id=OBJECT_ID('dbo.inventory'))
    CREATE NONCLUSTERED INDEX idx_inventory_sku_available ON dbo.inventory(sku_id, warehouse_id) INCLUDE(total_quantity, reserved_quantity, unavailable_quantity);
GO

PRINT 'Project Nexus SRS alignment patch v3 applied successfully.';
GO
