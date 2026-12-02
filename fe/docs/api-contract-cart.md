# Buyer Cart — hợp đồng API đề xuất

Trạng thái: đã triển khai trong `nexus-be/src/modules/commerce`, đã kiểm thử PostgreSQL DEV.
Base URL `/api/v1` do
`src/api/client.ts` gắn sẵn. Tất cả endpoint yêu cầu phiên đăng nhập và Bearer token;
frontend gọi `request(path, init, true)` để dùng cơ chế refresh token hiện có.
Không có giỏ khách, guest token hoặc dữ liệu giỏ lưu trong localStorage/sessionStorage.

## Endpoint

| Method | URL | Body | Thành công |
| --- | --- | --- | --- |
| GET | `/api/v1/cart` | — | `200 Cart` |
| POST | `/api/v1/cart/items` | `{ "skuId": "SKU-LEICA-M11-BLACK", "quantity": 1 }` | `200 Cart` hoặc `201 Cart` |
| PATCH | `/api/v1/cart/items/{itemId}` | `{ "quantity": 3 }` | `200 Cart` |
| DELETE | `/api/v1/cart/items/{itemId}` | — | `200 Cart` |
| POST | `/api/v1/cart/validate` | `{}` | `200 Cart` |

API thật bọc snapshot trong `{ statusCode, message, data: Cart, timestamp, traceId }`.
Frontend unwrap `data` trước khi map; mock vẫn trả trực tiếp Cart. Quyền lần lượt là
`CART.VIEW`, `CART.CREATE`, `CART.UPDATE`, `CART.REMOVE_ITEM`, `CHECKOUT.START` và
đều yêu cầu role BUYER. `skuId`/`itemId` thật là chuỗi bigint dương; SKU code chỉ là nhãn.
GET tạo giỏ khi cần, hết hạn theo `CART_EXPIRATION_DAYS` (mặc định 7 ngày).
Giỏ được tuần tự hóa theo user bằng PostgreSQL transaction advisory lock và unique
index active cart hiện có. Không cần thay đổi schema. `revision` lấy từ `updated_at`
UTC dưới dạng microsecond, tăng khi đọc/cập nhật để snapshot giá mới có revision mới.
API không giữ chỗ tồn kho; bước checkout/order vẫn cần reserve và xác nhận cuối cùng.
Không nhận giá/tổng tiền từ request. Thuế/giảm giá/phí ship chưa có đầu vào tương ứng
nên trả null; không tự áp mức thuế/phí hay mã giảm giá giả định.

`{itemId}` là `cartItemId`, không phải `skuId`. POST thêm số lượng vào SKU đã có
hoặc tạo dòng mới; PATCH đặt số lượng **tuyệt đối**. Quantity là số nguyên an toàn
>= 1; xóa dùng DELETE thay vì PATCH 0. DELETE lặp lại có thể trả cùng snapshot hiện
tại để có tính idempotent. Mutation trả toàn bộ snapshot mới **sau khi commit**, kể
cả khi xóa dòng cuối. Không trả `204` cho cart mutation vì FE cần tổng tiền và badge.

BE phải kiểm tra chủ sở hữu cart/item, trạng thái SKU, tồn kho và giá trong cùng giao
dịch. Không nhận giá hoặc tổng tiền từ client. Không dựa vào quyền/role do client gửi.
`revision` tăng đơn điệu với mỗi mutation trong một cart. GET sau mutation phải trả
snapshot nhất quán, không đọc replica cũ. Frontend từ chối revision lùi; đồng bộ
giữa nhiều tab/người dùng thiết bị khác không nằm trong giai đoạn này.

## Cart response (không bọc envelope)

```json
{
  "cartId": "cart-9007199254740993",
  "revision": 1,
  "currency": "VND",
  "itemCount": 1,
  "totalQuantity": 1,
  "items": [
    {
      "cartItemId": "cart-item-1",
      "skuId": "SKU-LEICA-M11-BLACK",
      "productId": "SP-LCM11-B",
      "name": "Leica M11 Rangefinder Body Black",
      "brand": "LEICA CAMERA SYSTEM",
      "sellerName": "Artemis Studio",
      "imageUrl": null,
      "variantLabel": "Body · Đen",
      "quantity": 1,
      "maxQuantity": 5,
      "availability": "AVAILABLE",
      "unavailableReason": null,
      "unitPrice": "195000000",
      "lineTotal": "195000000"
    }
  ],
  "subtotal": "195000000",
  "tax": null,
  "discount": null,
  "shippingFee": null,
  "totalAmount": "195000000",
  "checkoutAllowed": true
}
```

