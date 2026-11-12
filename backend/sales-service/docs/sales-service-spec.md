# Đặc tả chức năng — Sales Service

**Phạm vi:** `backend/sales-service`  
**Phiên bản đặc tả:** 1.0  
**Ngày:** 2026-11-11  
**Căn cứ:** mã nguồn hiện tại của service, test hiện có và snapshot `catalog-api.yaml` được cung cấp ở chế độ chỉ đọc.

## 1. Mục đích và phạm vi

Sales Service cung cấp API REST để:

- quản lý hồ sơ khách hàng;
- tạo và theo dõi đơn hàng, chi tiết đơn hàng và lịch sử trạng thái;
- tạo thanh toán, nhận kết quả thanh toán mock và xử lý hoàn tiền;
- tạo/duyệt các ca `RETURN`, `REFUND`, `DISPUTE`;
- đăng ký sản phẩm theo số serial và quản lý trạng thái từng unit;
- tạo, tra cứu và quản lý bảo hành.

Service chạy mặc định tại `http://localhost:8084`, với tiền tố API `/api`. Các response thành công trả JSON; danh sách trả về là mảng JSON và hiện chưa bao gồm metadata phân trang.

### Ngoài phạm vi hiện tại

- Sales Service không cung cấp API danh mục, sản phẩm, biến thể hoặc giá. Các API đó thuộc Catalog Service tại `http://localhost:8082` theo snapshot được cung cấp.
- Sales Service hiện không gọi Catalog Service để xác thực `variantId`, SKU hoặc giá. `variantId` và `unitPrice` trong yêu cầu tạo đơn được xem là dữ liệu do caller cung cấp; tổng đơn do backend tính lại.
- Xác thực người dùng, phân quyền và audit actor chưa được thể hiện trong mã nguồn hiện tại.

## 2. Tác nhân và luồng chính

| Tác nhân | Mục đích |
|---|---|
| Khách hàng/ứng dụng bán hàng | Tra cứu khách hàng, tạo đơn, tạo thanh toán và theo dõi trạng thái |
| Nhân viên bán hàng | Quản lý khách hàng, đơn hàng, serial và bảo hành |
| Nhân viên xử lý thanh toán | Xác nhận trạng thái thanh toán, duyệt hoàn/đổi |
| Inventory Service | Nhận yêu cầu giữ, giải phóng, commit và nhập lại hàng |
| Catalog Service | Cung cấp thông tin biến thể/giá ở phía hệ thống; chưa có tích hợp runtime trong service hiện tại |

Luồng bán hàng chuẩn:

1. Tạo hoặc chọn khách hàng.
2. Tạo đơn với ít nhất một mặt hàng; backend gộp các dòng trùng `variantId` và tính tổng.
3. Chuyển đơn từ `PENDING` sang `CONFIRMED`; nếu Inventory Service được bật, service giữ tồn kho.
4. Tạo payment ở trạng thái `PENDING`.
5. Nhận webhook mock hợp lệ để chuyển payment sang `SUCCESS` hoặc cập nhật trạng thái thất bại/hủy.
6. Chuyển đơn sang `PROCESSING`, sau đó `COMPLETED` khi có payment thành công hoặc đã hoàn tiền.
7. Đăng ký serial sản phẩm, sau đó tạo và kích hoạt bảo hành.

## 3. Quy ước chung

### 3.1 Kiểu dữ liệu

- ID là số nguyên dương.
- Tiền là số thập phân, tối đa 2 chữ số thập phân ở persistence layer.
- Thời gian là `LocalDateTime`, không có timezone trong DTO hiện tại.
- Status không phân biệt hoa thường khi nhận request và được chuẩn hóa thành chữ hoa.
- `page` mặc định `1`, `size` mặc định `20`, `size` tối đa `100` ở các API danh sách có phân trang.
- Chuỗi định danh serial và idempotency key được trim trước khi xử lý; chuỗi rỗng được coi là null với idempotency key.

### 3.2 Response lỗi

Mọi lỗi được chuẩn hóa thành object:

```json
{
  "timestamp": "2026-11-11T10:00:00",
  "status": 400,
  "error": "Bad Request",
  "message": "Nội dung lỗi"
}
```

