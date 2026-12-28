# RetailCare — Test Plan tổng thể

**Vai trò:** QA/Test Engineer  
**Ngày lập:** 2026-11-18  
**Phạm vi:** Web React, REST services Java/Spring Boot, PostgreSQL, API Gateway và mobile Flutter scaffold.

## 1. Mục tiêu

- Xác minh các luồng bán hàng, tài khoản, kho, bảo hành và sửa chữa từ UI đến database.
- Xác minh API đúng OpenAPI contract, mã HTTP, schema, quyền và khả năng retry.
- Phát hiện lỗi hồi quy giữa Identity, Inventory, Sales, Repair và API Gateway.
- Đảm bảo responsive, accessible, an toàn và có thông báo lỗi hữu ích.
- Phân biệt tính năng đã có, triển khai một phần và chưa có backend/API.

## 2. Kiến trúc và điểm kiểm thử

| Thành phần | Điểm kiểm thử chính | Cổng |
|---|---|---:|
| Web frontend | routes, form, state, cart, protected route, responsive UI | 5173 |
| API Gateway | routing, authentication, CORS, upstream errors | 8081 |
| Identity Service | register/login, token, user/role/permission, notification | 8082 |
| Inventory Service | catalog, stock, reservation, suppliers, procurement | 8083 |
| Sales Service | customer, order, payment, product unit, warranty | 8084 |
| Repair Service | request, diagnosis, decision, completion, payment, history | 8085 |
| PostgreSQL | schema, FK, transaction, migration, seed | 5432 |
| Mobile Flutter | smoke/build scaffold; chưa có nghiệp vụ E2E | — |

Web routes cần test: `/`, `/shop`, `/categories`, `/brands`, `/deals`, `/retail`, `/support`, `/products/:id`, `/cart`, `/checkout`, `/profile`, `/notifications`, `/assets`, `/orders/:orderId`, `/repair`, `/admin`, `/admin/inventory`.

## 3. Loại kiểm thử và mức ưu tiên

| Mức | Ý nghĩa | Release gate |
|---|---|---|
| P0 | Ảnh hưởng mua hàng, login, quyền, tiền, tồn kho hoặc mất dữ liệu | 100% pass, không Critical/Blocker |
| P1 | Nghiệp vụ quan trọng nhưng có workaround | Không Critical/High; tối thiểu 95% pass |
| P2 | UX, báo cáo, nội dung, tính năng tăng trưởng | Theo thỏa thuận release |

Suite bắt buộc: smoke, functional/UI, unit, API/contract, integration/database, end-to-end, regression, security, performance/reliability, accessibility/compatibility.

## 4. Dữ liệu kiểm thử

Mật khẩu development: `RetailCare123!` (không dùng ở production).

| Account | Role | Mục đích |
|---|---|---|
| `test.admin` | ADMIN | toàn quyền admin/catalog/inventory/sales |
| `test.manager` | MANAGER | giới hạn quyền quản lý |
| `test.staff` | STAFF | nghiệp vụ nhân viên |
| `test.customer` | CUSTOMER | profile/cart/order/asset/warranty/repair |
| `perm.*` | từng permission riêng | kiểm tra mapping permission tối thiểu |

Chuẩn bị product còn hàng, hết hàng, stock 0, nhiều variant, giá null; customer có/không có profile; order/payment ở mọi trạng thái; repair ở mọi trạng thái; notification read/unread; dữ liệu Unicode, chuỗi dài, số tiền lớn và timezone UTC/Asia-Saigon.

## 5. Điều kiện vào/ra

**Vào:** code build được; migration/seed chạy được; service health `UP`; test account và database reset được; contract và requirements của build đã chốt.

**Ra:** toàn bộ P0 pass; không còn Critical/Blocker; lỗi High có quyết định chấp nhận rủi ro; contract/security scan pass; không sai tổng tiền, payment/order, tồn kho hoặc ownership; mọi failure có defect ID và evidence.

## 6. Test case chức năng

### 6.1 Smoke, navigation và error state

| ID | Pri | Thao tác | Kết quả mong đợi |
|---|---|---|---|
| SMK-001 | P0 | Mở `/`, refresh, mở tab mới | Không blank/crash; không lỗi console nghiêm trọng |
| SMK-002 | P0 | Mở từng route public | Header/footer/layout và nội dung đúng |
| SMK-003 | P0 | Mở route không tồn tại | 404/placeholder, không crash |
| SMK-004 | P0 | Tắt API rồi mở trang phụ thuộc API | Loading/error/empty state rõ, không treo vô hạn |
| SMK-005 | P0 | Login customer → profile → logout | Session hoạt động; logout xóa session; protected route bị chặn |
| SMK-006 | P0 | Login admin → `/admin`, `/admin/inventory` | Admin vào đúng khu vực |
| SMK-007 | P0 | Chưa login mở checkout/profile/repair | Redirect/yêu cầu login; không lộ dữ liệu |

