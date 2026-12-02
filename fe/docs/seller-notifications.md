# Thông báo Seller

Trang thật: `#/seller/notifications`. Cần đăng nhập SELLER và quyền `NOTIFICATION.VIEW`. Không dùng sellerNotificationSeed, localStorage hoặc bộ đếm cố định. Các trang Buyer, Admin và Support giữ nguyên.

## Chức năng

- Lịch sử lấy từ BE, chỉ của Seller đăng nhập; tìm kiếm chờ 300 ms, lọc nhóm/đã đọc/chưa đọc, phân trang.
- Xem chi tiết qua API riêng; mở thành công mới đánh dấu đã đọc; tải lại trang vẫn giữ trạng thái từ DB.
- Đánh dấu toàn bộ đã đọc; khóa thao tác khi request chưa hoàn tất; hiển thị lỗi và cho thử lại.
- Chuông và menu Seller nhận số chưa đọc qua SSE có Bearer token, tự kết nối lại và refresh phiên. Không đặt token trong URL.
- SSE chỉ refresh phiên một lần nếu liên tiếp bị từ chối 401; lỗi 401/403 dừng kết nối và hiển thị lỗi thay vì báo đang kết nối lại mãi. Chỉ nhận luồng event-stream và số đếm hợp lệ. Tiêu đề/nút đóng chi tiết giữ trên cùng khi cuộn.
- Tùy chọn nhận lưu qua API; nhóm đơn hàng/thanh toán luôn bật, BE cũng chặn yêu cầu tắt.
- Email chưa bật theo lựa chọn của chủ dự án; cột Email hiển thị nhưng không cho thay đổi khi máy chủ chưa hỗ trợ. Không xin quyền thông báo hệ điều hành.
- Có loading, lỗi, mất kết nối và `No Data`; dialog hỗ trợ Escape, giữ focus bằng phần tử dialog của trình duyệt.

## API

Prefix `/api/v1/seller/notifications`:

| Method | Đường dẫn | Công dụng |
|---|---|---|
| GET | `/` | `page`, `pageSize`, `q`, `group`, `read` |
| GET | `/summary` | Tổng số, chưa đọc, phiên bản dữ liệu |
| GET | `/events` | SSE `notifications:update`, chỉ gửi summary |
| GET | `/:notificationId` | Nội dung chi tiết; ID là UUID |
| PATCH | `/:notificationId/read` | Đọc một thông báo |
| PATCH | `/read-all` | Đọc tất cả thông báo của tài khoản |
| GET | `/preferences` | Tùy chọn và khả năng kênh gửi |
| PUT | `/preferences` | Lưu đủ 14 cặp group/channel, cần `NOTIFICATION.MANAGE_PREFERENCE` |

Nhóm: ORDER, AUCTION, PRODUCT, SHIPPING, INVENTORY, REPUTATION, ACCOUNT. Trạng thái đọc tách biệt trạng thái gửi. `PUSH/SENT` hiện có nghĩa đã lưu trong hộp thư ứng dụng, không đồng nghĩa email hay thông báo hệ điều hành đã đến thiết bị.

Chỉ hiện liên kết chi tiết sản phẩm/đấu giá khi BE trả đúng UUID của đối tượng thuộc Seller. Chưa dẫn sang các trang đơn hàng/kho/vận chuyển còn dùng dữ liệu demo.

## Kiểm thử

Chạy BE có module Seller Notification tại cổng 3001, FE tại 8443. Không cần Cloudinary để dùng phần thông báo.

1. Đăng nhập Seller, mở Thông báo; đối chiếu số chưa đọc trên chuông.
2. Mở một thông báo, đóng rồi tải lại trang; thông báo vẫn đã đọc.
3. Tìm kiếm, lọc từng nhóm và trạng thái; thử kết quả rỗng.
4. Mở tùy chọn: không thể tắt đơn hàng/thanh toán; email chưa hoạt động. Lưu nhóm tùy chọn rồi mở lại để kiểm tra.
5. Khi có sự kiện thật mới, thông báo/số chưa đọc tự cập nhật. Mất kết nối hiển thị đang kết nối lại, không thay bằng dữ liệu mẫu.

Kiểm tra tự động: `node --test tests/seller-notification.test.mjs`, `npm run typecheck`, `npm run build`.
