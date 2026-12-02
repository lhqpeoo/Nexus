# Đăng sản phẩm Seller

## Chạy và sử dụng

1. Chạy BE có module Seller Product tại cổng 3001; chạy FE `npm run dev` (cổng 8443).
2. Đăng nhập tài khoản có role SELLER và quyền PRODUCT.LIST / PRODUCT.CREATE.
3. Mở `#/seller/products` → **Đăng sản phẩm**, hoặc `#/seller/products/create`.
4. Nhập tên, mô tả, danh mục, tình trạng, giá VND, số lượng, kho và khối lượng gram. Thương hiệu và SKU không bắt buộc.
5. Bấm **Đăng bán sản phẩm** hoặc **Lưu nháp**. Thành công chuyển về danh sách, có thông báo mã sản phẩm.

Trang này luôn dùng API thật, kể cả khi các trang demo khác đang bật. `VITE_ENABLE_DEMO=false` dùng được. Danh mục và kho lấy từ API; không tự tạo dữ liệu thay thế khi API lỗi. Danh sách chỉ hiển thị sản phẩm của Seller đăng nhập, có tìm kiếm, lọc trạng thái và phân trang.

Người dùng chọn JPG/PNG/WebP từ máy (tối đa 5 MB/ảnh). FE xem trước, gửi file tới `POST /api/v1/seller/products/images`; BE xác thực Seller rồi upload lên Cloudinary, trả URL HTTPS. Form hiển thị trạng thái, cho xóa và tải lại ảnh lỗi; nút lưu bị khóa khi còn ảnh đang tải hoặc lỗi. Ảnh đầu tiên là ảnh đại diện. Số ảnh theo API, tối đa 5.

Khi đăng sản phẩm, FE chỉ gửi URL đã upload thành công trong `images`; BE lưu URL vào `product_images` trên Supabase. File ảnh nằm online trên Cloudinary, dùng chung giữa các máy trong nhóm. Form chỉ nhận ảnh từ máy và không còn ô dán URL ngoài. Các URL ảnh đã lưu trước đó vẫn hiển thị như cũ; ảnh local cũ vẫn đọc được trên BE development nhưng không chuyển tự động lên Cloudinary.

Mỗi thành viên chạy BE riêng cần cấu hình `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` trong BE `.env`. Không dùng `VITE_*` cho các giá trị bí mật. FE không nhận API Secret. Thiếu cấu hình hoặc thiếu quyền upload sẽ hiển thị lỗi, không âm thầm lưu ảnh xuống máy.

## Kiểm tra

```powershell
npm run typecheck
npm run build
node --test tests/seller-product.test.mjs tests/cart-foundation.test.mjs tests/cart-ui.test.mjs
```

Kiểm thử tự động FE gồm validation, giới hạn giá theo schema PostgreSQL, dữ liệu danh mục/kho từ API, nhãn lỗi, ảnh trống, request thật qua API client và retry key. BE có kiểm thử đăng nhập → tạo → đọc lại trên PostgreSQL DEV, hoàn tác dữ liệu test.

Nút lưu khóa trong lúc gửi. Khi mạng lỗi và gửi lại cùng nội dung trên form, giữ nguyên Idempotency-Key để BE trả lại kết quả cũ nếu đã lưu. Sau khi rời hoặc tải lại trang, form không lưu vào trình duyệt; nên kiểm tra danh sách trước khi tạo lại một yêu cầu chưa rõ kết quả.

Chưa thuộc task này: sửa/xóa sản phẩm, đăng bán lại bản nháp, biến thể nhiều SKU. Các trang Seller khác vẫn giữ luồng hiện có của dự án.