### 6.2 Catalog và sản phẩm

| ID | Pri | Kịch bản | Kết quả mong đợi |
|---|---|---|---|
| CAT-001 | P1 | Tải products, categories, variants, prices, stock | Card đúng tên, ảnh, brand, SKU, giá, stock |
| CAT-002 | P1 | Lọc category/brand rồi reset | Kết quả đúng; reset về danh sách đầu |
| CAT-003 | P1 | Tìm tên, brand, SKU; hoa thường và tiếng Việt | Kết quả đúng theo quy tắc tìm kiếm |
| CAT-004 | P1 | Từ khóa không tồn tại | Empty state đúng, không còn dữ liệu cũ |
| CAT-005 | P1 | Mở detail ID hợp lệ, đổi từng variant | Mô tả, giá, SKU, stock cập nhật đúng |
| CAT-006 | P0 | ID không tồn tại/API 404 | Not found/error state, không crash |
| CAT-007 | P0 | Thiếu variant/giá hoặc stock 0 | Nút mua disabled; trạng thái hết hàng rõ |
| CAT-008 | P1 | Ảnh lỗi, tên dài/Unicode | Ảnh thay thế; layout không vỡ/tràn |
| CAT-009 | P1 | Double-click Add to cart | Không tạo dòng hàng trùng ngoài quy tắc |

### 6.3 Cart và checkout

| ID | Pri | Kịch bản | Kết quả mong đợi |
|---|---|---|---|
| CRT-001 | P0 | Thêm variant còn hàng | Giữ đúng `variant_id`, quantity 1, giá, tổng |
| CRT-002 | P0 | Thêm lại cùng variant | Nhóm theo variant; quantity tăng đúng |
| CRT-003 | P0 | Quantity 0, âm, chữ, thập phân, vượt stock | Client/server chặn; không vượt tồn |
| CRT-004 | P0 | Tăng/giảm/xóa dòng | Tổng cập nhật; cart rỗng có link shop |
| CRT-005 | P1 | Refresh/mở lại cart | Giữ đúng trạng thái theo thiết kế; không nhân đôi |
| CRT-006 | P0 | Checkout chưa login/thiếu customer profile | Không tạo order; hướng dẫn đúng |
| CRT-007 | P0 | Checkout nhiều dòng | Request chỉ gửi variant và số lượng; Sales tra lại giá, lưu snapshot, không tạo payment nếu batch giữ hàng thất bại |
| CRT-008 | P0 | Sửa total trong request | Server tự tính; không tin total client |
| CRT-009 | P0 | Order/payment success | Liên kết đúng; cart xóa đúng thời điểm |
| CRT-010 | P0 | Timeout, hết hàng hoặc payment thất bại | Timeout giữ giỏ và key để theo dõi; hết hàng không tạo payment; online thất bại giải phóng reservation |
| CRT-011 | P0 | Gửi lại cùng `Idempotency-Key` | Không tạo order/payment/reservation trùng |
| CRT-012 | P1 | Retry trên cùng màn hình Checkout | Không tạo đơn trùng; có trạng thái đang xử lý. Reload hoặc khởi động lại app không bảo toàn key phía client |