- `400 Bad Request`: dữ liệu sai, status không hỗ trợ, vi phạm điều kiện nghiệp vụ hoặc webhook không hợp lệ.
- `404 Not Found`: không tìm thấy resource theo ID/serial.
- `409 Conflict`: chuyển trạng thái không hợp lệ, trùng serial/idempotency key khác resource, xung đột tồn kho hoặc dữ liệu.

## 4. Mô hình dữ liệu và trạng thái

### 4.1 Entity chính

| Entity | Thuộc tính/quan hệ chính |
|---|---|
| Customer | `customerId`, `userId`, `fullname`, `phone`, `address`, `email` |
| SalesOrder | `orderId`, customer, `createdBy`, `warehouseId`, `totalAmount`, `status`, `createdAt`, `idempotencyKey` |
| OrderItem | `orderItemId`, order, `variantId`, `quantity`, `unitPrice`, `subtotal` |
| Payment | `paymentId`, order, `amount`, `method`, `status`, `paidAt`, provider, transaction id, idempotency key |
| ProductUnit | `unitId`, order item, customer, `serialNumber`, `soldAt`, `status` |
| Warranty | `warrantyId`, product unit, `type`, `startDate`, `endDate`, `status` |
| PaymentCase | case/order/payment, `type`, `status`, `amount`, lý do, quyết định, thời điểm restock |
| OrderStatusHistory | order, trạng thái cũ/mới, lý do, thời điểm |

### 4.2 Trạng thái đơn hàng

`PENDING → CONFIRMED → PROCESSING → COMPLETED`

- `PENDING → CANCELLED`
- `CONFIRMED → CANCELLED`
- Không cho phép bỏ qua trạng thái hoặc quay lui.
- `CONFIRMED` kích hoạt reserve inventory.
- `CANCELLED` yêu cầu không còn payment `PENDING`, `SUCCESS`/`PAID`; sau đó release inventory.
- `COMPLETED` yêu cầu payment `SUCCESS`, `PAID` hoặc `REFUNDED`; sau đó commit inventory.

### 4.3 Trạng thái thanh toán

- Giá trị chuẩn: `PENDING`, `SUCCESS`, `FAILED`, `CANCELLED`, `REFUNDED`.
- `PAID` ở dữ liệu cũ được đọc và trả ra như `SUCCESS`.
- Chuyển hợp lệ: `PENDING → SUCCESS|FAILED|CANCELLED`; `SUCCESS → REFUNDED`.
- `SUCCESS` phải đến từ provider confirmation/webhook; gọi PATCH trực tiếp là không đủ.
- `REFUNDED` yêu cầu `refundConfirmed=true`.

### 4.4 Trạng thái product unit

- Giá trị: `REGISTERED`, `SOLD`, `RETURNED`, `DEFECTIVE`, `RETIRED`.
- Chuyển hợp lệ: `REGISTERED → SOLD`; `SOLD → RETURNED|DEFECTIVE`; `RETURNED → REGISTERED` khi kiểm định đạt; `REGISTERED|RETURNED|DEFECTIVE → RETIRED` khi được duyệt.

### 4.5 Trạng thái bảo hành

- Giá trị: `PENDING`, `ACTIVE`, `SUSPENDED`, `EXPIRED`, `VOIDED`.
- Chuyển hợp lệ: `PENDING → ACTIVE|VOIDED`; `ACTIVE → SUSPENDED|VOIDED`; `SUSPENDED → ACTIVE` nếu chưa hết hạn; trạng thái hợp lệ sang `EXPIRED` khi `endDate` đã qua.
- Khi đọc hoặc cập nhật bảo hành, các bản ghi có `endDate <= now` và chưa `EXPIRED/VOIDED` được tự động hết hạn.

## 5. Đặc tả API

### 5.1 Customer API — `/api/customers`

#### `GET /api/customers`

Liệt kê khách hàng theo `keyword` trên họ tên, số điện thoại hoặc email, không phân biệt hoa thường.

Query: `keyword` tùy chọn; `page` mặc định 1; `size` mặc định 20, tối đa 100. Sắp xếp theo `customerId` tăng dần.

Response `200`: `CustomerResponse[]` gồm `customerId`, `userId`, `fullname`, `phone`, `address`, `email`.

#### `POST /api/customers`

Body:

```json
{"fullname":"Nguyen Van A","phone":"0901234567","address":"Da Nang","email":"a@example.com"}
```

`fullname` và `phone` bắt buộc, lần lượt tối đa 150 và 20 ký tự; `email` nếu có phải hợp lệ và tối đa 150 ký tự. Response `201`, header `Location: /api/customers/{customerId}`.

