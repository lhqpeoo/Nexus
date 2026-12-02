# Quản lý kho Seller

## Phạm vi

Trang `#/seller/inventory` thay phần dữ liệu mẫu Kho & SKU bằng kho thật theo từng tổ hợp SKU/kho. Chi tiết ở `#/seller/inventory/:inventoryId`. Không đổi chức năng Buyer, sản phẩm, checkout, đấu giá hoặc vận chuyển. Không đổi schema, không tạo kho mới hay sửa tên kho dùng chung.

API dùng public UUID có sẵn của inventory, product_skus, products, warehouses. Movement không có cột UUID nên trả mã UUID xác định từ movement_id; không lộ số thứ tự nội bộ. Chỉ đọc sản phẩm chưa xóa thuộc Seller từ JWT. Không nhận sellerId/userId trong query/body. Quyền hiện tại không có INVENTORY.*: dùng SELLER + PRODUCT.LIST để xem và SELLER + PRODUCT.UPDATE để điều chỉnh; không tự thêm/grant quyền mới.

## API

Prefix `/api/v1/seller/inventory`:

| Method | Path | Nội dung |
|---|---|---|
| GET | `/` | Danh sách và tổng hợp số lượng theo filter |
| GET | `/options` | Kho có hàng của Seller, cấu hình kho mặc định hợp lệ và quyền điều chỉnh |
| GET | `/:inventoryId` | Chi tiết một bản ghi, không gọi lại product list |
| GET | `/:inventoryId/movements` | Lịch sử chỉ đọc, phân trang |
| POST | `/:inventoryId/adjustments` | Điều chỉnh tồn, bắt buộc Idempotency-Key UUID |

List: page/pageSize (tối đa 50), q (120 ký tự), warehouseId UUID, status ALL/AVAILABLE/OUT_OF_STOCK/RESERVED/UNAVAILABLE. Tổng hợp toàn bộ kết quả lọc, không chỉ trang hiện tại; tổng số lượng trả string để giữ chính xác số nguyên lớn.

Body điều chỉnh: action INBOUND/OUTBOUND/MARK_UNAVAILABLE/RESTORE, quantity nguyên dương <= 2147483647, reason 5–350 ký tự, expectedVersion (version trả từ GET detail).

- INBOUND tăng total_quantity; không được vượt giới hạn int32.
- OUTBOUND giảm total_quantity; chỉ được lấy từ available_quantity.
- MARK_UNAVAILABLE chuyển lượng khả dụng sang unavailable_quantity; giữ nguyên tổng tồn.
- RESTORE giảm unavailable_quantity; giữ nguyên tổng tồn.
- Không cho sửa reserved_quantity bằng API này và không ghi cột generated available_quantity. Công thức: available = total - reserved - unavailable.
- Chỉ điều chỉnh khi SKU và kho ACTIVE; sản phẩm ẩn/bản nháp vẫn có thể quản lý hàng thực tế.

Mỗi thao tác khóa idempotency theo Seller/key và SELECT FOR UPDATE bản ghi tồn kho (kèm khóa chia sẻ product/SKU/warehouse), kiểm tra version mới nhất và domain rules trước khi ghi. Retry cùng key/cùng payload trả kết quả cũ; đổi nội dung cùng key hoặc dùng version cũ trả 409. Không tự retry giao dịch đã thay đổi dữ liệu nếu FE chưa tải lại.

Update tồn, append inventory_movements, audit_logs, InventoryAdjusted event log/outbox và idempotency response trong cùng transaction; bất kỳ bước nào lỗi đều rollback. Lịch sử tồn kho không có endpoint sửa/xóa. Hai thao tác thay đổi tình trạng khả dụng có quantity_delta=0 vì tổng tồn không đổi; note và payload event ghi rõ số lượng chuyển trạng thái và trước/sau. Notification worker hiện có có thể xử lý InventoryAdjusted để báo cho đúng Seller.

