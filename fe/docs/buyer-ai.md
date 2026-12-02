# Chat AI Buyer

Buyer mở nút **Chat** ở góc màn hình hoặc biểu tượng chat trên header. Cửa sổ có hai tab **Nhắn người bán** và **Trợ lý AI**. Nút **Chat ngay** ở chi tiết sản phẩm hoặc **Chat với Người bán** ở đơn hàng/đấu giá mở đúng hội thoại với gian hàng và ngữ cảnh tương ứng. Chọn tab Trợ lý AI để dùng các tính năng AI; hội thoại AI không được gửi sang Seller.

## Chạy cùng backend

1. Lấy nhánh FE `feature/buyer-ai-assistant` và BE `feature/buyer-ai-assistant-API`.
2. Chạy `npm ci` trong từng repo. Cấu hình BE theo `.env.example` của BE, gồm kết nối DB, xác thực, origin FE và `GEMINI_API_KEY`. Xem thêm `docs/buyer-ai.md` của BE.
3. Chạy BE (`npm run dev`, mặc định cổng 3001), sau đó FE (`npm run dev`, mặc định cổng 8443).
4. Đăng nhập Buyer tại `http://localhost:8443`, mở Chat → Trợ lý AI.

AI luôn gọi API thật `/api/v1/buyer/ai/*`. Key Gemini chỉ đặt trong `.env` của BE, không đặt trong biến `VITE_` hay commit lên Git. Nếu chạy BE riêng, mỗi thành viên có thể dùng key từ Google project riêng. FE mặc định proxy `/api` tới `http://127.0.0.1:3001`; nếu đổi BE, đặt biến môi trường `NEXUS_API_TARGET` cho tiến trình chạy Vite.

## Phạm vi và giới hạn

- Tìm sản phẩm đang bán/còn hàng theo từ khóa và ngân sách; thẻ gợi ý dùng tên, ảnh, giá và ID do BE trả về.
- Hướng dẫn dùng giỏ hàng, checkout, COD, VietQR và đấu giá. Có thể chuẩn bị thêm giỏ và mở trang, không đặt đơn/thanh toán/trả giá, đọc đơn cá nhân hay nhắn Seller.
- So sánh cơ bản theo dữ liệu công khai được cung cấp; tìm phiên đấu giá từ API thật và mở đúng chi tiết. Chưa đọc thông số kỹ thuật/đánh giá, không cập nhật giá đấu realtime trong chat.
- Tối đa 1200 ký tự/câu hỏi; gửi 6 tin gần nhất làm ngữ cảnh; tối đa 4 thẻ sản phẩm/câu trả lời.
- Hội thoại nằm trong bộ nhớ FE: đóng/mở khung vẫn giữ, tải lại trang/đăng xuất sẽ xóa.
- Có Dừng, Thử lại, Cuộc trò chuyện mới, thông báo lỗi kết nối/hạn mức. Giá/tồn kho cần kiểm tra lại ở trang sản phẩm.

## Kiểm tra nhanh

Hỏi một sản phẩm theo ngân sách và mở thẻ để đối chiếu. Hỏi hướng dẫn VietQR/đấu giá. Thử Dừng/Thử lại, đóng/mở cửa sổ và Cuộc trò chuyện mới. AI phải từ chối tự kiểm tra hoặc hủy đơn cá nhân; không được báo đã đặt/thanh toán/hủy thành công.

Nhắn `Thêm 2 mẫu đó vào giỏ` sau khi có gợi ý: AI phải chuẩn bị đúng sản phẩm, hiển thị biến thể/số lượng và đợi bấm **Xác nhận thêm vào giỏ**. Chỉ báo thành công sau API giỏ hàng trả thành công, badge cập nhật cùng trang giỏ. Thử hết hàng, nhiều biến thể, số lượng đã có trong giỏ và lỗi API.

Kết quả đã thêm được giữ cùng hội thoại khi đóng/mở khung, kể cả khi API hoàn tất lúc khung đang đóng. Một đề xuất đã thành công hiện biên nhận và nút mở giỏ, không hiện lại như thao tác chưa thực hiện. Tải lại trang hoặc tạo hội thoại mới sẽ xóa phần ghi nhớ này, không xóa giỏ trên BE.

Nhắn `Mở giỏ hàng`, `Mở đơn hàng`, `Mở trang sản phẩm` hoặc `Mở phiên đấu giá`: câu trả lời có nút điều hướng tương ứng. Các lối tắt này cũng có sẵn trên đầu khung chat. Yêu cầu phiên cụ thể sẽ lấy danh sách phiên thật; các ID và đường dẫn đều được kiểm tra, không mở URL tùy ý do AI tạo.

Kiểm tra tự động: `npm run typecheck`, `node --test tests/buyer-ai.test.mjs`, `npm run build`. Test tự động dùng phản hồi giả lập, không gọi Gemini hoặc ghi dữ liệu vào DB chung.