#### `GET /api/customers/{customerId}`

Response `200` là một `CustomerResponse`; ID không tồn tại trả `404`.

#### `PUT /api/customers/{customerId}`

Thay thế các trường hồ sơ theo `CustomerRequest`; customer không tồn tại trả `404`. Response `200`.

#### `DELETE /api/customers/{customerId}`

Xóa customer nếu database cho phép; response `204`. Các lỗi ràng buộc dữ liệu trả `409`.

#### `GET /api/customers/{customerId}/product-units`

Kiểm tra customer tồn tại rồi trả các product unit thuộc customer, không phân trang.

### 5.2 Order API — `/api/orders`

#### `GET /api/orders`

Query tùy chọn: `customerId`, `status`, `page`, `size`. Lọc status theo năm giá trị đơn hàng; sắp xếp `createdAt` giảm dần. Response `200`: `OrderResponse[]`.

#### `POST /api/orders`

Body:

```json
{
  "customerId": 7,
  "warehouseId": 1,
  "items": [
    {"variantId": 12, "quantity": 2, "unitPrice": 125.50}
  ],
  "idempotencyKey": "checkout-2026-001"
}
```

Quy tắc:

- `customerId` bắt buộc; `warehouseId` mặc định `1`.
- `items` phải có ít nhất một phần tử; variant và quantity dương; unit price không âm.
- Các dòng cùng `variantId` được gộp quantity; subtotal = quantity × unit price.
- `totalAmount` luôn được tính từ các dòng ở backend.
- Nếu idempotency key đã tồn tại cho cùng customer, trả lại đơn cũ; nếu thuộc customer khác, trả `409`.
- Đơn mới có status `PENDING`.

Response `201` và `Location: /api/orders/{orderId}`; body `OrderResponse` gồm `orderId`, `customerId`, `createdBy`, `totalAmount`, `status`, `createdAt`.

#### `GET /api/orders/{orderId}`

Trả chi tiết tổng quan đơn hàng, không bao gồm order items. Không tồn tại trả `404`.

#### `GET /api/orders/{orderId}/status-history`

Trả lịch sử theo thời gian tăng dần, gồm `historyId`, `orderId`, `fromStatus`, `toStatus`, `reason`, `createdAt`.

#### `PATCH /api/orders/{orderId}/status`

Body: `{"status":"CONFIRMED"}`. Thực hiện state transition và side effect inventory theo mục 4.2. Response `200` là `OrderResponse`.

#### `GET /api/orders/{orderId}/payments`

Kiểm tra order tồn tại, trả các payment theo `paidAt` giảm dần. Response `200`: `PaymentResponse[]`.

### 5.3 Order item API — `/api/order-items`

#### `GET /api/order-items/{orderItemId}`

Trả `orderItemId`, `orderId`, `variantId`, `quantity`, `unitPrice`, `subtotal`. Không tồn tại trả `404`.

### 5.4 Payment API — `/api/payments`

#### `POST /api/payments`

Body gồm `orderId`, `amount`, `method`, `status`, tùy chọn `idempotencyKey`. Request amount chỉ dùng để validate đầu vào; amount lưu thực tế luôn bằng `order.totalAmount`.

Quy tắc: order phải tồn tại và có tổng dương; status khởi tạo bắt buộc `PENDING`; tổng các payment `PENDING/SUCCESS/PAID` không được vượt tổng order; key lặp lại cùng order trả payment cũ, key thuộc order khác trả `409`.

Response `201`: `PaymentResponse` gồm `paymentId`, `orderId`, `amount`, `method`, `status`, `paidAt`.

#### `GET /api/payments/{paymentId}`

Trả payment; status `PAID` legacy được chuẩn hóa thành `SUCCESS`.

#### `PATCH /api/payments/{paymentId}/status`

Body: `{"status":"FAILED"}`, hoặc khi hoàn tiền `{"status":"REFUNDED","refundConfirmed":true}`.

- Không cho client tự chuyển sang `SUCCESS`.
- `FAILED` hoặc `CANCELLED` gọi release inventory best-effort.
- `SUCCESS` ghi `paidAt`, provider mock và transaction id mock, đồng thời commit inventory.
- Vi phạm transition trả `409`; thiếu xác nhận provider/refund trả `400`.