- ID là chuỗi opaque, kể cả bigint; không ép sang number.
- Tiền là chuỗi số nguyên VND không âm (chấp nhận hậu tố `.00`). Mapper cũng nhận
  number nguyên an toàn để tương thích; số thập phân khác 0 hoặc number mất chính
  xác bị từ chối. FE chỉ chuẩn hóa/format bằng BigInt, không cộng/trừ/nhân/chia tiền.
- BE cung cấp `unitPrice`, `lineTotal`, `subtotal`, `totalAmount` cùng các khoản điều
  chỉnh. `null` nghĩa là chưa xác định, khác với `"0"` nghĩa là đã xác định bằng 0.
- `itemCount` là số dòng; `totalQuantity` là tổng số đơn vị, dùng cho badge header.
  FE dùng cả hai giá trị từ response, không cộng lại quantity.
- `availability`: `AVAILABLE`, `OUT_OF_STOCK`, `UNAVAILABLE`. `maxQuantity` là giới
  hạn BE cho phép mua, có thể bằng 0. Quantity đã lưu có thể lớn hơn giới hạn mới;
  BE trả `checkoutAllowed: false` để người dùng sửa/xóa dòng đó.
- Ảnh nullable; nếu có phải là URL HTTP(S) hoặc đường dẫn bắt đầu bằng một `/`.
  FE dùng fallback khi ảnh trống/lỗi. `brand`, `variantLabel` có thể là chuỗi rỗng.
- Giỏ trống trả `items: []`, counts bằng 0, subtotal/totalAmount `"0"` và
  `checkoutAllowed: false`. BE không được cho checkout nếu còn sản phẩm không khả dụng.
- Tổng là dự kiến ở bước cart; BE phải kiểm tra lại khi checkout. UI ghi:
  “Thuế, giảm giá và phí vận chuyển được xác định ở bước thanh toán...” và
  “Thanh toán an toàn qua Stripe”. Không thu thập thông tin thẻ trong cart.

## Lỗi

Theo format client hiện có: `{ "code": "INSUFFICIENT_STOCK", "message": "Chỉ còn tối đa 2 sản phẩm.", "traceId": "..." }`.

| HTTP | Code ví dụ | Xử lý FE |
| --- | --- | --- |
| 400/422 | `INVALID_QUANTITY`, `INVALID_ID` | Thông báo dữ liệu không hợp lệ |
| 401 | `UNAUTHORIZED` | Client refresh một lần; phiên hết hạn chuyển sang trạng thái khách |
| 403 | `CART_FORBIDDEN` | Hiển thị lỗi; khóa thanh toán |
| 404 | `SKU_NOT_FOUND`, `CART_ITEM_NOT_FOUND` | Thông báo, cho tải lại giỏ |
| 409 | `INSUFFICIENT_STOCK`, `SKU_UNAVAILABLE`, `PRICE_CHANGED` | Thông báo, tải lại snapshot trước khi thanh toán |
| 429/5xx | `RATE_LIMITED`, `SERVER_ERROR` | Thông báo, cho thử lại GET; không tự lặp POST |

Lỗi mạng được client chuẩn hóa thành `NETWORK_ERROR`; payload sai thành
`INVALID_CART_RESPONSE`; revision cũ thành `STALE_CART_RESPONSE`. Lỗi mutation giữ
giá/tổng đã xác nhận gần nhất và khóa checkout đến khi có snapshot thành công.
Sau lỗi mạng, server có thể đã commit: tải lại GET thay vì tự gửi lại POST.

## Hook và đồng bộ header

`CartProvider` bao quanh BuyerLayout/CartPage và trang sản phẩm. Provider dùng
`useAuth` hiện có và tạo scope mới theo `session.user.id`. Khách hoặc auth đang tải/lỗi
không gọi cart API. Logout/đổi tài khoản xóa scope, hủy request/timer và bỏ phản hồi muộn.
Lifecycle hỗ trợ setup/cleanup lặp lại của React StrictMode.

