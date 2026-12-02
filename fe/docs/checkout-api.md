# Checkout tạo đơn thật

Checkout gọi `POST /api/v1/orders/checkout` với địa chỉ, SKU/số lượng, phương thức thanh toán/vận chuyển và Idempotency-Key. BE tự xác định Seller, giá và tách đơn. Chỉ sau khi nhận đơn có orderId/orderCode/paymentId từ BE mới xóa giỏ, tải thông báo máy chủ và chuyển sang danh sách đơn.

Không tự tạo mã `NX-${Date.now()}` hoặc đơn localStorage, không tự phát thông báo đặt thành công. Danh sách đơn chỉ hiển thị kết quả API; lỗi API không dùng cache cũ làm bằng chứng đơn đã tồn tại. Các bản ghi cục bộ cũ không tự chuyển thành đơn thật và không bị xóa tự động trong thay đổi này.

CheckoutSubmission chống gửi hai lần, giữ cùng khóa khi mất mạng và chặn đổi nội dung trong lúc chưa xác định kết quả. Lỗi nghiệp vụ giải phóng yêu cầu để sửa lại. Nếu đơn đã tạo mà xóa giỏ thất bại, vẫn chuyển sang đơn thật kèm cảnh báo dọn giỏ, không tạo lại đơn.

Đơn từ phiên đấu giá dùng `POST /api/v1/orders/auction/{auctionId}` với phương thức vận chuyển, phương thức thanh toán online do Buyer chọn và Idempotency-Key; địa chỉ chỉ cần khi tạo đơn mới. BE xác minh người thắng cùng hạn thanh toán từ DB, tạo order, reservation và payment record trong cùng transaction, đồng thời giữ idempotency. VietQR chuyển tiếp sang trang/API QR hiện có; webhook có chữ ký cập nhật payment, order và settlement đấu giá theo callback dùng chung. Lựa chọn cổng đang chờ cấu hình vẫn theo hành vi hiện tại của Checkout; COD không áp dụng cho order đấu giá.

Kiểm thử `tests/checkout-submission.test.mjs` kiểm API thật được gọi, khóa idempotency, lỗi tồn kho, lỗi mạng, double click và phản hồi không có xác nhận đơn. Trình duyệt fixture xác nhận lỗi BE không xóa giỏ; luồng thành công có thứ tự POST → xóa giỏ → tải thông báo. Đã đối chiếu thêm đơn COD do người dùng tự đặt: có DB, reservation CONFIRMED và hàng chờ xuất của đúng Seller.
