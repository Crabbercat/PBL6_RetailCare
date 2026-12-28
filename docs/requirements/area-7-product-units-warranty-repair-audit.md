# RetailCare — Area 7: Product Units, Warranty & Repair

## Phạm vi

Đối chiếu F-09, F-10, REQ-033 đến REQ-043 và luồng repair trong [`PROJECT_FEATURES.md`](../../PROJECT_FEATURES.md).

## Chức năng đã xác minh trước khi sửa

- Sales đã có `ProductUnit` gắn với `OrderItem` và customer, serial number unique, danh sách product unit theo customer, danh sách warranty và tra cứu warranty theo serial.
- Repair đã có service request, repair record, technician assignment, diagnosis `WARRANTY|REPAIR`, quotation/diagnosis cost, customer approve/reject, completion, status history và repair payment.
- Backend repair có idempotency cho các mutation và payment có unique `(repair_id, idempotency_key)`, đồng thời giới hạn tổng payment SUCCESS không vượt diagnosis cost.
- Frontend đã có API client cho repair nhưng màn hình chỉ tạo request bằng variant ID nhập tay và chưa cho customer xem detail/history, quyết định quotation hoặc thanh toán.

## Vấn đề đã xác minh

1. `ServiceRequestService.create()` nhận `customerId`, `createdBy` và `variantId` từ request; service-repair chưa có bước đối soát cross-service rằng variant/product unit thuộc customer đó.
2. Repair detail kiểm tra ownership khi có `customer_id`, nhưng endpoint history không nhận customer context; quyền đọc history cần được enforce ở service hoặc qua contract Gateway đã thống nhất.
3. Quyền technician hiện được kiểm tra theo technician đã nhận repair record. Mapping role/permission từ Identity/Gateway vào service-repair chưa được source này tiêu thụ trực tiếp.
4. Payment repair hiện là development mock: tạo transaction ID giả và đánh dấu `SUCCESS` ngay với provider `MOCK`; chưa có provider thật, webhook signature verification hay reconciliation production.
5. Chính sách warranty coverage, thời hạn bảo hành, phí diagnosis, return/cancel window và quyền approve/reject không đủ rõ để tự đặt thêm nghiệp vụ.

## Thay đổi đã thực hiện

### Backend

- Bổ sung test integration customer không được đọc repair của customer khác.
- Bổ sung test integration end-to-end create → take job → diagnosis → customer approve → completion và kiểm tra đầy đủ status history.
- Mở rộng `ProductUnitResponse` thêm `variantId` theo kiểu additive; constructor cũ vẫn được giữ để tương thích code/test hiện tại. Mapper lấy variant từ `OrderItem`.

### Frontend

- [`Repair.tsx`](../../frontend/web/src/pages/account/Repair.tsx) tải product units thuộc customer, cho chọn thiết bị đã đăng ký thay vì nhập variant ID tùy ý, hiển thị request/repair history, diagnosis, classification, status timeline, loading/error/empty states, approve/reject và payment khi backend cho phép.
- [`sales.ts`](../../frontend/web/src/api/sales.ts) khai báo `variantId` trong product unit và thêm client tra cứu warranty theo serial.
- [`Assets.tsx`](../../frontend/web/src/pages/account/Assets.tsx) thêm form tra cứu warranty theo serial và hiển thị kết quả/lỗi từ API; không tạo dữ liệu giả.

## Kiểm thử

- Frontend `npm run build`: pass.
- Frontend `npm test -- --run`: pass, 3 test files / 6 tests.
- `git diff --check`: pass.
- Backend integration chưa chạy được: `backend/service-repair/scripts/run-tests.ps1` dừng ngay vì Docker daemon không chạy. Các test mới đã được thêm vào harness Postgres integration hiện có nhưng chưa thể kết luận pass/fail runtime.

## Dependency và câu hỏi cần xác nhận

1. Xác nhận contract mapping `Identity userId → customerId` và cách Gateway/service-repair nhận identity context; sau đó enforce ownership server-side cho create request, detail và history.
2. Xác nhận technician nào được nhận/diagnose/complete repair và permission staff/admin tương ứng.
3. Xác nhận warranty policy, thời hạn/điều kiện coverage, diagnosis fee, customer payment limit và các trạng thái được phép.
4. Cấu hình payment provider, credentials, webhook secret và reconciliation trước khi thay mock `SUCCESS` bằng payment production. Không thực hiện hoàn tiền/thanh toán thật trong thay đổi này.
5. Nếu cần exactly-once cross-service giữa Sales/Inventory/Repair, cần chốt idempotency/outbox contract; thay đổi hiện tại không đổi schema inventory hay repair policy.
