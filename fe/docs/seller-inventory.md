# Quản lý kho

Đổi nhãn Kho & SKU thành Quản lý kho ở menu Seller và truy cập nhanh. URL cũ `#/seller/inventory` và alias `#/seller/sku` vẫn dùng được. Tất cả dữ liệu trang mới lấy từ `/api/v1/seller/inventory`, không dùng sellerInventorySeed hoặc bộ đếm 12 cố định.

## Chức năng

- Tìm tên sản phẩm/mã SKU chờ 300 ms, lọc kho và tình trạng, phân trang. Tổng tồn/có thể bán/giữ chỗ/không khả dụng lấy từ tổng hợp của BE theo filter.
- Danh sách bảng trên màn hình rộng, thẻ trên màn hình hẹp. Giải thích SKU và công thức tồn kho ngay trên trang.
- Mở chi tiết theo inventory UUID; gọi detail và movements riêng, không dùng lại product list.
- Lịch sử biến động chỉ đọc, phân trang, không có nút sửa/xóa.
- Nhập thêm hàng, xuất/giảm thực tế, đánh dấu không khả dụng hoặc khôi phục. Nhập số lượng thay đổi và lý do; không nhập đè tổng tồn hoặc giữ chỗ.
- Validate số nguyên dương, giới hạn int32, lý do 5–350 ký tự, khả dụng/unavailable trước submit. BE kiểm tra lại khi khóa bản ghi.
- Khóa nút và form khi đang gửi; giữ cùng Idempotency-Key cho retry cùng nội dung. Nếu version thay đổi, hiển thị lỗi và yêu cầu tải lại chi tiết.
- Hiển thị loading/error/retry/No Data; hủy request khi đổi filter, route hoặc unmount; popup hỗ trợ Escape và focus bằng native dialog.
- Làm mới dữ liệu tải lại cả tồn kho và đơn chờ xuất; phân trang đơn bị khóa trong lúc tải và đồng bộ khi BE điều chỉnh số trang. Sau khi lưu điều chỉnh, lịch sử trở về trang đầu để hiện biến động mới. Tiêu đề/nút đóng popup giữ trên cùng khi cuộn.

Quyền điều chỉnh do API options trả về. Trang cần Seller và quyền PRODUCT.LIST; điều chỉnh cần PRODUCT.UPDATE trong bộ quyền BE hiện có.

Phần giữ/nhả hàng tự động thuộc luồng Checkout/Auction, không nằm trong thay đổi này. Trang không giả lập reservation hoặc tăng giảm stock localStorage. Giá trị giữ chỗ là số thực tế trong DB.

Mã kho mặc định cấu hình sai được báo rõ, không tự thay DB. Kho seed có tên “Kho Hàng Ảo” vẫn được hiển thị nguyên tên do DB cung cấp; FE không dùng dữ liệu mẫu để thay thế khi API lỗi.

Kiểm thử: `node --test tests/seller-inventory.test.mjs`, `npm run typecheck`, `npm run build`. BE có test API và PostgreSQL rollback integration tương ứng.


## Hoàn tất vòng đời giữ hàng

Trong Quản lý kho, mục **Đơn hàng chờ xuất kho** nằm trước danh sách SKU. Dữ liệu từ API thật, chỉ hiển thị đơn của Seller đã PAID hoặc COD PROCESSING có giữ hàng CONFIRMED. Không có đơn hợp lệ hiển thị No Data. Xác nhận xuất hàng cần ghi chú và tick đã xuất đúng hàng; khóa nút ngay khi gửi, retry dùng cùng Idempotency-Key, xung đột yêu cầu tải lại. Thành công refresh cả đơn và số liệu kho.

Tạo đơn online giữ hàng 30 phút theo config BE, COD giữ hàng xác nhận để chuẩn bị. Thanh toán chưa trừ tổng tồn; Seller xác nhận xuất mới trừ total/reserved và đơn chuyển SHIPPING. Buyer có nút hủy đơn chưa thanh toán/COD chưa xuất, bắt buộc lý do; đơn đã trả tiền hoặc đã giao phải qua nghiệp vụ riêng. Danh sách đơn lấy trạng thái mới nhất từ BE, không để cache thiết bị ghi đè PAID/SHIPPING/CANCELLED.

Người thắng đấu giá có link tạo đơn trên chi tiết phiên; route #/buyer/auction-checkout/:uuid lấy kết quả/giá/hạn từ BE, chọn địa chỉ chính chủ và phương thức online. Không gửi giá/SKU/seller từ FE. Tạo đơn không đồng nghĩa đã thu tiền. Callback muộn đưa PAYMENT_REVIEW và hiển thị cần đối soát. Chưa tích hợp luồng thu tiền/carrier/hoàn tiền thật trong phần kho.

Dashboard chỉ số SKU có thể bán và tình trạng kho dùng GET /seller/inventory/overview, không dùng số giả hoặc ngưỡng sắp hết hàng tự đặt. Các widget ngoài kho thuộc task khác.

Lưu ý dữ liệu cũ: đơn/auction không có reservation không thể xác nhận xuất hoặc chuyển đơn đấu giá; BE cần đối soát/backfill riêng, không tự trừ tồn ngược. Chưa đổi schema UUID.

Kiểm thử thêm: node --test tests/stock-orders.test.mjs tests/seller-inventory.test.mjs. Kiểm service UUID/key/abort, xác nhận xuất, điều kiện hủy, trạng thái payment review/failure và số liệu dashboard.
