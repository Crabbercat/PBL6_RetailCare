# RetailCare — Area 9: Notification System

## Phạm vi

Đối chiếu F-11 và REQ-044 đến REQ-047 trong [`PROJECT_FEATURES.md`](../../PROJECT_FEATURES.md).

## Findings đã xác minh

- Identity đã có entity, repository, API list/create/read/delete và frontend `/notifications`.
- Trước thay đổi, `mark as read` và `delete` chỉ nhận notification ID, không kiểm tra notification thuộc user đang gọi.
- Identity interceptor yêu cầu admin cho toàn bộ `/api/v1/**`, khiến customer không có đường ownership-safe để đọc notification của chính mình.
- Repair có publisher trực tiếp tới Identity nhưng mặc định disabled và không có event deduplication. Sales chưa có notification publisher cho order/payment; đây là dependency cấu hình/integration còn thiếu.
- Đây là in-app notification. Không có email, push, WebSocket, Kafka hoặc RabbitMQ trong thay đổi này.

## Thay đổi đã thực hiện

### Identity backend

- Cho phép customer đọc notification của chính mình; request tới user khác bị 403.
- `mark as read` và `delete` kiểm tra owner ở service layer; admin vẫn có thể thao tác quản trị.
- Thêm `eventKey` tùy chọn cho notification producer, unique theo `(user_id, event_key)`. Retry cùng business event trả lại notification cũ thay vì tạo bản ghi mới.
- Thêm schema initializer backward-compatible và cập nhật schema SQL với partial unique index.
- Cho phép trusted internal producer tạo notification bằng `X-Internal-Notification-Token`, cấu hình qua `NOTIFICATION_INTERNAL_TOKEN`. Token rỗng thì cơ chế này không hoạt động.

### Repair và frontend

- Repair publisher gửi internal token và event key dạng `repair:{repairId}:{status}` khi được bật qua cấu hình hiện có.
- [`Notifications.tsx`](../../frontend/web/src/pages/account/Notifications.tsx) bổ sung loading/error/empty state, unread count, format thời gian an toàn, confirmation delete và cập nhật local state sau read/delete.
- [`notifications.ts`](../../frontend/web/src/api/notifications.ts) hiển thị message/detail từ backend thay vì chỉ status code.

## Kiểm thử

- Frontend `npm run build`: pass.
- Frontend `npm test -- --run`: 3 test files / 6 tests pass.
- `git diff --check`: pass.
- Bổ sung test interceptor cho customer đọc notification của chính mình và bị từ chối khi đọc user khác.
- Identity/Repair Maven tests chưa chạy trong môi trường hiện tại vì local Maven repository bị lỗi quyền truy cập; cần chạy lại sau khi sửa `maven.repo.local` hoặc quyền thư mục.

## Event sources và dependency còn lại

1. Repair đã có hook trạng thái, nhưng phải cấu hình `IDENTITY_SERVICE_URL`, `REPAIR_NOTIFICATIONS_ENABLED=true` và cùng `NOTIFICATION_INTERNAL_TOKEN` ở hai service.
2. Sales order/payment chưa phát notification tự động trong source hiện tại. Cần xác nhận mapping `sales customer_id → identity user_id` và secret service-to-service trước khi bật publisher; không dùng customer ID làm user ID một cách ngầm định.
3. `eventKey` chỉ chống duplicate khi producer gửi key ổn định. Các event cũ không có key vẫn có thể tạo notification lặp.
4. Chưa thêm email/push/WebSocket hay broker. Nếu cần các kênh đó, phải có yêu cầu và provider/contract riêng.
