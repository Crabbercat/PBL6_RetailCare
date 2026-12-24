# RetailCare — Area 3 Audit

Phạm vi: Catalog, Inventory và Reservation; đối chiếu F-02, F-03, F-13, F-15 và REQ-003 đến REQ-009, REQ-053 đến REQ-057, REQ-062 đến REQ-065.

## Kết quả đã xác minh

- Catalog có các entity/bảng `categories`, `products`, `product_variants`, `product_prices`; Inventory có `inventory`, `inventory_transactions`; Reservation có `inventory_reservations` với TTL 15 phút.
- Public catalog bị khai báo bởi hai controller cùng map `/api/categories`, `/api/products`, `/api/product_variants` và `/api/product_prices`. Một controller đã được loại bỏ vì controller CRUD còn lại giữ nguyên các public route và hỗ trợ đầy đủ GET/POST/PUT/DELETE.
- Reservation tính available stock bằng `inventory.quantity - SUM(RESERVED chưa hết hạn)`. Việc reserve và commit khóa stock row bằng `FOR UPDATE`; test cạnh tranh xác nhận không oversell trong flow hiện tại.
- Commit đã được làm idempotent theo `orderId`: gọi lại sau trạng thái `COMMITTED` không trừ kho và không ghi thêm transaction. Release vốn đã là no-op khi không còn `RESERVED`.
- Reservation hết hạn được chuyển sang `EXPIRED` trước khi kiểm tra available stock. Commit thất bại được rollback nguyên transaction, giữ reservation `RESERVED` và không tạo `OUT` transaction.
- API CRUD catalog/inventory hiện kiểm tra SKU không phân biệt hoa thường, quan hệ product/variant, price không âm, quantity không âm và ngăn tạo thêm dòng inventory cho cùng warehouse/variant qua service API.

## Thay đổi

- [InventoryReservationService.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/InventoryReservationService.java): khóa trước khi kiểm tra duplicate reservation, validation, commit idempotency và thứ tự khóa ổn định.
- [InventoryRepository.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/repository/InventoryRepository.java): thêm truy vấn pessimistic lock khi sửa inventory.
- [InventoryService.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/service/InventoryService.java): kiểm tra duplicate stock row và dùng lock khi update.
- [ResourceCrudService.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/service/ResourceCrudService.java): chuẩn hóa validation cho SKU, quan hệ và số lượng/giá.
- [InventoryReservationServiceTest.java](../../backend/inventory-service/src/test/java/com/retailcare/inventory/reservation/InventoryReservationServiceTest.java): 5 test H2 cho insufficient stock, concurrent reservation, expiration, rollback và duplicate commit.

## Schema/migration

Không thay đổi dữ liệu hiện có và không thêm migration tự động. Schema hiện tại chưa có unique constraint cho `(warehouse_id, variant_id)` của `inventory` hoặc SKU của `product_variants`; dữ liệu trùng hiện hữu cần được kiểm kê và làm sạch trước khi thêm constraint. Vì vậy code hiện tại chặn qua service flow, nhưng chưa thể cam kết an toàn tuyệt đối cho các đường ghi SQL/admin khác.

## Kiểm thử

Maven test tại `backend/inventory-service` (dùng local settings tạm thời để truy cập dependency cache) — **BUILD SUCCESS**, 5/5 test pass. H2 chỉ dùng trong test; SQL insert reservation đã được viết tương thích cả PostgreSQL và H2.

## Dependency/chưa giải quyết

- Cần một migration có kiểm soát sau khi kiểm kê dữ liệu để thêm unique index/constraint cho inventory row và SKU; migration này chưa thực hiện để bảo toàn dữ liệu.
- Các controller CRUD generic vẫn cho phép chỉnh sửa trực tiếp inventory quantity mà không tạo stock transaction; đây là khả năng quản trị hiện hữu, chưa tự ý đổi thành nghiệp vụ transaction vì cần xác nhận nghiệp vụ/audit trail.
- OpenAPI inventory hiện mô tả inventory và transaction nhưng chưa mô tả reservation endpoints; snapshot catalog đính kèm là read-only và không bị sửa.
