# RetailCare — Báo cáo thực thi kiểm thử

**Ngày thực thi:** 2026-11-18  
**Tester:** Codex QA  
**Build target:** `frontend/web`  
**URL:** `http://localhost:5173`  
**Phạm vi đã chạy:** frontend build/unit, browser smoke và functional test, service health/API smoke.

## 1. Kết luận tổng quan

**Kết quả: PASS có điều kiện / chưa đạt release gate.**

Frontend build và unit test đều đạt. Các route public, protected route, login thành công/thất bại, 404, cart rỗng và catalog search hoạt động. Tuy nhiên, chưa thể hoàn thành luồng mua hàng vì endpoint inventory trả về danh sách rỗng; toàn bộ product đang hiển thị `Out of stock`. Ngoài ra, customer mở Notifications nhận lỗi quyền administrator.

| Nhóm | Kết quả |
|---|---:|
| Frontend unit test | **PASS — 3 files, 6 tests** |
| Frontend production build/type-check | **PASS** |
| Service health | **PASS — 5/5 service trả HTTP 200 / UP** |
| API catalog smoke | **PASS — products/categories trả HTTP 200** |
| Browser smoke/functional đã chạy | **PASS phần lớn; xem bảng chi tiết** |
| Luồng order/checkout end-to-end | **BLOCKED — inventory rỗng** |
| Backend Maven tests | **BLOCKED — Maven local repository không ghi được** |
| Release gate | **NOT READY** |

## 2. Bằng chứng lệnh đã chạy

### 2.1 Frontend unit test

Lệnh:

```text
npm test -- --run
```

Kết quả:

```text
Test Files  3 passed (3)
Tests       6 passed (6)
Duration    447ms
```

### 2.2 Frontend build

Lệnh:

```text
npm run build
```

Kết quả: `tsc` thành công, Vite transform 1,987 modules và tạo thư mục `dist` thành công.

### 2.3 Health/API smoke

| Endpoint | HTTP | Kết quả |
|---|---:|---|
| `http://localhost:8081/actuator/health` | 200 | PASS — `UP` |
| `http://localhost:8082/actuator/health` | 200 | PASS — `UP` |
| `http://localhost:8083/actuator/health` | 200 | PASS — `UP` |
| `http://localhost:8084/actuator/health` | 200 | PASS — `UP` |
| `http://localhost:8085/actuator/health` | 200 | PASS — `UP` |
| `GET :8081/api/catalog/products` | 200 | PASS — có product |
| `GET :8081/api/catalog/categories` | 200 | PASS — có category |
| `GET :8081/api/inventory` | 200 | **BLOCKER — trả `[]`** |

## 3. Kết quả test case thực tế

| Test ID | Nội dung | Kết quả | Bằng chứng/ghi chú |
|---|---|---|---|
| SMK-001 | Mở trang chủ, refresh | PASS | Trang hiển thị đầy đủ header, main, footer |
| SMK-002 | Các route public chính | PASS | `/`, `/shop`, `/cart`, `/auth/login` tải được |
| SMK-003 | Route không tồn tại | PASS | `/does-not-exist` hiển thị `Page not found` |
| SMK-005 | Login customer hợp lệ | PASS | `test.customer` được chuyển về `/` |
| AUTH-003 | Login sai username/password | PASS | Hiển thị alert `Invalid username or password` và HTTP 401 |
| SMK-007 | Truy cập checkout/profile/repair khi chưa login | PASS | Redirect về `/auth/login` |
| AUTH-008 | Customer truy cập admin | PASS | `/admin` redirect về `/`; không cho xem admin |
| CAT-001 | Catalog tải product/category | PASS | Hiển thị 19 product card và category navigation |
| CAT-003 | Tìm `Vivo` | PASS | URL `/shop?q=Vivo`, còn 1 product `Vivo Y52t` |
| CAT-004 | Tìm chuỗi không tồn tại | PASS | Hiển thị `No products match “not-a-real-product”` |
| CAT-007 | Product stock bằng 0 | PASS | Nút `Out of stock` disabled trên các card |
| CRT-004 | Cart rỗng | PASS | Hiển thị `Your cart is empty` và `Continue shopping` |
| CRT-001 | Add product vào cart | BLOCKED | Không có product còn hàng để thực hiện |
| CRT-009 | Tạo order/payment thành công | BLOCKED | Phụ thuộc product/inventory có stock |
| ORD-001 | Mở order tồn tại | NOT RUN | Chưa có order hợp lệ trong dữ liệu customer |
| ORD-002 | Mở order ID không tồn tại | PASS | `/orders/1` trả thông báo `Order not found` |
| REP-001 | Tạo repair request | BLOCKED | Customer không có registered device |
| REP-003 | Xem repair history | PASS | Trang mở được, empty state `No repair requests yet` |
| NOT-001 | Mở notifications customer | FAIL | UI hiển thị `Administrator permission is required` |
| INV-002 | Stock IN/OUT | BLOCKED | Chưa chạy được do dữ liệu/luồng inventory cần seed hoặc auth admin |