#### `POST /api/payments/webhook/mock`

Chỉ hoạt động khi `PAYMENT_MOCK_ENABLED=true`. Body gồm `paymentId`, `eventId`, `status`, `signature`.

Payload ký là `{eventId}:{paymentId}:{STATUS_UPPERCASE}` bằng HMAC-SHA256 với secret `PAYMENT_MOCK_WEBHOOK_SECRET`; signature gửi dạng hex, so sánh không phân biệt hoa thường. Signature sai hoặc webhook bị tắt trả `400`.

### 5.5 Payment case API — `/api/payment-cases`

#### `POST /api/payment-cases`

Body: `paymentId`, `type` (`RETURN|REFUND|DISPUTE`), `amount` dương và `reason` bắt buộc tối đa 500 ký tự. Amount không được lớn hơn amount của payment. Case mới có status `REQUESTED`. Response `201`.

#### `GET /api/payment-cases`

Trả toàn bộ case, mới nhất trước.

#### `GET /api/payment-cases/{caseId}`

Trả một case; không tồn tại trả `404`.

#### `GET /api/payment-cases/order/{orderId}`

Trả case của order, mới nhất trước; order không tồn tại trả `404`.

#### `PATCH /api/payment-cases/{caseId}/approval`

Body: `{"approved":true,"decisionReason":"Approved after review"}`.

- Case chỉ được quyết định một lần.
- Refund được duyệt không được vượt tổng amount đã thanh toán sau khi cộng các refund đã duyệt khác.
- Case `REFUND` được duyệt trên payment `SUCCESS` chuyển payment sang `REFUNDED` và release inventory.
- Case `RETURN`/`REFUND` được duyệt trên payment đã thành công/hoàn tiền sẽ restock order items tối đa một lần; `restockedAt` ghi nhận kết quả.
- `DISPUTE` được lưu quyết định nhưng không tự động refund/restock theo logic hiện tại.

### 5.6 Product unit API — `/api/product-units`

#### `POST /api/product-units`

Body gồm `orderItemId`, tùy chọn `customerId`, `serialNumber`. Order item phải tồn tại; số unit đã đăng ký không được vượt quantity của order item; serial phải duy nhất. Nếu không gửi customer, lấy customer của order. Unit mới có status `SOLD` và `soldAt=now`. Response `201`, `Location` dùng serial number.

#### `GET /api/product-units`

Query tùy chọn `customerId`, `status`, `page`, `size`; sắp xếp `unitId` giảm dần. Response `200`: `ProductUnitResponse[]` gồm `unitId`, `orderItemId`, `variantId`, `customerId`, `serialNumber`, `soldAt`, `status`.

#### `PATCH /api/product-units/{serialNumber}/status`

Body gồm `status`, boolean `inspectionPassed`, boolean `retirementApproved`. Áp dụng state machine ở mục 4.4.

#### `GET /api/product-units/{serialNumber}`

Tra cứu unit theo serial đã trim.

#### `GET /api/product-units/{serialNumber}/warranty`

Trả warranty mới nhất theo `startDate`; tự động expire warranty quá hạn trước khi đọc.

### 5.7 Warranty API — `/api/warranties`

#### `POST /api/warranties`

Body gồm `unitId`, tùy chọn `type`, `startDate`, `endDate`, `status`. `endDate` không được trước `startDate`; status mới mặc định/bắt buộc là `PENDING`. Nếu end date đã qua, status được lưu `EXPIRED`. Response `201`.

#### `GET /api/warranties`

Query tùy chọn `unitId`, `customerId`, `status`, `page`, `size`; tự động expire trước khi query; sắp xếp `warrantyId` giảm dần.

#### `GET /api/warranties/{warrantyId}`

Trả warranty sau khi cập nhật expiry tự động.

#### `PUT /api/warranties/{warrantyId}`

Cập nhật unit, loại, khoảng thời gian và status; kiểm tra state transition và ngày hết hạn. Response `200`.

#### `PATCH /api/warranties/{warrantyId}/status`

Body: `{"status":"ACTIVE"}`. Áp dụng state machine ở mục 4.5; nếu cùng status thì trả resource hiện tại.

## 6. Tích hợp Inventory Service

Khi `INVENTORY_SERVICE_URL` rỗng, các thao tác inventory được bỏ qua để hỗ trợ local/test. Khi bật:

| Sự kiện Sales | HTTP gọi Inventory |
|---|---|
| Confirm order | `POST /api/inventory/reservations` cho từng item, body `orderId`, `warehouseId`, `variantId`, `quantity` |
| Reservation lỗi | `DELETE /api/inventory/reservations/{orderId}` để release best-effort rồi trả `409` |
| Payment success hoặc order completed | `POST /api/inventory/reservations/{orderId}/commit` |
| Order cancelled hoặc payment failed/cancelled | `DELETE /api/inventory/reservations/{orderId}` |
| Duyệt return/refund | `POST /api/inventory/transactions` cho từng item, body `warehouseId`, `variantId`, `quantity`, `type=IN` |

Timeout mặc định: connect 2 giây, read 5 giây. Release sau failure là best-effort; commit/reserve/restock failure làm nghiệp vụ bị từ chối với `409`.

## 7. Yêu cầu chức năng

- **REQ-001:** Hệ thống phải quản lý customer với tìm kiếm theo tên, điện thoại hoặc email và hỗ trợ CRUD.
- **REQ-002:** Hệ thống phải tạo đơn có ít nhất một item và tính `subtotal`/`totalAmount` từ quantity và unit price.
- **REQ-003:** Hệ thống phải bảo đảm idempotency cho tạo order và payment khi caller gửi idempotency key.
- **REQ-004:** Hệ thống phải áp dụng đúng state machine của order và lưu lịch sử mỗi lần chuyển trạng thái thành công.
- **REQ-005:** Hệ thống phải giữ/commit/release inventory tại các điểm chuyển trạng thái tương ứng khi tích hợp inventory được bật.
- **REQ-006:** Hệ thống phải tạo payment theo tổng order, không tin amount do caller gửi làm giá trị authoritative.
- **REQ-007:** Hệ thống phải ngăn client tự xác nhận payment success và chỉ chấp nhận success từ webhook/provider confirmation.
- **REQ-008:** Hệ thống phải hỗ trợ hoàn tiền có xác nhận và ngăn tổng refund vượt số tiền payment.
- **REQ-009:** Hệ thống phải bảo đảm một case đã quyết định không bị quyết định lại và một order chỉ restock một lần qua các case đã duyệt.
- **REQ-010:** Hệ thống phải quản lý serial duy nhất và không cho đăng ký vượt số lượng item đã mua.
- **REQ-011:** Hệ thống phải áp dụng điều kiện kiểm định khi bán lại unit returned và điều kiện phê duyệt khi retired.
- **REQ-012:** Hệ thống phải quản lý bảo hành, kiểm tra ngày hợp lệ và tự động chuyển bản ghi quá hạn sang `EXPIRED`.
- **REQ-013:** Hệ thống phải chuẩn hóa lỗi thành `400/404/409` với timestamp, status, error và message.
- **REQ-014:** Hệ thống phải chuẩn hóa status đầu vào không phân biệt hoa thường và trả status chuẩn chữ hoa.
- **REQ-015:** Nếu Catalog Service được tích hợp trong tương lai, việc xác thực variant/SKU/giá phải được bổ sung như một hợp đồng liên service; không được coi snapshot Catalog API hiện tại là hành vi đã có của Sales Service.

## 8. Kịch bản nghiệm thu

### Scenario A — Checkout thành công

**Given** customer tồn tại, item có quantity 2 và unit price 125.50  
**When** tạo order, confirm order, tạo payment và nhận webhook success hợp lệ  
**Then** order có total 251.00, status tiến tới `CONFIRMED`, payment là `SUCCESS`, và inventory nhận reserve/commit tương ứng.

### Scenario B — Idempotent retry

**Given** order hoặc payment đã tạo với idempotency key  
**When** gửi lại request y hệt  
**Then** response trỏ tới cùng resource, không tạo bản ghi thứ hai; nếu đổi customer/order thì nhận `409`.

### Scenario C — Không thể hoàn tất khi chưa thanh toán

**Given** order đang `PROCESSING` và chưa có payment thành công/hoàn tiền  
**When** chuyển order sang `COMPLETED`  
**Then** hệ thống trả `409` và order vẫn giữ trạng thái cũ.

### Scenario D — Webhook không hợp lệ

**Given** payment `PENDING`  
**When** gửi webhook với signature sai hoặc mock webhook bị tắt  
**Then** hệ thống trả `400` và payment vẫn `PENDING`.