## Giới hạn nghiệp vụ

Checkout/Auction sử dụng StockReservationService trong cùng transaction để giữ, nhả và commit hàng. Điều chỉnh thủ công bảo vệ reserved_quantity. Không thêm cảnh báo sắp hết hàng vì SRS chưa định nghĩa ngưỡng. Chưa có CRUD kho, chuyển hàng liên kho hoặc tạo biến thể SKU; MVP sử dụng các kho đã tồn tại trong DB và SKU từ Create Product.

Kho mặc định đọc từ system_configs.DEFAULT_WAREHOUSE_ID. Nếu mã cấu hình không trỏ tới kho ACTIVE thực tế, API trả defaultWarehouseCode=null và FE báo chưa cấu hình hợp lệ; không tự tạo hoặc sửa dữ liệu chung. Tên/code kho hiển thị đúng dữ liệu BE, kể cả kho seed có tên “Kho Hàng Ảo”. Đây là dữ liệu DB thật, không phải fallback/mock trong FE.

## Kiểm thử

`npx vitest run tests/seller-inventory.test.ts`

PostgreSQL DEV rollback integration: NODE_ENV=development, NEXUS_INVENTORY_SQL_TEST=1, chạy `npx vitest run tests/seller-inventory-postgres.test.ts`. Yêu cầu SYSTEM_ENV=DEV. Fixture và toàn bộ thay đổi được rollback, không chỉnh tồn hàng của người dùng. Bao phủ ownership/UUID, số lượng generated, chống xuất quá khả dụng, idempotency, stale version, unavailable/restore, ledger phân trang và rollback khi audit lỗi.

## Giữ hàng và xuất kho

Quy tắc hiện tại: **tổng tồn tự giảm khi vận đơn chuyển sang `PICKED_UP` (Đã lấy hàng)**. FE không còn mục Đơn hàng chờ xuất kho hoặc nút xác nhận xuất riêng.

- Checkout online tạo order, items, payment, reservation RESERVED và allocation trong một transaction. TTL đọc INVENTORY_RESERVATION_TIMEOUT_MINUTES (mặc định 30 phút). Thiếu hàng tại kho hợp lệ thì rollback toàn bộ.
- COD: reservation CONFIRMED, order PROCESSING; payment vẫn PENDING, chưa thu tiền.
- Callback có chữ ký hợp lệ xác nhận giữ hàng và chuyển order PAID; tổng tồn không giảm. Trùng provider/eventId bỏ qua. Khóa theo thứ tự order → payment → settlement → stock để phối hợp với hủy/xuất/hết hạn.
- Seller tạo vận đơn mà chưa trừ tổng tồn. Khi xác nhận Đã lấy hàng, BE khóa order và shipment, kiểm tra thanh toán/COD và giữ hàng khớp đầy đủ từng SKU; trừ total/reserved, reservation COMMITTED, allocation SHIPPED, order SHIPPING. Lịch sử kho và vận đơn lưu cùng transaction. Retry cùng eventKey không trừ lần hai; đơn đã xuất theo luồng cũ không bị trừ lại.
- Buyer sở hữu được hủy đơn chưa trả tiền hoặc COD chưa xuất, nhả hàng và chuyển CANCELLED. Đơn PAID/PAYMENT_REVIEW/SHIPPING cần nghiệp vụ hoàn tiền/đối soát riêng.
- Worker mỗi 5 giây hủy đơn online hết hạn và nhả hàng. Callback SUCCEEDED tới muộn ghi nhận tiền nhận được nhưng đưa order PAYMENT_REVIEW, không tự lấy lại hàng đã nhả.
- Dashboard chỉ thay các chỉ số kho bằng overview thật. Các widget ngoài kho thuộc task khác.

API:

