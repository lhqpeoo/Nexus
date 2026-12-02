# Đơn hàng của Support

SRS cấp Support Staff các quyền ORDER.LIST, ORDER.VIEW, ORDER.CANCEL và ORDER.REFUND. Module dùng chung API đơn hàng hiện có dưới `/api/v1/admin/orders`; tên đường dẫn không cấp quyền Admin. BE luôn xác thực vai trò đang hoạt động là ADMIN hoặc SUPPORT và kiểm tra từng quyền từ phiên hiện tại. Không thay đổi quyền của Buyer, Seller hay các module Admin khác.

## API và giới hạn

- GET `/api/v1/admin/orders`: ORDER.LIST, tìm mã đơn/tên Buyer/Seller, trạng thái, ngày Việt Nam, phân trang và tổng hợp từ DB.
- GET `/api/v1/admin/orders/:uuid`: ORDER.VIEW, chi tiết snapshot, ảnh hiện tại, thanh toán, giao hàng, lịch sử; `actions.canCancel` phản ánh quyền và trạng thái thực tế.
- POST `/api/v1/admin/orders/:uuid/cancel`: ORDER.CANCEL và ORDER.VIEW, lý do 5–350 ký tự, version hiện tại. Chỉ hủy đơn chưa thanh toán hoặc COD đang chuẩn bị; không có giao dịch đã thu, vận đơn hoặc hàng đã xuất. Kiểm tra lại dưới khóa giao dịch, giải phóng giữ chỗ; lưu đúng actor và tiền tố Support trong lịch sử.
- GET `/:uuid/aftercare`: ORDER.VIEW; canManage/canRequest chỉ bật nếu có ORDER.REFUND và thỏa điều kiện.
- POST `/:uuid/refunds`, `/:uuid/refunds/:refundUuid/decision`, `/:uuid/refunds/:refundUuid/complete`: ORDER.REFUND và ORDER.VIEW. Yêu cầu Idempotency-Key UUID, DTO chặt chẽ, lý do/bằng chứng HTTPS. Dùng nguyên luồng nghiệp vụ hậu mãi hiện có.
- GET `/api/v1/receipts/:receiptUuid`: Support có ORDER.VIEW có thể xem/in biên nhận nội bộ.

Chỉ hoàn toàn bộ một khoản thu thành công. Đơn đã xuất/giao phải xác nhận hàng đã về; vận đơn đang hiệu lực chặn xử lý. Duyệt chưa đồng nghĩa tiền đã được trả. Hoàn tiền thủ công cần mã giao dịch, bằng chứng và xác nhận; không tự chuyển tiền qua cổng thanh toán. Không tự tăng tồn khi hoàn tiền: Seller kiểm tra và nhập lại hàng theo quy trình kho.

Không cần migration mới. Tài khoản Support thiếu quyền sẽ nhận 403; Admin có thể cấp quyền qua chức năng quản lý vai trò của dự án.

## Kiểm tra

`npx vitest run tests/support-orders.test.ts tests/admin-orders.test.ts tests/order-aftercare.test.ts tests/seller-order.test.ts`

Test PostgreSQL chỉ chạy khi bật NEXUS_ADMIN_ORDER_SQL_TEST=1 trên DB DEV. Fixture nằm trong transaction có ROLLBACK; không lưu đơn thử hoặc khoản hoàn tiền. Kiểm tra giao diện tại `/support/orders` với tài khoản Support; thử tìm kiếm, lọc, phân trang, mở chi tiết và quay lại. Với dữ liệu dùng chung, chỉ mở dialog để xem; dùng đơn thử được chỉ định khi xác nhận thao tác.
