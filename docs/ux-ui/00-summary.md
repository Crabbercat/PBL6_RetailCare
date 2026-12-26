# RetailCare — Tổng hợp cải tiến UX/UI

## Phạm vi đã thực hiện

Đã xử lý tuần tự 5 nhóm vấn đề ưu tiên từ đánh giá giao diện:

1. Catalog, tồn kho và trạng thái dữ liệu.
2. Support và luồng trợ giúp.
3. Product card và khả năng mua hàng.
4. Content, encoding và danh mục.
5. Responsive và accessibility.

## Kết quả kiểm thử cuối

- `npm run build`: đạt.
- `npm test -- --run`: đạt, 3 test files / 6 tests.
- Mobile viewport 390px: menu hamburger đóng/mở đúng, không có horizontal overflow.
- `/support`: có help center và CTA theo từng nhu cầu.
- `/categories`: không còn mã nội bộ `Category #...`.
- `/shop`: product card có link semantic riêng cho ảnh/tên và nút mua hàng.

## File báo cáo chi tiết

- [Phần 1 — Catalog, tồn kho và trạng thái dữ liệu](./01-catalog-data-states.md)
- [Phần 2 — Support và luồng trợ giúp](./02-support-flow.md)
- [Phần 3 — Product card, tồn kho và khả năng tương tác](./03-product-card-and-stock.md)
- [Phần 4 — Content, encoding và danh mục](./04-content-encoding-and-categories.md)
- [Phần 5 — Responsive và accessibility](./05-responsive-accessibility.md)

## Việc còn phụ thuộc backend

- API Gateway/catalog tại `localhost:8081` hiện chưa phản hồi trong lần kiểm tra.
- Vì vậy trang chủ vẫn chưa thể hiển thị product data thật và toàn bộ sản phẩm trên Shop hiện ở trạng thái hết hàng từ dữ liệu đang nhận được.
- Cần khởi động/kiểm tra Gateway, Catalog Service và Inventory Service trước khi đánh giá cuối cùng luồng checkout thực tế.

## Đánh giá sau cải tiến

- Visual/UI foundation: **7/10**.
- Usability khi backend hoạt động: **7/10**.
- Readiness hiện tại: **chưa sẵn sàng production** do phụ thuộc API/catalog/inventory chưa hoạt động.