- GET /api/v1/seller/inventory/overview — SELLER + PRODUCT.LIST.
- GET /api/v1/seller/inventory/orders?page=1 — SELLER + ORDER.LIST + PRODUCT.LIST; chỉ đơn PAID hoặc COD PROCESSING có giữ hàng CONFIRMED của chính Seller.
- Các API queue/dispatch cũ được giữ tương thích cho client cũ; queue trả `canDispatch: false` và FE hiện tại không gọi chúng. Luồng mới dùng `PATCH /api/v1/seller/shipping/shipments/:shipmentId/status` với `status: PICKED_UP`, `eventKey`, quyền `SHIPPING.UPDATE_STATUS`.
- POST /api/v1/orders/:orderId/cancel — BUYER + ORDER.CANCEL; body {reason (5–350 ký tự)}. Tương thích ID số cũ/UUID của API orders hiện hành.

## Giữ hàng đấu giá

Lên lịch/kích hoạt giữ 1 SKU. Đưa về nháp, hủy hoặc kết thúc không có người thắng thì nhả. Settlement có người thắng kéo dài hạn giữ tới payment_deadline_at thực tế. Chỉ người thắng được tạo đơn từ settlement còn hạn; finalPrice, SKU và Seller lấy từ DB. Chuyển reference AUCTION → ORDER, không giữ thêm lần hai. Thanh toán xác nhận settlement PAID; timeout không phạt hoặc nhả đơn đã trả tiền. Settlement timeout có order liên kết được worker orders đóng; chưa tạo order thì nhả reference AUCTION.

- GET /api/v1/orders/auction/:auctionUuid/options.
- POST /api/v1/orders/auction/:auctionUuid — BUYER + ORDER.CREATE, Idempotency-Key UUID, body {addressId?, shippingMethod, paymentMethod}; địa chỉ thuộc Buyer khi tạo order mới, payment method lấy từ Checkout hiện có (không hỗ trợ COD cho đấu giá). Order, payment và reservation được ghi trong transaction; callback chung cập nhật order và settlement. Phí GHN/GHTK dùng chính sách hiện có 30000/20000, chưa là báo giá carrier trực tiếp.

**Dữ liệu cũ:** order/auction tạo trước thay đổi có thể chưa có reservation. Không tự dựng giữ hàng hoặc trừ tồn lịch sử. Đơn thiếu giữ hàng bị chặn xuất; auction thắng cũ thiếu giữ hàng trả AUCTION_STOCK_MISSING để BE đối soát/backfill có kiểm soát. Chưa đổi schema UUID.

**Giới hạn:** chưa giao dịch tiền thật qua VNPAY/MoMo/Stripe. Chưa làm hoàn tiền tự động, nhận hàng/hoàn hàng, pick/pack hoặc tích hợp carrier. Đây là các nghiệp vụ riêng, không được coi là đã hoàn tất trong phần kho.

## Kiểm thử vòng đời

- API: `npx vitest run tests/stock-order-api.test.ts tests/checkout.test.ts tests/seller-auction.test.ts tests/buyer-auction.test.ts`.
- PostgreSQL rollback: NODE_ENV=development, NEXUS_STOCK_SQL_TEST=1, chạy `npx vitest run tests/stock-lifecycle-postgres.test.ts`. Bao phủ checkout/COD, thanh toán/xuất, owner/version, retry, hủy/hết hạn/callback muộn, scheduling/draft/cancel và winner-transfer/timeout. Toàn bộ fixture được rollback.
- Đồng thời với connection riêng: NODE_ENV=development, NEXUS_STOCK_RACE_TEST=1, chạy `npx vitest run tests/stock-concurrency-postgres.test.ts`. Chỉ DB SYSTEM_ENV=DEV. Tạo fixture synthetic đã commit để kiểm hai Buyer mua một hàng cuối và cùng key đồng thời. Sau test hủy đơn fixture, xuất tồn fixture, soft-delete product/users fixture; giữ ledger/audit/event bất biến. Không thay đổi sản phẩm của người dùng.
- FE: `node --test tests/stock-orders.test.mjs tests/seller-inventory.test.mjs`.
