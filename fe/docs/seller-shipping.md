# Quản lý vận đơn Seller

Trang `#/seller/shipping` gọi API BE thật. Tạo nhãn được thực hiện trước hoặc sau xuất kho. Tổng tồn chỉ giảm khi Seller xác nhận tại Quản lý kho. Chi tiết vận đơn có liên kết sang Kho; nếu cập nhật giao hàng trước khi xuất, hiển thị hướng dẫn từ lỗi `STOCK_NOT_DISPATCHED`.

Không có kết quả tìm kiếm/lọc hoặc chưa có vận đơn đều hiển thị `No Data`, có nút xóa bộ lọc. Tải chi tiết thất bại không hiển thị đang tải vô hạn.

Lỗi nghiệp vụ 4xx giải phóng thao tác đang chờ và tải lại trạng thái máy chủ, cho phép sửa dữ liệu hoặc chọn thao tác khác. Lỗi mạng/timeout/429/5xx giữ khóa yêu cầu cũ vì chưa biết server đã ghi hay chưa; nút thử lại luôn gửi cùng Idempotency-Key/eventKey. Đóng thông báo lỗi không làm mất nút thử lại thao tác đang chờ. Khóa đồng bộ bằng ref để tránh hai lần nhấn liên tiếp, hủy request khi rời trang.

Logic được tách vào hook `use-seller-shipping`, trạng thái/nhãn hiển thị ở `shipping-presentation`, trang React dưới 200 dòng. Không thay đổi cấu hình API hay bật mock cho ứng dụng.

Giờ vận chuyển và ngày đặt đơn Buyer hiển thị theo `Asia/Ho_Chi_Minh` qua helper `utils/date-time`, không cộng 7 giờ thủ công. API phải trả ISO có múi giờ. Ví dụ `2026-11-02T17:54:36Z` hiển thị `00:54:36 3/11/2026`. Kiểm thử giao ngày UTC/Vietnam: `tests/date-time.test.mjs`.

Kiểm tra tự động: `node --test tests/shipping-ui.test.mjs tests/shipping-recovery.test.mjs`, typecheck và build. Đã kiểm tra thêm trên trình duyệt bằng fixture riêng cho lỗi 409, lỗi mạng và gửi lại cùng khóa; fixture không kết nối DB.