## 4. Lỗi và blocker phát hiện

### DEF-NOT-001 — Customer không xem được Notifications

| Thuộc tính | Giá trị |
|---|---|
| Mức độ | Major / P1 |
| Trạng thái | Open |
| Điều kiện | Login bằng `test.customer` |
| Bước tái hiện | Mở `/notifications` |
| Actual | UI hiển thị `Administrator permission is required`, `0 unread`, `No notifications` |
| Expected | Customer được xem các notification thuộc chính mình; nếu không có dữ liệu thì chỉ hiển thị empty state |
| Bằng chứng | Browser run ngày 2026-11-18; console có response HTTP 403 |
| Phạm vi ảnh hưởng | NOT-001, NOT-002, NOT-003 và notification sau order/repair |

### DEF-INV-001 — Inventory rỗng làm block commerce E2E

| Thuộc tính | Giá trị |
|---|---|
| Mức độ | Blocker đối với release commerce / P0 |
| Trạng thái | Blocked — cần xác minh seed/test data |
| Điều kiện | Các service đang chạy local |
| Actual | `GET http://localhost:8081/api/inventory` trả HTTP 200 với `[]`; 19 product đều `Out of stock` |
| Expected | Test environment có ít nhất một variant có stock dương để chạy add-cart, reservation và checkout |
| Ảnh hưởng | CRT-001 đến CRT-012, INV-002, order/payment E2E không thể thực thi |
| Đề xuất | Chạy inventory seed/test fixture và kiểm tra lại warehouse/variant mapping trước regression |

### INFRA-MVN-001 — Maven test bị chặn bởi local repository

| Thuộc tính | Giá trị |
|---|---|
| Mức độ | Environment blocker |
| Trạng thái | Blocked |
| Actual | Maven báo `Could not create local repository at C:\.m2\repository` |
| Đã thử | Chạy lại với `-Dmaven.repo.local=<workspace>\.m2-test-repository`, nhưng Maven vẫn resolve về `C:\.m2\repository` |
| Ảnh hưởng | Chưa xác nhận được unit test của api-gateway, identity, inventory, sales và service-repair |
| Đề xuất | Cấu hình Maven user/settings hợp lệ hoặc chạy backend test trong container/CI có quyền ghi repository |

## 5. Quan sát thêm

- React Router phát cảnh báo Future Flag v7 trong console; không làm fail chức năng hiện tại nhưng nên xử lý trước nâng cấp React Router.
- Khi điều hướng/reload catalog, browser ghi một số `requestFailed ... ERR_ABORTED` đến Gateway do request bị abort trong quá trình route reload. Gọi trực tiếp bằng PowerShell vẫn trả HTTP 200, nên chưa kết luận là lỗi backend; cần kiểm tra lại bằng browser trace ổn định.
- Profile customer mở được và hiển thị `Orders (0)`, nhưng chưa có dữ liệu order để kiểm tra sâu.
- Assets mở được nhưng không có registered devices/warranties; repair form không thể submit do không có device.

## 6. Phạm vi chưa thực thi

