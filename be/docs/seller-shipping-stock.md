# Vận đơn và tự động trừ tồn kho

Tạo vận đơn chuẩn bị nhãn `READY_FOR_PICKUP`, không thay đổi trạng thái đơn, tổng tồn hoặc lượng giữ chỗ. Hỗ trợ tạo nhãn khi đơn đã xác nhận xuất kho (`SHIPPING`). Phí/hãng vẫn lấy từ checkout.

Luồng Seller hiện tại là **Tạo vận đơn → Đã lấy hàng → Đang giao → Đã giao**. Không còn mục Đơn hàng chờ xuất kho hoặc nút xác nhận xuất riêng trong trang Đơn hàng. Khi vận đơn chuyển sang `PICKED_UP`, BE khóa order trước shipment, kiểm tra thanh toán thành công/COD và giữ hàng xác nhận khớp đủ từng SKU. `ShipmentOrderService` gọi dịch vụ kho trong cùng transaction để trừ total/reserved, đổi reservation sang COMMITTED, allocation sang SHIPPED và order sang SHIPPING. Lịch sử kho, order và shipment commit hoặc rollback cùng nhau.

API cập nhật trạng thái chuẩn: `PATCH /api/v1/seller/shipping/shipments/:shipmentId/status`, yêu cầu SELLER và `SHIPPING.UPDATE_STATUS`. Body nhận `status`, `ghnStatus` (tùy chọn), `note` (tùy chọn) và `eventKey` (tùy chọn; server tự tạo nếu thiếu). Gửi lại cùng eventKey trả kết quả đã lưu. Trạng thái `DELIVERED` và `CANCELLED` là trạng thái cuối, không cho chuyển tiếp ngược. `ghnStatus` được ghi cùng ghi chú lịch sử vận đơn.

Giao diện mô phỏng GHN Staging cập nhật theo đơn hàng qua `PATCH /api/v1/shipping/orders/:orderId/status` với `{ status, ghnStatus }`; route này yêu cầu JWT cùng quyền `SHIPPING.UPDATE_STATUS`, cho phép Seller sở hữu đơn hoặc Admin. Route tìm vận đơn theo mã/UUID/ID đơn hàng rồi dùng chung state machine và transaction của API chuẩn. Trạng thái cũ `PENDING`/`READY_TO_PICK` được chuẩn hóa thành `READY_FOR_PICKUP`, `PICKED` thành `PICKED_UP`; `FAILED` cũng là trạng thái cuối trên route mô phỏng.

Shipment, order và các thay đổi thanh toán COD được ghi trong cùng database transaction. Khi giao thành công, order chuyển `COMPLETED`; nếu payment method là COD, payment chuyển `SUCCEEDED` và được đánh dấu thời điểm thanh toán (`paid_at`). Schema hiện dùng `payments.status` thay cho cột `payment_status` riêng. Các bước giao hàng tiếp theo không trừ kho thêm. Đơn đã xuất theo code cũ được kiểm tra lượng COMMITTED đầy đủ và không bị trừ lại khi lấy hàng. Hủy nhãn chưa lấy giữ nguyên tổng tồn và giữ chỗ, không hủy mua hàng.

Shipping gọi `ShipmentOrderService` của Checkout trong cùng transaction để ghi nhận hoàn tất hoặc lịch sử giao thất bại/hoàn hàng. Hủy nhãn chỉ hủy nhãn, không hoàn tồn, không khôi phục trạng thái đơn cũ, không làm sống lại đơn Buyer đã hủy. Một nhãn hủy sau xuất kho có thể được tạo lại mà không trừ tồn thêm.

Đơn `DELIVERING` từ code cũ có nhãn chưa bàn giao và giữ chỗ xác nhận hợp lệ được trừ kho khi lấy hàng. Đơn hủy/chờ hoàn tiền/chưa thanh toán hoặc thiếu giữ hàng hợp lệ bị chặn lấy hàng. Không tự dựng giữ hàng hoặc trừ tồn lịch sử khi tải danh sách. Đơn cũ thiếu chứng từ cần đối soát riêng.

Ví dụ mua 2 từ tổng tồn 10: đặt COD giữ 2 (tổng 10, có thể bán 8); tạo nhãn không đổi; Đã lấy hàng chuyển tổng tồn xuống 8 và giữ chỗ về 0, có thể bán vẫn là 8.

Kiểm thử rollback trên DB DEV:

```powershell
$env:NODE_ENV='development'
$env:NEXUS_SHIPPING_STOCK_SQL_TEST='1'
$env:NEXUS_STOCK_SQL_TEST='1'
node node_modules/vitest/vitest.mjs run tests/shipping-stock-postgres.test.ts tests/stock-lifecycle-postgres.test.ts --maxWorkers=2 --testTimeout=45000
```

Fixture tạo trong transaction và rollback, kiểm cả Pg và Drizzle. Bao phủ tạo nhãn không trừ, lấy hàng tự trừ một lần, retry, toàn bộ vòng giao hàng, hủy/tạo lại nhãn, dữ liệu cũ đã xuất/chưa xuất, đơn Buyer hủy/chờ hoàn tiền/chưa thanh toán/thiếu giữ hàng và rollback khi ghi lịch sử kho thất bại. Không gửi yêu cầu tới hãng vận chuyển thật.

## Thời gian UTC

Thời gian shipment/history được đọc từ PostgreSQL dưới dạng JSON text để giữ offset của `timestamptz` và tránh node-postgres tự hiểu `timestamp without time zone` theo múi giờ của máy BE. `utcTimestamp` chuẩn hóa timestamp không có offset theo quy ước lưu UTC của dự án; timestamp đã có offset chỉ đổi sang ISO UTC một lần. Transaction ghi vận đơn dùng `SET LOCAL TIME ZONE 'UTC'`. Không cập nhật hoặc cộng giờ vào các dòng lịch sử cũ.

Kiểm thử giờ: `tests/utc-timestamp.test.ts`; kiểm thử PostgreSQL kiểm tra thời gian tạo nhãn, lịch sử và giao thành công sát giờ thực tế thay vì chậm 7 tiếng.