### Scenario E — Refund vượt giới hạn

**Given** payment amount 100 và đã duyệt refund 60  
**When** duyệt thêm refund 50  
**Then** hệ thống trả `400`, case thứ hai không được chuyển thành `APPROVED`, và tổng refund không vượt 100.

### Scenario F — Serial và warranty

**Given** order item quantity 1  
**When** đăng ký cùng serial lần hai hoặc đăng ký unit thứ hai  
**Then** hệ thống trả `409`. Khi tạo warranty có end date trong quá khứ, response có status `EXPIRED`.

## 9. Yêu cầu phi chức năng

- **REQ-NFR-001:** API phải trả lỗi validation trong cùng schema lỗi chung và không làm lộ stack trace.
- **REQ-NFR-002:** Các thao tác thay đổi trạng thái và thao tác payment case phải có tính nguyên tử trong phạm vi database transaction.
- **REQ-NFR-003:** Các thao tác retry checkout/payment phải an toàn khi gửi lại cùng idempotency key.
- **REQ-NFR-004:** Khi Inventory Service không phản hồi trong timeout cấu hình, API phải kết thúc với lỗi nghiệp vụ có thể xử lý, không treo vô hạn.
- **REQ-NFR-005:** Secret webhook phải được truyền qua cấu hình môi trường; giá trị mặc định hiện tại chỉ phù hợp local/test và không được dùng ở production.
- **REQ-NFR-006:** Các API danh sách có phân trang phải giới hạn page size tối đa 100 để tránh truy vấn không kiểm soát.

## 10. Tiêu chí thành công đo được

- 100% các transition bất hợp lệ trong state machine bị từ chối và không làm thay đổi trạng thái hiện tại.
- 100% retry với cùng idempotency key hợp lệ trả về cùng order/payment, không tạo duplicate.
- 100% payment success phải có provider confirmation hợp lệ; request PATCH trực tiếp không được tạo success.
- 100% refund được duyệt có tổng lũy kế không vượt amount payment.
- 100% serial trùng hoặc vượt quantity item bị từ chối với `409`.
- 100% lỗi API thuộc các nhóm validation, not-found, conflict trả đúng mã `400`, `404`, `409` tương ứng.
- Trong điều kiện Inventory Service phản hồi trong timeout, thao tác checkout phải hoàn tất hoặc trả kết quả lỗi trong tối đa tổng timeout cấu hình của các lần gọi liên quan; không có retry vô hạn.

## 11. Giả định và điểm cần chốt

1. `unitPrice` trong create order là giá snapshot do caller gửi. Nếu nghiệp vụ yêu cầu giá luôn lấy từ Catalog Service, cần bổ sung client/contract và quy tắc xử lý khi giá thay đổi.
2. `createdBy` chưa được nhận từ API và hiện để null; cần chốt nguồn identity nếu service được bảo vệ bởi authentication.
3. Các API danh sách hiện trả mảng thuần, không có `totalElements`, `totalPages` hoặc cursor; nếu frontend cần điều hướng phân trang đầy đủ, cần mở rộng response contract.
4. `DELETE customer` có thể bị database từ chối nếu còn dữ liệu phụ thuộc; cần chốt giữa hard delete, soft delete hoặc cascade.
5. Mock payment provider và mock webhook chỉ dành cho môi trường phát triển/tích hợp; production cần provider adapter và cơ chế chống replay theo `eventId`.
6. Snapshot Catalog API có encoding hiển thị không chuẩn ở phần mô tả tiếng Việt, nhưng schema và route được hiểu theo nội dung YAML: `/categories`, `/product_variants`, `/product_prices`, `/products`.

## 12. Traceability đến mã nguồn

- Controller và route: `src/main/java/com/example/test_db/controller/`.
- Quy tắc nghiệp vụ và state machine: `src/main/java/com/example/test_db/service/SalesManagementService.java`.
- DTO/request validation: `src/main/java/com/example/test_db/dto/`.
- Entity: `src/main/java/com/example/test_db/entity/`.
- Persistence bổ sung cho history/payment case: `src/main/resources/schema.sql`.
- Cấu hình runtime và timeout: `src/main/resources/application.properties`.
- Tích hợp inventory: `src/main/java/com/example/test_db/inventory/InventoryReservationClient.java`.
- Test hành vi checkout, payment case, lookup và validation: `src/test/java/com/example/test_db/`.