Các nhóm sau chưa có kết quả PASS/FAIL đầy đủ vì thiếu dữ liệu hoặc tooling:

- Add cart, quantity, reservation, checkout, payment mock và order success/failure.
- Admin CRUD/inventory transaction với quyền admin và dữ liệu đầy đủ.
- Repair diagnosis, approval, completion và repair payment E2E.
- Warranty lookup với serial hợp lệ/sai và ownership.
- API contract đầy đủ, concurrency/idempotency và database rollback.
- Maven unit/integration test của 5 backend service.
- Performance/load, security scan, cross-browser đầy đủ và mobile business flow.

## 7. Khuyến nghị trước lần test tiếp theo

1. Bổ sung inventory fixture: warehouse, product variant và stock quantity dương.
2. Sửa hoặc xác minh permission cho endpoint notification của customer.
3. Tạo customer asset/order/warranty/repair fixture để chạy E2E liên service.
4. Sửa cấu hình Maven local repository và chạy lại backend tests.
5. Sau khi seed dữ liệu, chạy lại toàn bộ nhóm P0: cart → order → payment → reservation → asset/warranty → repair.

## 8. Cải thiện đã thực hiện và retest

| Vấn đề | Cải thiện | Retest |
|---|---|---|
| Customer bị Gateway chặn toàn bộ Identity API | Gateway chỉ mở các path notification chính xác cho token đã xác thực; Identity Service tiếp tục kiểm tra ownership | **PASS** — customer mở Notifications nhận `Notifications (0 unread)` và `No notifications.` |
| Inventory database có 0 dòng stock | Nạp lại `inventory-seed.sql` idempotent vào database local; kết quả tạo 16 inventory rows | **PASS** — catalog có 27 product card, 8 nút `Add to cart`, 19 nút `Out of stock` |
| Không thể kiểm thử commerce flow | Dùng product còn stock để chạy lại cart và checkout | **PASS một phần** — add Mechanical Keyboard vào cart, checkout tạo order `#21`, status `CONFIRMED` |
| Order status history hiển thị `Invalid Date` | Đồng bộ frontend với API response: `toStatus`/`createdAt`/`reason` thay cho `status`/`changedAt` | **PASS** — hiển thị `CONFIRMED` và timestamp hợp lệ |
| Maven repository bị chặn | Đã thử local repository trong workspace; vẫn bị Maven settings ép về `C:\.m2\repository` | **BLOCKED** — cần sửa môi trường Maven/CI |

### File source đã thay đổi

- `backend/api-gateway/src/main/java/com/retailcare/gateway/GatewayAuthInterceptor.java`: cho phép notification request đã xác thực, giữ chặn identity administration.
- `backend/api-gateway/src/test/java/com/retailcare/gateway/GatewayAuthInterceptorTest.java`: thêm test list/read/delete notification của customer.
- `frontend/web/src/api/sales.ts`: cập nhật type `OrderStatusHistory` theo API contract.
- `frontend/web/src/pages/account/OrderDetail.tsx`: hiển thị status history theo `toStatus`, `createdAt`, `reason`.
- Database local: nạp `docs/database/inventory/inventory-seed.sql` để tạo dữ liệu kiểm thử stock.

### Kết quả validation sau cải thiện

| Kiểm tra | Kết quả |
|---|---|
| `npm test -- --run` | **PASS — 3 files, 6 tests** |
| `npm run build` | **PASS — tsc + Vite build** |
| Gateway Docker image rebuild | **PASS** |
| Customer Notifications | **PASS** |
| Catalog có stock | **PASS** |
| Add to cart | **PASS** |
| Checkout tạo order | **PASS — order #21** |
| Order status history | **PASS — không còn Invalid Date** |

## 9. Quyết định release

**Đã đạt điều kiện kiểm thử frontend và smoke commerce local, nhưng chưa đủ điều kiện release production.** Các blocker cũ về inventory và Notifications đã được xử lý. Vẫn còn cần chạy backend unit/integration/contract test sau khi sửa quyền Maven repository, cùng security/performance/concurrency test trước release chính thức.
