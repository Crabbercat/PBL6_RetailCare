# RetailCare — Area 5 audit and implementation

## Scope

Đối chiếu F-07, F-08, F-16 và REQ-025 đến REQ-032, REQ-066 đến REQ-069 trong [`PROJECT_FEATURES.md`](../../PROJECT_FEATURES.md).

## Findings đã xác minh trước khi sửa

- Sales Service đã có order detail, payment transactions, status history và payment-case API.
- Customer UI đã có order list/detail, payment và status history nhưng chưa có luồng tạo return/refund/dispute.
- Backend payment case trước đây lưu request reason nhưng không lưu decision reason hoặc dấu vết restock.
- Approval chỉ giới hạn số tiền của từng case; nhiều refund được duyệt có thể cộng vượt payment amount.
- Restock được gọi khi approval thành công nhưng không có marker chống gọi lại ở các case đã được duyệt.
- Ownership của order vẫn chưa được enforce server-side từ identity headers. `customerId` trên query/body còn là dữ liệu do client cung cấp; cần chốt mapping user/customer và role staff/admin trước khi bật enforcement.
- Payment provider production, refund API thật, webhook provider thật và reconciliation chưa được cấu hình; mock webhook vẫn là cơ chế development có chữ ký HMAC.
- Chính sách thời hạn return, điều kiện refund/dispute và quyền phê duyệt chưa có đặc tả đủ rõ để tự đặt thêm.

## Thay đổi đã thực hiện

### Backend

- [`PaymentCaseApprovalRequest.java`](../../backend/sales-service/src/main/java/com/example/test_db/dto/PaymentCaseApprovalRequest.java) nhận thêm `decisionReason`, giữ tương thích với payload cũ vì field này không bắt buộc.
- [`PaymentCaseResponse.java`](../../backend/sales-service/src/main/java/com/example/test_db/dto/PaymentCaseResponse.java) trả thêm `decisionReason` và `restockedAt`.
- [`PaymentCaseController.java`](../../backend/sales-service/src/main/java/com/example/test_db/controller/PaymentCaseController.java) bổ sung danh sách case theo order và danh sách cho admin; approval vẫn dùng endpoint cũ.
- [`SalesManagementService.java`](../../backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java) khóa case khi quyết định, lưu lý do quyết định, chặn tổng refund đã approved vượt số tiền payment, và ghi nhận restock sau lần gọi thành công. Các lần approval lại trên cùng case vẫn bị từ chối.
- [`SalesSchemaInitializer.java`](../../backend/sales-service/src/main/java/com/example/test_db/SalesSchemaInitializer.java) và [`schema.sql`](../../backend/sales-service/src/main/resources/schema.sql) thêm `decision_reason`, `restocked_at`; initializer dùng `ADD COLUMN IF NOT EXISTS` để giữ dữ liệu hiện hữu.

### Frontend

- [`sales.ts`](../../frontend/web/src/api/sales.ts) thêm type và API client cho payment cases.
- [`OrderDetail.tsx`](../../frontend/web/src/pages/account/OrderDetail.tsx) bổ sung form customer tạo return/refund/dispute, danh sách case, loading/error/empty states và thông báo rõ rằng approval/refund do backend kiểm soát.
- [`adminSchema.ts`](../../frontend/web/src/pages/admin/adminSchema.ts), [`admin.ts`](../../frontend/web/src/api/admin.ts) và [`Admin.tsx`](../../frontend/web/src/pages/admin/Admin.tsx) bổ sung vùng admin xem và approve/reject case, kèm decision reason.

## Test

- Frontend: `npm run build` — pass.
- Backend: đã bổ sung [`SalesPaymentCaseTests.java`](../../backend/sales-service/src/test/java/com/example/test_db/SalesPaymentCaseTests.java), bao phủ refund cap, duplicate approval và restock marker.
- Backend test execution đang bị chặn bởi quyền mở lock file Maven tại `C:\Users\huynh\.m2\repository\.locks\...3.3.3.lock`; đây là vấn đề môi trường local repository, chưa phải kết luận source pass/fail.

## Dependency / quyết định còn cần xác nhận

1. Xác nhận mapping `identity userId -> customerId` và role/permission staff-admin để enforce ownership ở Sales Service, thay vì tin `customerId` từ client.
2. Xác nhận return window, điều kiện refund, partial refund có được phép nhiều lần hay không, và ai được approve/reject.
3. Cấu hình payment provider, credential, webhook signing secret và reconciliation trước khi cho phép hoàn tiền thật. Hiện tại code không tự xác nhận refund thật.
4. Nếu cần exactly-once xuyên process crash giữa lúc gọi Inventory và ghi `restocked_at`, cần outbox/idempotency contract ở Inventory; marker hiện tại ngăn lặp tuần tự trong Sales Service nhưng chưa thay thế distributed transaction.
