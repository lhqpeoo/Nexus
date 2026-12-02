# Giao diện giỏ hàng Buyer

Giao diện đối chiếu trang Giỏ hàng trong Figma NEXUS CHUẨN, sử dụng nền API/hook
đã có trong `docs/api-contract-cart.md`.

## Đường dẫn

- `#/cart` và `#/buyer/cart`: mở trực tiếp giỏ hàng, kể cả khi chưa đăng nhập.
- Khách thấy lời nhắc đăng nhập; tài khoản thiếu vai trò BUYER thấy thông báo quyền.
- Đăng nhập từ giỏ hàng sẽ quay về `#/cart`.
- Header và trang dùng chung CartProvider, badge lấy `totalQuantity` từ server.
- Buyer đã đăng nhập dùng chung header, tìm kiếm, menu và footer với trang chủ.
  Mục Giỏ hàng và icon giỏ có trạng thái đang mở; menu cuộn ngang trên mobile.
- Nút thanh toán gọi POST `/cart/validate`, chỉ mở `#/buyer/checkout` sau khi hợp lệ.
  `#/checkout` là alias. Checkout dùng chung giỏ server, cho phép chọn địa chỉ và
  đơn vị vận chuyển GHN/GHTK, tạo đơn qua API, xóa giỏ rồi chuyển tới `#/buyer/orders`.
  Giao dịch qua VNPAY, MoMo và Stripe vẫn chờ cấu hình cổng/callback.

## Xem demo bằng PowerShell

```powershell
cd nexus-fe
$env:VITE_ENABLE_DEMO = "true"
$env:PORT = "8445"
npm run dev
```

Mở `http://127.0.0.1:8445/#/cart`, chọn tài khoản Buyer mẫu rồi đăng nhập.
Demo dùng cùng CartPage, controller và badge với luồng thật, chạy mock server trong
bộ nhớ. Rời giỏ rồi quay lại giữ snapshot; reload/đăng xuất tạo lại dữ liệu demo.
Không lưu dữ liệu giỏ vào localStorage hoặc sessionStorage. Các trang demo Buyer
khác vẫn giữ header, footer và điều hướng hiện có.

Luồng thật sử dụng AuthProvider hiện tại và `GET/POST/PATCH/DELETE /api/v1/cart...`;
backend đã triển khai hợp đồng và API đọc catalog trong `nexus-be`. Khi chạy thật, tắt
`VITE_ENABLE_DEMO` và `VITE_USE_MOCK_API`; không tự chuyển sang mock nếu API lỗi.

## Chạy với backend thật

Terminal backend (cần `.env` PostgreSQL và cấu hình JWT hiện có):

```powershell
cd nexus-be
npm run dev
```

Terminal frontend:

```powershell
cd nexus-fe
$env:VITE_ENABLE_DEMO = "false"
$env:VITE_USE_MOCK_API = "false"
$env:PORT = "8443"
npm run dev
```

Mở `http://localhost:8443/#/buyer/products`, đăng nhập Buyer thật, mở chi tiết sản phẩm,
chọn SKU/số lượng rồi Thêm vào giỏ. Mở `#/cart` hoặc icon header để sửa/xóa.
Proxy `/api` trỏ backend `http://127.0.0.1:3001`; backend FRONTEND_ORIGIN phải khớp
`http://localhost:8443`. Không dùng tài khoản demo Figma cho đăng nhập thật.
Giỏ lưu trong PostgreSQL và còn sau reload. Checkout gọi API validate trước khi
chuyển route; đơn hàng được lưu trong PostgreSQL và hiển thị qua danh sách đơn thật.

## Hành vi

- Responsive: danh sách dạng cột trên desktop, thẻ trên mobile; summary nằm dưới
  danh sách khi màn hình hẹp. Không áp dụng min-width desktop cho trang giỏ.
- Có loading skeleton, giỏ trống, lỗi và tải lại, ảnh dự phòng, trạng thái hết hàng.
- Tăng/giảm hoặc nhập số lượng nguyên trong giới hạn tồn kho; cập nhật thành tiền
  ngay và PATCH tự động debounce 500 ms. Xóa sản phẩm tự gửi DELETE.
- Lỗi PATCH giữ lỗi và khóa thanh toán đến khi tải lại.
  Tăng/giảm và xóa bị khóa trong lúc cập nhật/kiểm tra thanh toán.
- Số lượng draft, thành tiền và tổng dự kiến cập nhật ngay; đơn giá vẫn lấy từ server.
- Xóa hủy draft của dòng. Checkout bị khóa khi có thay đổi chưa xác nhận, lỗi,
  đang tải, giỏ trống hoặc server không cho phép.
- Khoản thuế/giảm giá/vận chuyển `null` hiện “Chưa xác định”, khác giá trị `0`.
- Phí vận chuyển là 30.000₫/người bán với GHN hoặc 20.000₫/người bán với GHTK;
  phí và tổng thanh toán trong Checkout cập nhật theo lựa chọn và được xác nhận lại
  từ API khi tạo đơn.
- Thanh toán toàn giỏ; chưa có checkbox chọn từng dòng do chưa có API selection.

## Kiểm tra

```powershell
node --test --test-concurrency=1 tests/cart-foundation.test.mjs tests/cart-ui.test.mjs
npm run typecheck
node --input-type=module -e 'import { build } from "vite"; await build({ envDir: false });'
```

Test UI bao gồm route public, guest/role, loading, giỏ trống, hết hàng, draft quantity,
tổng tiền dùng chung badge, Add/Delete, lỗi mutation và khôi phục; cập nhật ngay trong
debounce/PATCH đang chạy, chặn bấm trùng và layout Buyer chung.
Kiểm tra trực quan qua trình duyệt hiện chưa thực hiện được do browser tool bị tắt.
