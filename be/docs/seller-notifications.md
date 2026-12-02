# Seller notification API

Phạm vi: thông báo của Seller. Module mới ở `src/modules/notification`; chỉ bổ sung lắp ráp tại app/gateway/server. Không đổi logic Catalog, Commerce, Auction, Fulfillment, IAM; không chạy migration và không thay đổi schema dùng chung.

## Lưu trữ và tạo thông báo

Sử dụng bảng hiện có: notifications (UUID public), notification_preferences, notification_delivery_attempts, integration_inbox và event_logs. Mọi truy vấn API lấy owner từ JWT, không nhận sellerId/userId từ FE. Session, role và quyền được kiểm tra lại ở từng request và trong lúc mở SSE. Request ghi cần Origin/X-Nexus-Request theo chính sách hiện có.

Worker đọc integration_outbox và event_logs; gộp theo event_id, chỉ xử lý danh sách sự kiện được hỗ trợ. Không sửa trạng thái publisher/outbox hoặc event nghiệp vụ. Advisory transaction lock và inbox consumer `seller-notifications-v1` bảo đảm một consumer không tạo trùng khi nhiều BE cùng chạy hoặc khởi động lại. Ghi thông báo, lần giao trong ứng dụng, log NotificationCreated/NotificationSent và inbox receipt trong cùng transaction; lỗi tạm thời rollback và được tick sau thử lại.

Checkout hiện ghi order_status_history nhưng chưa phát OrderCreated/OrderPaid vào outbox. Module notification đọc lịch sử này để tạo sự kiện nội bộ có ID xác định từ history_id; ưu tiên sự kiện outbox đã phát để tránh gửi hai lần. Không sửa luồng checkout. Áp dụng cho tạo đơn, PAID, PAYMENT_FAILED, CANCELLED và COMPLETED.

Recipient luôn tra từ owner của product/auction/order/shipment/SKU hoặc người nhận đánh giá/tài khoản trong DB, rồi kiểm tra role Seller đang hoạt động. Không tin payload.sellerId. Outbid dành cho Buyer nên không nằm trong danh sách Seller. Event không còn đối tượng hợp lệ hoặc không thuộc Seller được bỏ qua có receipt; không chuyển sang tài khoản khác.

Nhóm sự kiện được hỗ trợ nằm trong seller-notification-events.ts: đơn hàng/thanh toán/hoàn tiền; vòng đời đấu giá và lượt trả giá; sản phẩm; vận chuyển; điều chỉnh tồn kho; đánh giá/uy tín; thay đổi mật khẩu/vai trò. Với các module chưa phát event hoặc chưa có dữ liệu nghiệp vụ tương ứng, không tự tạo dữ liệu giả. Không tự thêm cảnh báo sắp hết hàng/duyệt sản phẩm vì chưa có quy tắc đó trong SRS.

Lần chạy đầu sẽ đưa sự kiện lịch sử hợp lệ vào hộp thư ứng dụng. Đây là dữ liệu nghiệp vụ thật; không có email hồi tố.

## API và preferences

Prefix `/api/v1/seller/notifications`. GET `/`, `/summary`, `/events`, `/:notificationId`, `/preferences`; PATCH `/:notificationId/read`, `/read-all`; PUT `/preferences`. Envelope hiện có. GET list hỗ trợ page/pageSize (tối đa 50), q (120 ký tự), group, read. UUID sai trả 400; đối tượng không thuộc tài khoản trả 404. Lịch sử trả title/content/type/channel, createdAt/sentAt/readAt/status/mandatory và relatedUrl được kiểm tra ownership.

NOTIFICATION.VIEW cho lịch sử và đánh dấu đọc; NOTIFICATION.MANAGE_PREFERENCE cho lưu tùy chọn. Group: ORDER, AUCTION, PRODUCT, SHIPPING, INVENTORY, REPUTATION, ACCOUNT; channel PUSH/EMAIL. Lưu vào notification_preferences dưới type `SELLER_<GROUP>`. Mặc định hiệu lực bật mọi nhóm; ORDER luôn bật và DTO/service đều chặn tắt. PUT yêu cầu đầy đủ 14 cặp, không trùng. Các tùy chọn Buyer/Admin/Support không bị ghi đè.

SSE chỉ trả summary của user, không phát nội dung cho client khác; xác thực lại định kỳ, kết nối tối đa 60 giây rồi FE tự nối lại. Worker/SSE dùng timer khoảng một giây và có khóa chống request chồng lấn. Độ trễ thực tế còn phụ thuộc kết nối Supabase và backlog.

## Email chưa bật

Theo lựa chọn của chủ dự án, server khởi tạo SellerNotificationService với emailConfigured=false và worker không queue email. Không tái sử dụng mailer OTP để gửi thư, không gửi SMTP, không đổi .env. UI nhận emailAvailable=false. Hợp đồng preference và nhánh queue EMAIL/PENDING được để sẵn; chưa có delivery worker email. Khi team làm phần email cần thêm adapter, timeout, phân loại lỗi retry/permanent, ghi append-only delivery attempts, giới hạn retry theo config và bật khả năng email sau khi kiểm thử.

PUSH/SENT chỉ có nghĩa đã lưu vào inbox ứng dụng và có thể nhận qua SSE; không phải Web Push nền khi đóng trình duyệt.

## Kiểm thử

Chi tiết thông báo `InventoryAdjusted` trả thêm `inventoryAdjustment: { action, quantity, reason }` (hoặc null khi không còn dữ liệu nguồn phù hợp). API chỉ đọc sự kiện khớp notification, SKU và người điều chỉnh của Seller đang đăng nhập. Lý do mới được lưu riêng trong payload sự kiện; các sự kiện cũ đọc lại lý do từ message nhập/xuất/điều chỉnh tương ứng. Không sửa các bản ghi lịch sử bất biến và không tự suy đoán lý do còn thiếu.

- `npx vitest run tests/seller-notification.test.ts`: auth/role/permissions, ownership, UUID/filter/DTO, CSRF, mandatory preferences, lỗi DB bị ẩn.
- PostgreSQL DEV opt-in: đặt NODE_ENV=development, NEXUS_NOTIFICATION_SQL_TEST=1 rồi chạy `npx vitest run tests/seller-notification-postgres.test.ts`. Yêu cầu SYSTEM_ENV=DEV; toàn bộ fixture trong transaction và rollback sau suite, không gửi email.
- SQL integration kiểm tra event nguồn trùng chỉ tạo một notification, owner giả trong payload bị bỏ qua, UUID link, timestamp UTC, lưu trạng thái đọc và preferences, bỏ qua nhóm đã tắt, theo dõi order_status_history không sửa Checkout.
