# RetailCare — Area 8: Admin Sales, Inventory & Procurement

## Phạm vi

Đối chiếu F-12, F-13, F-14 và REQ-048 đến REQ-061 trong [`PROJECT_FEATURES.md`](../../PROJECT_FEATURES.md).

## Chức năng đã xác minh

- Admin Sales đã có màn hình generic cho customer, order, payment, payment case, product unit và warranty; có loading/error, search client-side, confirmation khi xóa và status mutation theo entity.
- Admin Catalog/Inventory đã có các bảng category, product, variant, price, warehouse, inventory, inventory transaction, supplier, purchase order và purchase order item.
- Inventory transaction backend đã lock dòng inventory bằng transaction/row lock và chặn stock OUT làm tồn kho âm.
- Procurement backend đã có supplier list/create và purchase order create/list. Purchase order yêu cầu supplier, item hợp lệ, variant tồn tại, quantity dương và unit price không âm; total được tính từ items ở backend.
- Chưa tìm thấy endpoint hoặc entity cho approval, receiving, received quantity, receipt idempotency hay stock IN gắn với purchase order.

## Vấn đề đã xác minh trước khi sửa

1. Endpoint `/api/admin/{table}` dùng metadata database để tạo SQL động. Việc chỉ kiểm tra column tồn tại chưa đủ để giới hạn field nghiệp vụ; đặc biệt `purchase_orders.total_amount` có thể bị client ghi trực tiếp.
2. `inventory_transactions` có endpoint PUT/DELETE dù transaction là audit record; sửa/xóa trực tiếp có thể làm lệch lịch sử tồn kho.
3. Gateway đã bảo vệ route `/api/catalog/admin/**`, nhưng các mutation catalog ở route `/api/catalog/{resource}` cần được chặn với customer role.
4. Generic admin grid trước đây cho phép mở form ghi purchase order/purchase order item, không đi qua typed procurement flow và không bảo đảm backend total calculation.

## Thay đổi đã thực hiện

### Backend

- [`DatabaseTableController.java`](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/DatabaseTableController.java) thêm allowlist writable columns theo từng table, chặn field ngoài contract, kiểm tra `quantity`, `price`, `unit_price` không âm/dương theo nghiệp vụ và bắt buộc tên/SKU cơ bản. `total_amount` không còn là field được ghi qua generic admin endpoint.
- Thêm xác thực JWT HS256 ngay trong Inventory cho toàn bộ `/api/admin/**`; chỉ token `access` còn hạn với `role_id=1` được phép. Cơ chế áp dụng cả khi gọi thẳng service, không tin các header role do caller tự gửi; Compose truyền cùng `JWT_SECRET` cho Gateway và Inventory.
- [`TransactionController.java`](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/TransactionController.java) chặn PUT/DELETE stock transaction; muốn điều chỉnh phải tạo transaction bù thông qua flow nghiệp vụ.
- [`GatewayAuthInterceptor.java`](../../backend/api-gateway/src/main/java/com/retailcare/gateway/GatewayAuthInterceptor.java) từ chối mutation catalog đối với customer role.
- Thêm [`ProcurementServiceTest.java`](../../backend/inventory-service/src/test/java/com/retailcare/inventory/procurement/ProcurementServiceTest.java) cho empty order, variant không tồn tại và backend total calculation.

### Frontend

- [`Inventory.tsx`](../../frontend/web/src/pages/admin/Inventory.tsx) chuyển purchase order và purchase order item thành read-only trong generic grid. Việc tạo purchase order cần UI typed riêng gọi procurement endpoint, tránh cho client ghi `total_amount` hoặc các field tùy ý.

## Kiểm thử

- Đã thêm unit tests cho validation và total purchase order.
- `mvn -o test` trong `backend/inventory-service`: đạt, 15 tests; bao gồm gọi thẳng admin endpoint không token (401), token role không phải Admin (403) và Admin (200).
- Frontend build/test cần chạy lại sau thay đổi Area 8.

## Phần chưa thể hoàn thiện nếu chưa có đặc tả

1. Approval state machine của purchase order: ai duyệt, trạng thái nào được nhận hàng, có cho sửa sau duyệt hay không.
2. Partial receiving: nhận toàn bộ hay từng item/từng quantity, cho phép over-receiving hay không.
3. Idempotency key/receipt identifier cho receiving và quy tắc xử lý retry sau khi stock IN thành công.
4. Mapping người tạo/duyệt/nhận hàng từ Identity và permission cụ thể cho admin, manager, staff.
5. Audit history và reconciliation khi receiving tạo stock IN. Hiện chưa tự thêm schema hoặc workflow vì có thể làm thay đổi nghiệp vụ và dữ liệu inventory hiện có.
