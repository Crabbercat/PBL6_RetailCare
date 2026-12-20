# RetailCare — Area 4 Audit

Phạm vi: Cart, Checkout và Payment; đối chiếu F-04, F-05, REQ-010 đến REQ-019.

## Hiện trạng sau khi chuyển Checkout sang Sales

- Web và Flutter gửi một Checkout qua Gateway và theo dõi trạng thái; không PATCH trạng thái đơn hoặc payment từ màn hình Checkout.
- Sales xác thực danh tính qua Gateway, ánh xạ hồ sơ khách, lấy giá từ Inventory và lưu snapshot. UUID theo lần đặt hàng và fingerprint được lưu tại Sales; retry cùng key/nội dung trả lại cùng đơn.
- Outbox giữ/commit/release hoặc nhập bù. Online giữ hàng trước khi tạo payment; COD chốt tồn rồi mới tạo payment `PENDING`. Client giữ giỏ khi chưa có payment và mở chi tiết khi payment được tạo, không đợi `SUCCESS`.
- Online vẫn chỉ có MOCK. Callback muộn hoặc lỗi chốt tồn sau khi đã thu tiền được gắn cờ đối soát, không tự động hoàn tiền.

Xem [luồng, giới hạn và kết quả kiểm thử mới](../RETAILCARE_CHECKOUT_SOA_IMPROVEMENT.md). Các phần bên dưới là ghi chép **lịch sử** của đợt audit trước, không phải hành vi hiện hành.

## Đã xác minh trước khi sửa

- Cart lưu localStorage, nhóm theo `variant_id`, giới hạn quantity theo stock snapshot và tính lại total ở frontend.
- Frontend trước đây tạo order, tạo payment rồi gọi `PATCH /payments/{id}/status` với `SUCCESS` trực tiếp.
- Order trước đây chưa có idempotency key; retry checkout có thể tạo order mới.
- Backend nhận `unitPrice` của order item và `amount` của payment từ request. Payment amount chỉ được kiểm tra không vượt total, chưa lấy trực tiếp từ order total.
- Reservation chỉ được tạo khi order chuyển `PENDING -> CONFIRMED`, nhưng checkout frontend không thực hiện bước này. Vì vậy payment success có thể cố commit reservation chưa tồn tại.
- Payment service gắn provider `MOCK`; mock webhook dùng HMAC secret hard-code trong service và không có cờ bật/tắt.

## Đã thực hiện

- [OrderRequest.java](../../backend/sales-service/src/main/java/com/example/test_db/dto/OrderRequest.java) và [SalesOrder.java](../../backend/sales-service/src/main/java/com/example/test_db/entity/SalesOrder.java): thêm optional checkout idempotency key.
- [SalesOrderRepository.java](../../backend/sales-service/src/main/java/com/example/test_db/repository/SalesOrderRepository.java) và [SalesSchemaInitializer.java](../../backend/sales-service/src/main/java/com/example/test_db/SalesSchemaInitializer.java): lookup/index idempotency key.
- [SalesManagementService.java](../../backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java):
  - reject order rỗng và item không hợp lệ;
  - gom duplicate `variant_id` trước khi ghi order item;
  - trả lại order cũ khi retry cùng idempotency key của cùng customer;
  - lấy payment amount từ backend order total;
  - từ chối SUCCESS trực tiếp nếu không có provider confirmation;
  - mock webhook bị tắt mặc định, chỉ chạy khi `PAYMENT_MOCK_ENABLED=true` và signature hợp lệ.
- [InventoryReservationClient.java](../../backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryReservationClient.java): thêm connect/read timeout cấu hình được; vẫn release best-effort khi reserve lỗi.
- [sales.ts](../../frontend/web/src/api/sales.ts) và [Checkout.tsx](../../frontend/web/src/pages/cart/Checkout.tsx):
  - flow chuyển order sang `CONFIRMED` trước khi tạo payment;
  - payment giữ `PENDING`, không tự động SUCCESS;
  - idempotency key ổn định theo customer + cart contents;
  - lỗi sau khi reserve/payment cố gắng FAILED + CANCEL để release reservation;
  - chỉ clear cart nếu payment đã ở trạng thái SUCCESS; payment PENDING không làm mất cart.
- [CartContext.tsx](../../frontend/web/src/cart/CartContext.tsx): normalize dữ liệu localStorage, gom duplicate variant và loại quantity không hợp lệ.

## Payment provider và production

Chưa tích hợp provider thật vì repository không có provider name, credentials, callback URL hoặc webhook contract. Không thêm provider mới. `PATCH payment status` không còn là cơ chế xác nhận SUCCESS; production cần adapter/provider webhook riêng, signature verification theo tài liệu provider và reconciliation job.

## Điểm còn bị chặn / chưa tự ý quyết định

1. Sales chưa có integration contract để đọc giá hiện hành từ Inventory/Catalog. Vì vậy order vẫn nhận `unitPrice` từ client nhưng đã validate và backend tự tính subtotal/total từ các item đó; đây chưa phải giải pháp cuối cùng cho REQ-016. Cần thống nhất endpoint giá tin cậy (hoặc shared read model) trước khi ép Sales bỏ hoàn toàn giá request.
2. Gateway forward identity headers, nhưng Sales checkout hiện chỉ kiểm tra customer tồn tại; cần thống nhất cơ chế ownership/header contract để backend chứng minh customer hiện tại sở hữu `customerId`.
3. Payment retry được bảo vệ bằng idempotency key ở database, nhưng reconciliation sau timeout giữa Sales và provider chưa có vì chưa có provider.
4. Test context cũ đang mô phỏng trực tiếp `SUCCESS` và tạo order rỗng; semantics mới yêu cầu mock webhook/provider confirmation và order có item. Các test đó cần được chuyển sang flow mới khi chọn provider/mock test contract.

## Kiểm thử đã chạy

- Frontend Vitest: 2 test files, 4 tests passed.
- Frontend TypeScript/Vite build: passed.
- Sales Service compile: `BUILD SUCCESS`.
- Full Sales context test hiện không được dùng làm acceptance gate vì test cũ phụ thuộc database/bootstrap và semantics payment SUCCESS trực tiếp; cần cập nhật test fixture theo các điểm nêu trên.
