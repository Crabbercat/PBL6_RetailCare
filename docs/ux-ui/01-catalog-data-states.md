# Phần 1 — Catalog, tồn kho và trạng thái dữ liệu

## Phạm vi

Rà soát và cải thiện các trạng thái khi catalog không tải được, đang tải, rỗng dữ liệu và khi trang Deals không có sản phẩm phù hợp.

## Lỗi đã phát hiện

- Frontend gọi API catalog qua Gateway tại `localhost:8081`, nhưng tại thời điểm kiểm tra request thất bại.
- Trang chủ hiển thị `No products are currently available.` dù nguyên nhân thực tế là lỗi kết nối API. Người dùng khó phân biệt “không có sản phẩm” với “hệ thống đang lỗi”.
- Trang Shop và Deals chỉ hiển thị lỗi dạng văn bản, chưa có hành động phục hồi.
- Trang Deals lọc theo giá và trạng thái `ACTIVE` nhưng chưa lọc `quantity > 0`, khiến sản phẩm hết hàng có thể xuất hiện trong danh sách deal.

## Điều chỉnh đã thực hiện

- Thêm nút `Try again` cho các lỗi tải catalog ở Home, Shop và Deals.
- Thêm đường lui `Browse shop` tại trạng thái lỗi/rỗng trên trang chủ.
- Bổ sung thông điệp hướng dẫn người dùng kiểm tra catalog service thay vì hiển thị lỗi kỹ thuật dài.
- Thêm trạng thái empty state có nội dung và CTA rõ ràng.
- Deals chỉ nhận sản phẩm có giá, trạng thái active và số lượng lớn hơn 0.
- Thêm `reloadKey` để retry tạo lại request đúng theo vòng đời React.

## Kiểm tra

- `npm run build`: đạt.
- `npm test -- --run`: đạt, 3 test files / 6 tests.
- Kiểm tra thủ công trên `localhost:5173`: trạng thái lỗi API được phân biệt với trạng thái không có sản phẩm.

## Còn tồn đọng

- Backend/API Gateway vẫn cần được khởi động hoặc kiểm tra cấu hình để sản phẩm thật hiển thị trên trang chủ.
- Chưa thay thế dữ liệu backend bằng mock fallback; điều này nên được quyết định riêng cho môi trường demo/development.