`useCart()` cung cấp snapshot cho page và header, `totalQuantity` dùng trực tiếp cho
badge. `useCartActions()` cung cấp `addItem(skuId, quantity)`,
`setQuantity(cartItemId, quantity)`, `removeItem(cartItemId)`. Add/Delete trả
`Promise<boolean>` và hiển thị lỗi/thành công qua state; không ném lỗi chưa xử lý.

PATCH debounce 500ms **theo dòng**. Quantity draft chỉ phục vụ ô nhập; giá và tổng
không đổi đến khi BE trả snapshot. Mọi GET/mutation được tuần tự hóa, PATCH đã xếp
hàng nhưng lỗi thời bị bỏ, PATCH đang chạy hoàn tất trước yêu cầu mới nhất. Điều này
tránh dựa vào AbortController để đoán một mutation đã bị hủy ở server hay chưa.
Xóa hủy draft/timer của dòng trước khi DELETE. Add cùng SKU được chặn gửi trùng khi
request còn pending. Checkout bị khóa khi trống/lỗi/đang tải/đang có draft hoặc mutation,
hoặc BE không cho phép; nút gọi POST `/cart/validate`, chỉ điều hướng `#/buyer/checkout`
sau snapshot hợp lệ. `#/checkout` là alias cho màn hình xem lại giỏ. Chưa tạo đơn hay
tích hợp Stripe. Không chuyển route nếu người dùng đã rời trang khi request đang chạy.

`useCart().updateCart()` hủy timer debounce, xếp các draft mới nhất vào hàng đợi PATCH,
đợi các write đang chạy rồi GET lại snapshot. Bấm trùng dùng chung promise; lỗi write
không bị GET thành công che mất. Có thể cập nhật/tải lại lần nữa để khôi phục.
`isUpdating` và `isValidating` phân biệt trạng thái của hai nút.

`CartAddItemDummy` là harness nút “Thêm vào giỏ”, nhận `skuId`/`quantity` và đặt trong
provider; được kiểm tra cùng CartPage và badge trong `tests/cart-ui.test.mjs`.
`CartAddButton` được ghép vào BuyerHomePage qua callback renderPurchaseAction của
catalog; nút dùng skuId được chọn, quantity và kết quả addItem thật, không toast thành
công giả. Product detail có thể chọn SKU. Header catalog và cart dùng chung badge.
TODO: checkbox từng dòng/chọn tất
cả chỉ triển khai sau khi có hợp đồng API selection; hiện checkout toàn giỏ.

## Mock/demo

- `VITE_USE_MOCK_API=true`: service cart nạp động `src/mocks/cart.ts`.
- `DEV && VITE_ENABLE_DEMO=true`: service cũng có thể dùng mock; production không
  kích hoạt demo bằng cờ này. Cờ mock API explicit vẫn được tôn trọng như repo hiện có.
- Khi cả hai không bật, service gọi API thật, không fallback sang mock khi API lỗi.
- Mock là bộ mô phỏng server trong bộ nhớ của từng provider. Chỉ mock tính tiền bằng
  BigInt và trả snapshot hoàn chỉnh. Reload/đổi account tạo lại dữ liệu demo, không persist.
- `createMockCartApi({ empty: true })`, `{ unavailable: true }`, `{ latencyMs: 0 }`
  hỗ trợ kiểm tra giỏ trống, hết hàng và độ trễ. SKU mẫu cho Add là `SKU-LEICA-M11-BLACK`.
- `App.tsx` bọc luồng thật bằng AuthProvider và CartProvider. Khi bật demo,
  DemoBuyerPortal dùng CartSession với mock API riêng và cùng CartPage/badge.
  Đường dẫn giỏ hàng là `#/cart` hoặc `#/buyer/cart`; xem `docs/buyer-cart-ui.md`.

## Kiểm chứng

Chạy `node --test tests/cart-foundation.test.mjs`, `npm run typecheck`; build qua
`node --input-type=module -e "import { build } from 'vite'; await build({ envDir: false });"`.
Test dùng Vite SSR loader sẵn có với `envDir: false`, không đọc `.env`, không thêm
dependency hay sửa package/lockfile. Test tập trung vào Bearer token/đúng endpoint,
snapshot BE, debounce/race, lỗi, cleanup và mock. Các giai đoạn UI tiếp theo cần kiểm
tra public route, guest, responsive, badge và nút Add qua React.