Khi chạy lại nhóm Checkout, dùng API v1 qua Gateway với hai tài khoản khách
đã liên kết hồ sơ Sales trên DB test. Kiểm tra thêm cùng key khác nội dung
trả `409`, COD vẫn `PENDING` sau khi chốt tồn, hủy hợp lệ nhập bù đúng một
lần, callback MOCK đến muộn không xuất kho và Outbox tiếp tục sau restart.
Kết quả đã chạy được ghi riêng trong [báo cáo Checkout](../RETAILCARE_CHECKOUT_SOA_IMPROVEMENT.md#kiểm-thử).

### 6.4 Auth, profile và authorization

| ID | Pri | Kịch bản | Kết quả mong đợi |
|---|---|---|---|
| AUTH-001 | P0 | Register hợp lệ | Tạo user; không lộ password |
| AUTH-002 | P0 | Email/username trùng | Từ chối; không tạo bản ghi hai |
| AUTH-003 | P0 | Login đúng/sai password/user không tồn tại | Đúng tạo session; sai lỗi không leak user |
| AUTH-004 | P0 | Required, email sai, password yếu, chuỗi dài | Validate client/server; không 500 |
| AUTH-005 | P0 | Protected request thiếu/sai/hết token | 401; frontend xử lý session đúng |
| AUTH-006 | P0 | 401 do access token hết hạn | Refresh tối đa một lần, retry một lần |
| AUTH-007 | P0 | Logout nhiều tab | Client xóa session; server revoke theo contract |
| AUTH-008 | P0 | Customer vào admin/API admin | Redirect/403; không đọc/ghi admin |
| AUTH-009 | P0 | Mỗi `perm.*` gọi đúng/sai permission | Chỉ quyền được cấp thành công |
| AUTH-010 | P0 | Đổi userId/customerId/orderId | Không đọc/sửa dữ liệu người khác (IDOR) |
| AUTH-011 | P1 | Update profile hợp lệ rồi refresh | Lưu và hiển thị đúng |
| AUTH-012 | P1 | Profile thiếu/API lỗi/phone sai | Error state; không ghi nửa chừng |

### 6.5 Order, payment, asset và warranty

| ID | Pri | Kịch bản | Kết quả mong đợi |
|---|---|---|---|
| ORD-001 | P0 | Customer mở order của mình | Đúng mã, time, status, item, total, payment |
| ORD-002 | P0 | Mở order customer khác | 403/404; không lộ item/payment/history |
| ORD-003 | P1 | Xem status history | Đúng thứ tự thời gian, không trùng/mất event |
| ORD-004 | P0 | Update order status hợp lệ | Đúng transition; audit/history có |
| ORD-005 | P0 | Status sai/nhảy cóc | 409/422; dữ liệu không đổi |
| ORD-006 | P0 | Payment với order không tồn tại | Từ chối; không payment mồ côi |
| ORD-007 | P0 | Payment PENDING/SUCCESS/FAILED và retry | Mapping đúng; không tính tiền hai lần |
| ORD-008 | P1 | `/assets` có/không có unit | Chỉ unit thuộc customer; empty state đúng |
| ORD-009 | P0 | Warranty serial hợp lệ/sai/của người khác | Kết quả đúng; không bypass ownership |
| ORD-010 | P1 | Warranty active/expired/canceled | Status và ngày đúng timezone |

### 6.6 Repair và repair payment

| ID | Pri | Kịch bản | Kết quả mong đợi |
|---|---|---|---|
| REP-001 | P0 | Customer tạo request với device của mình | 201; đúng customer/device/status |
| REP-002 | P0 | Thiếu device/description hoặc device người khác | 422/403; không tạo request |
| REP-003 | P0 | GET list/detail chính mình | Đúng request, record, history |
| REP-004 | P0 | Customer xem request người khác | 403/404; không lộ diagnosis/cost |
| REP-005 | P0 | Technician ghi diagnosis/type/cost | Chỉ role đúng; ghi atomically |
| REP-006 | P0 | Transition status hợp lệ | Chỉ transition cho phép; có history |
| REP-007 | P0 | Transition sai/record không tồn tại/đã complete | 409/404/422; không đổi dữ liệu |
| REP-008 | P1 | Customer approve/reject quotation | Lưu một lần; trạng thái tiếp theo đúng |
| REP-009 | P0 | Pay remaining cost | Bằng cost trừ success payments; không thu vượt |
| REP-010 | P0 | Retry/parallel payment cùng idempotency key | Một giao dịch hợp lệ |
| REP-011 | P1 | Complete repair | Có result, status, history và notification nếu có |

### 6.7 Notification

| ID | Pri | Kịch bản | Kết quả mong đợi |
|---|---|---|---|
| NOT-001 | P1 | List read/unread/empty | Đúng danh sách và unread count |
| NOT-002 | P1 | Mark read | Chỉ bản ghi đó đổi; counter giảm |
| NOT-003 | P1 | Delete confirm/cancel | Confirm xóa; cancel giữ nguyên |
| NOT-004 | P0 | Đổi userId khi list/update/delete | Không thao tác notification người khác |
| NOT-005 | P1 | API lỗi khi mark/delete | Giữ state phù hợp; cho retry |

### 6.8 Admin sales và inventory

| ID | Pri | Kịch bản | Kết quả mong đợi |
|---|---|---|---|
| ADM-001 | P0 | Admin load mọi collection | Loading/count/error đúng |
| ADM-002 | P1 | Search collection | Lọc đúng; search rỗng trả tất cả |
| ADM-003 | P0 | Create/update record hợp lệ | Payload đúng type; reload thấy record |
| ADM-004 | P0 | Required rỗng, số âm, FK sai, datetime sai | Từ chối; không ghi xấu |
| ADM-005 | P0 | Delete và cancel confirm | Cancel không xóa; FK lỗi có thông báo |
| ADM-006 | P0 | Status-only orders/payments/units | Chỉ field hợp lệ; không sửa immutable key |
| ADM-007 | P0 | Customer/staff mở admin endpoint | Bị chặn theo quyền |
| INV-001 | P0 | CRUD product/category/variant/price | FK và dữ liệu sau reload đúng |
| INV-002 | P0 | Stock IN/OUT hợp lệ | Tồn đổi đúng; có transaction |
| INV-003 | P0 | OUT vượt tồn, quantity 0/âm, FK sai | Từ chối atomically; tồn không đổi |
| INV-004 | P1 | Supplier/purchase order/item | Reference/tổng/item đúng; server tính total |
| INV-005 | P1 | Search/empty/API lỗi/refresh | Không mất state hoặc hiện dữ liệu cũ |

## 7. API, contract, integration và database

### Contract checklist cho mỗi endpoint

- Method/path/query/header/body, content type và charset đúng.
- Success response đúng schema, required, enum, nullable, format và pagination.
- 400/401/403/404/409/422/500 có error schema; không lộ stack trace/secret.
- Không gọi được bằng method khác, path traversal hoặc field ngoài allow-list.
- Timestamp/timezone và decimal/currency nhất quán.
- CORS chỉ cho origin cần thiết; preflight OPTIONS đúng.

### Integration/database checklist

- Migration chạy từ database rỗng và database có dữ liệu; seed/reset lặp lại được.
- PK/FK/unique/not-null/check/cascade-restrict đúng.
- Rollback khi order + item + payment hoặc repair + history + payment lỗi giữa chừng.
- Hai request mua cùng variant không làm tồn âm; reservation lock/release đúng.
- Retry sau timeout không tạo bản ghi trùng; kiểm tra connection pool và lock.
- UTC ở database, hiển thị đúng Asia/Saigon.

### Repair Service

Chạy contract lint, unit (`*Test`), integration (`*IT`) và Postman/Newman theo script trong service. Bổ sung concurrent update, idempotency key giống/khác, rollback và đối chiếu response với `openapi-v1.yaml`.

## 8. Security test

| Nhóm | Case bắt buộc |
|---|---|
| Auth/session | token hết hạn, refresh replay, revoke, logout nhiều tab, brute-force |
| Authorization | role/permission matrix, IDOR user/order/repair/warranty/notification, escalation |
| Input | SQL injection, XSS stored/reflected, JSON pollution, overflow, mass assignment |
| API | CORS, CSRF nếu cookie, method tampering, rate limit, error leakage |
| Secrets | không có password/token/DB credential trong response, log, bundle, repo |
| Data/dependency | password hash, PII masking, least privilege, npm/Maven/Flutter CVE scan |

## 9. Performance, reliability, compatibility và accessibility

- Đo p50/p95/p99 cho login, product list/detail, create order, repair list; ghi concurrency và dataset.
- Load/stress/soak: catalog đọc đồng thời, login burst, order đồng thời, stock OUT đồng thời, 30–60 phút.
- Resilience: restart service, database chậm, upstream 5xx, timeout, retry; không mất/nhân đôi giao dịch.
- Browser: Chrome, Edge, Firefox hiện hành; viewport 360/768/1024/1440; touch và keyboard.
- Accessibility: keyboard-only, focus, label/error, heading, contrast, zoom 200%, screen reader cơ bản.
- Mobile: kiểm tra Flutter build/start/no crash; business E2E bị blocked vì app hiện là scaffold.

## 10. Tính năng chưa đủ điều kiện E2E

Ghi **Not Implemented/Blocked**, không đánh dấu pass bằng test giả cho: payment provider thật/webhook/reconciliation/refund; coupon/promotion/voucher; review/rating; newsletter; support/return UI; password recovery/email verification/MFA; event notification tự động/realtime push; mobile business flows; procurement approval/receiving/update stock end-to-end.

Khi triển khai, mỗi tính năng phải có happy path, negative path, authorization, idempotency, audit và rollback trước khi thêm vào regression.

## 11. Regression suite trước release

Health check → login/logout → protected route → catalog/search → add/update/remove cart → checkout success/failure → order isolation → admin authorization → stock IN/OUT → warranty lookup → repair create/status/payment → notification → build/contract/security scan.

Mỗi kết quả lưu: build/commit, environment, account/role, dữ liệu, expected/actual, status, timestamp, request ID, log và screenshot/response khi fail.

## 12. Defect và traceability

Defect dùng mã `DEF-<area>-<number>` và phải có title, severity/priority, environment, precondition, steps, expected, actual, evidence, frequency, regression status và owner.

Nguồn tham chiếu: `docs/requirements/`, `PROJECT_FEATURES.md`, `frontend/web/src/App.tsx`, `docs/api/openapi/`, `docs/final/TEST_ACCOUNTS.md`, `backend/service-repair/scripts/run-tests.ps1` hoặc `run-tests.sh`.

## 13. Thứ tự thực thi đề xuất

1. P0 smoke/auth/authorization và API contract.
2. Catalog → cart → order → payment mock → reservation/rollback.
3. Admin catalog/inventory/sales và transaction/database.
4. Asset/warranty và repair end-to-end.
5. Negative/security/IDOR/idempotency/concurrency.
6. Regression UI, accessibility, responsive, cross-browser.
7. Performance, resilience, dependency scan và release gate.
