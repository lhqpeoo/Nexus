# Hỗ trợ đơn hàng

Trang `/support/orders` dùng API thật, thay cho dữ liệu mẫu và thao tác xác nhận giả. Dùng chung bộ hiển thị đơn với Admin để nhất quán tên trạng thái, màu sắc, tiền và giờ Việt Nam; điều hướng chi tiết và Back luôn ở `/support/orders`.

## Chức năng

- Tìm mã đơn, tên Buyer/Seller; lọc trạng thái và khoảng ngày, xóa bộ lọc, phân trang 10/20/50 dòng.
- Tổng quan theo từ khóa/ngày, các trạng thái thanh toán, vận chuyển, hoàn hàng và hoàn tiền riêng biệt.
- Chi tiết có ảnh sản phẩm, dữ liệu tại thời điểm mua, người mua/người bán, người nhận, vận đơn và lịch sử.
- Hủy đơn đủ điều kiện với lý do; chỉ hiện nút theo khả năng do BE trả về.
- Ghi nhận yêu cầu hoàn tiền, duyệt/từ chối, xác nhận đã hoàn thủ công kèm mã giao dịch và bằng chứng; xem hồ sơ hậu mãi và biên nhận.
- Loading, lỗi API có thử lại, danh sách trống và tự làm mới mỗi 30 giây khi tab hiển thị; làm mới khi quay lại tab. Support không gọi luồng WebSocket chỉ dành cho Admin.

## Chạy và thử

Chạy BE cùng phiên bản, cấu hình `.env` riêng, sau đó đăng nhập Support tại `http://localhost:8443/support/orders`. API dùng chung dưới `/api/v1/admin/orders` nhưng quyền được kiểm soát ở BE theo role SUPPORT và từng quyền ORDER.*. Không dùng dữ liệu mẫu khi API lỗi.

1. Tìm một mã có thật, thử từ khóa không tồn tại và Xóa bộ lọc.
2. Lọc Đã hủy/Đang vận chuyển/Đang hoàn tiền, thử Trước/Sau và số đơn mỗi trang.
3. Mở chi tiết; kiểm tra ảnh, trạng thái, lịch sử, thông tin giao hàng; quay lại phải về Đơn hàng Support.
4. Trên đơn thử chưa thanh toán/COD chưa có vận đơn và chưa xuất, mở Hủy, nhập lý do và xác nhận; kiểm tra lịch sử và giữ chỗ đã giải phóng.
5. Trên đơn thử đủ điều kiện hoàn tiền, nhập lý do, link bằng chứng, xác nhận hàng về nếu đã xuất; duyệt hoặc từ chối. Chỉ xác nhận đã hoàn sau khi thật sự kiểm tra khoản tiền được trả.
6. Với tài khoản chỉ có ORDER.VIEW, không có nút hủy hoặc xử lý hoàn tiền; tài khoản thiếu ORDER.LIST thấy lỗi quyền truy cập.

Không có thao tác xuất Excel giả. Chưa tích hợp hoàn tiền tự động; biên nhận là chứng từ nội bộ, không phải hóa đơn thuế.
