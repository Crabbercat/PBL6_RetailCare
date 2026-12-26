# Đặc tả yêu cầu — Sales Service

**Dự án:** RetailCare  
**Phiên bản:** 1.0  
**Ngày:** 12/11/2026  
**Phạm vi:** Dịch vụ bán hàng và hậu mãi thuộc backend RetailCare

## 1. Mục đích

Sales Service quản lý dữ liệu và quy trình bán hàng sau khi khách hàng chọn sản phẩm từ Catalog/Inventory Service. Dịch vụ là nguồn dữ liệu chính cho khách hàng, đơn hàng, chi tiết đơn hàng, thanh toán, yêu cầu hoàn tiền/đổi trả, thiết bị đã bán và bảo hành.

Sales Service không sở hữu dữ liệu catalog, giá hiện hành hoặc tồn kho. Các `variantId` và `warehouseId` là tham chiếu liên dịch vụ; việc xác nhận tồn kho phải thực hiện qua Inventory Service.

## 2. Phạm vi

### 2.1. Trong phạm vi

- Tạo, tra cứu và cập nhật hồ sơ khách hàng.
- Tạo và theo dõi đơn hàng cùng các dòng hàng.
- Quản lý thanh toán và nhận kết quả thanh toán từ provider.
- Quản lý yêu cầu hủy đơn, hoàn tiền, đổi trả và tranh chấp dưới dạng payment case.
- Ghi nhận thiết bị thực tế theo serial/IMEI sau khi bán.
- Tạo, tra cứu và quản lý trạng thái bảo hành.
- Ghi lịch sử thay đổi trạng thái đơn hàng.
- Kiểm soát idempotency cho thao tác tạo đơn, thanh toán và webhook.
- Phân quyền truy cập qua API Gateway/Identity Service.

### 2.2. Ngoài phạm vi

- Quản lý sản phẩm, biến thể, giá và tồn kho chi tiết.
- Nhập hàng và quản lý nhà cung cấp.
- Giao vận, tracking vận chuyển và đối soát giao hàng.
- Kết nối trực tiếp với cổng thanh toán thật trong phiên bản hiện tại.
- Xử lý yêu cầu sửa chữa; chức năng này thuộc Repair Service.

## 3. Tác nhân

| Tác nhân | Quyền và mục tiêu |
|---|---|
| Khách hàng | Quản lý hồ sơ của mình, tạo đơn, xem đơn/thanh toán/thiết bị/bảo hành, gửi yêu cầu hủy/hoàn tiền/đổi trả/tranh chấp. |
| Nhân viên bán hàng | Tra cứu khách hàng và đơn hàng, hỗ trợ xử lý đơn, thanh toán, thiết bị và bảo hành theo quyền được cấp. |
| Quản trị viên | Quản lý dữ liệu Sales, duyệt hoặc từ chối payment case, xử lý nghiệp vụ ngoại lệ. |
| Payment Provider | Trả kết quả thanh toán và hoàn tiền thông qua webhook có xác thực. |
| Inventory Service | Kiểm tra, giữ, commit hoặc release tồn kho theo đơn hàng. |
| Identity/API Gateway | Xác thực token, cung cấp user context và kiểm tra role/permission. |

## 4. Quy tắc nghiệp vụ tổng quát

1. Mỗi đơn hàng phải thuộc về một khách hàng và có ít nhất một dòng hàng.
2. `totalAmount` và `subtotal` được tính từ số lượng và snapshot giá Inventory; client không được quyết định giá bán hoặc tổng tiền.
3. `quantity` phải lớn hơn hoặc bằng 1; giá đơn vị không âm và tổng Checkout phải dương.
4. Mỗi lần tạo đơn hoặc thanh toán có `idempotencyKey` thì cùng một key phải trả lại kết quả trước đó, không tạo bản ghi trùng.
5. Đơn hàng không được chuyển sang `COMPLETED` nếu chưa có payment được provider xác nhận thành công.
6. Đơn hàng bị hủy hoặc thanh toán thất bại phải giải phóng reservation tồn kho; thao tác release/commit phải có tính idempotent.
7. Mọi thay đổi trạng thái đơn hàng phải tạo một bản ghi lịch sử, gồm trạng thái cũ, trạng thái mới, lý do và thời điểm.
8. Payment `SUCCESS` chỉ được ghi nhận khi có xác nhận từ provider/webhook hợp lệ; không được tin một request client đơn lẻ.
9. Tổng số tiền hoàn đã được duyệt cho một payment không được vượt quá số tiền payment đó.
10. Một payment case chỉ được quyết định một lần. Restock sau khi duyệt hoàn/đổi trả chỉ được thực hiện một lần.
11. Khách hàng chỉ được đọc và thao tác trên dữ liệu thuộc về mình. Nhân viên/quản trị viên chỉ được vượt qua giới hạn này khi có permission tương ứng.
12. Serial number của product unit phải duy nhất trong toàn hệ thống Sales.
13. Bảo hành mới bắt đầu ở `PENDING`; trạng thái `EXPIRED` được suy ra khi ngày kết thúc đã qua.

## 5. Yêu cầu chức năng

### 5.1. Quản lý khách hàng

- **SAL-CUS-01:** Hệ thống phải tạo hồ sơ với họ tên, số điện thoại, địa chỉ và email tùy chọn.
- **SAL-CUS-02:** Hệ thống phải liên kết hồ sơ với `userId` từ Identity Service khi có tài khoản tương ứng.
- **SAL-CUS-03:** Người dùng được cập nhật các thông tin liên hệ được phép; email phải đúng định dạng và các trường có giới hạn độ dài.
- **SAL-CUS-04:** Nhân viên được tìm kiếm khách hàng theo họ tên, số điện thoại hoặc email.
- **SAL-CUS-05:** Hệ thống phải hỗ trợ phân trang danh sách khách hàng.
- **SAL-CUS-06:** Không được xóa khách hàng nếu việc xóa làm mất liên kết hoặc phá vỡ lịch sử đơn hàng, thiết bị và bảo hành.

### 5.2. Quản lý đơn hàng

- **SAL-ORD-01:** Checkout xác định khách từ danh tính đã xác thực, nhận phương thức thanh toán và UUID trong header `Idempotency-Key`. API tạo đơn cũ vẫn nhận `customerId`, tùy chọn `warehouseId` và `idempotencyKey`.
- **SAL-ORD-02:** Item Checkout chỉ cần `variantId` và `quantity`; `unitPrice` trong API cũ chỉ để tương thích, không quyết định giá.
- **SAL-ORD-03:** Khi tạo đơn, hệ thống phải xác nhận variant và số lượng với Inventory Service trước khi chấp nhận đơn.
- **SAL-ORD-04:** Hệ thống phải tạo reservation theo order; nếu reservation thất bại thì không tạo đơn bán thành công.
- **SAL-ORD-05:** Hệ thống phải trả chi tiết đơn gồm mã đơn, khách hàng, tổng tiền, trạng thái và thời điểm tạo; danh sách item được truy vấn qua endpoint chi tiết tương ứng.
- **SAL-ORD-06:** Hệ thống phải cho phép lọc danh sách đơn theo khách hàng và trạng thái, có phân trang.
- **SAL-ORD-07:** Hệ thống phải ghi nhận lịch sử trạng thái và cho phép xem timeline của một đơn.
- **SAL-ORD-08:** Hệ thống phải từ chối chuyển trạng thái nếu không đúng state machine hoặc vi phạm điều kiện thanh toán.

State machine đơn hàng:

```text
PENDING ──> CONFIRMED ──> PROCESSING ──> COMPLETED
   │             │
   └─────────────┴──────> CANCELLED
```

Sales dùng `RESERVING` và `CANCELLING` cho các bước Outbox chưa hoàn tất. Với Checkout, chỉ cho xử lý giao hàng sau khi chốt tồn. API hủy dành cho chủ Checkout có thể hủy payment `PENDING` trước khi xử lý giao hàng; không cho hủy đơn đã thu tiền qua nhánh này. API quản trị trạng thái không thay thế API hủy Checkout.

### 5.3. Thanh toán

- **SAL-PAY-01:** Hệ thống phải tạo payment gắn với một order, số tiền, phương thức, trạng thái ban đầu và provider.
- **SAL-PAY-02:** Payment mới phải bắt đầu ở `PENDING`.
- **SAL-PAY-03:** Hệ thống phải chống tạo payment trùng bằng idempotency key.
- **SAL-PAY-04:** Hệ thống phải hỗ trợ các kết quả `SUCCESS`, `FAILED`, `CANCELLED` và `REFUNDED` theo chuyển trạng thái hợp lệ.
- **SAL-PAY-05:** Payment `SUCCESS` phải có provider confirmation; request cập nhật thủ công không được tự hợp lệ hóa thanh toán.
- **SAL-PAY-06:** Webhook phải kiểm tra `eventId`, chữ ký HMAC, trạng thái và tính idempotent trước khi cập nhật payment.
- **SAL-PAY-07:** Khi payment thành công, hệ thống phải commit reservation và cho phép order tiếp tục xử lý.
- **SAL-PAY-08:** Khi payment thất bại hoặc bị hủy, hệ thống phải release reservation.
- **SAL-PAY-09:** Hệ thống phải cung cấp lịch sử payment của từng order.

State machine payment:

```text
PENDING ──> SUCCESS ──> REFUNDED
   ├──────> FAILED
   └──────> CANCELLED
```

### 5.4. Hủy, hoàn tiền, đổi trả và tranh chấp

- **SAL-CASE-01:** Khách hàng hoặc nhân viên có quyền được tạo payment case cho một payment hợp lệ.
- **SAL-CASE-02:** Case phải có loại (`CANCEL`, `RETURN`, `REFUND` hoặc `DISPUTE`), số tiền và lý do.
- **SAL-CASE-03:** Case mới phải ở trạng thái chờ duyệt và gắn với order/payment nguồn.
- **SAL-CASE-04:** Quản trị viên hoặc role được cấp quyền phải duyệt hoặc từ chối case, đồng thời ghi lý do quyết định.
- **SAL-CASE-05:** Hệ thống phải khóa case sau quyết định và từ chối thao tác duyệt lặp.
- **SAL-CASE-06:** Tổng tiền các refund đã duyệt không được vượt số tiền payment.
- **SAL-CASE-07:** Chỉ khi provider xác nhận hoàn tiền thành công mới được chuyển payment sang `REFUNDED`.
- **SAL-CASE-08:** Hàng được chấp thuận hoàn/đổi phải được restock đúng một lần; phải lưu thời điểm restock.
- **SAL-CASE-09:** Hệ thống phải cho phép xem case theo mã case hoặc theo order.

### 5.5. Product unit và serial number

- **SAL-UNIT-01:** Hệ thống phải đăng ký product unit theo order item, customer và serial number.
- **SAL-UNIT-02:** Serial number không được trùng và order item phải tồn tại.
- **SAL-UNIT-03:** Hệ thống phải hỗ trợ tra cứu unit theo serial, customer hoặc trạng thái.
- **SAL-UNIT-04:** Chỉ unit thuộc đơn đã bán hợp lệ mới được gán cho khách hàng.
- **SAL-UNIT-05:** Việc thay đổi trạng thái unit phải kiểm tra transition, kiểm định và quyền phê duyệt thanh lý khi cần.
- **SAL-UNIT-06:** Khách hàng phải xem được danh sách thiết bị thuộc quyền sở hữu của mình.

### 5.6. Bảo hành

- **SAL-WAR-01:** Hệ thống phải tạo bảo hành cho một product unit hợp lệ với loại, thời gian bắt đầu/kết thúc và trạng thái.
- **SAL-WAR-02:** Bảo hành mới phải có trạng thái `PENDING`.
- **SAL-WAR-03:** Chỉ cho phép các chuyển trạng thái `PENDING → ACTIVE/VOIDED`, `ACTIVE → SUSPENDED/VOIDED`, `SUSPENDED → ACTIVE`; `EXPIRED` được hệ thống tự xác định theo `endDate`.
- **SAL-WAR-04:** Ngày kết thúc phải sau ngày bắt đầu nếu cả hai được cung cấp.
- **SAL-WAR-05:** Hệ thống phải cho phép tra cứu bảo hành theo warranty ID, unit, customer và trạng thái.
- **SAL-WAR-06:** Khách hàng chỉ được xem bảo hành của thiết bị thuộc mình; nhân viên được cập nhật theo permission.

## 6. API yêu cầu

Base URL nội bộ: `http://localhost:8084`. Khi chạy qua Gateway, các route được proxy dưới namespace `/api/sales` theo cấu hình môi trường.

| Nhóm | Phương thức và endpoint | Mục đích |
|---|---|---|
| Customer | `GET/POST /api/customers` | Liệt kê/tạo khách hàng |
| Customer | `GET/PUT/DELETE /api/customers/{customerId}` | Xem/sửa/xóa hồ sơ |
| Customer | `GET /api/customers/{customerId}/product-units` | Thiết bị của khách hàng |
| Order | `GET/POST /api/orders` | Liệt kê/tạo đơn |
| Order | `GET /api/orders/{orderId}` | Xem đơn |
| Order | `PATCH /api/orders/{orderId}/status` | Cập nhật trạng thái |
| Order | `GET /api/orders/{orderId}/status-history` | Xem lịch sử trạng thái |
| Order | `GET /api/orders/{orderId}/payments` | Xem payment của đơn |
| Order item | `GET /api/order-items/{orderItemId}` | Xem dòng hàng |
| Payment | `POST /api/payments` | Tạo payment |
| Payment | `GET /api/payments/{paymentId}` | Xem payment |
| Payment | `PATCH /api/payments/{paymentId}/status` | Cập nhật trạng thái theo rule |
| Payment | `POST /api/payments/webhook/mock` | Webhook môi trường phát triển |
| Payment case | `POST/GET /api/payment-cases` | Tạo/liệt kê case |
| Payment case | `GET /api/payment-cases/{caseId}` | Xem case |
| Payment case | `GET /api/payment-cases/order/{orderId}` | Case theo order |
| Payment case | `PATCH /api/payment-cases/{caseId}/approval` | Duyệt/từ chối case |
| Product unit | `POST/GET /api/product-units` | Đăng ký/liệt kê thiết bị |
| Product unit | `GET /api/product-units/{serialNumber}` | Tra cứu theo serial |
| Product unit | `PATCH /api/product-units/{serialNumber}/status` | Đổi trạng thái thiết bị |
| Product unit | `GET /api/product-units/{serialNumber}/warranty` | Bảo hành theo serial |
| Warranty | `POST/GET /api/warranties` | Tạo/liệt kê bảo hành |
| Warranty | `GET /api/warranties/{warrantyId}` | Xem bảo hành |
| Warranty | `PATCH /api/warranties/{warrantyId}/status` | Đổi trạng thái |
| Warranty | `PUT /api/warranties/{warrantyId}` | Cập nhật thông tin |

Mọi endpoint ghi dữ liệu phải trả lỗi validation thống nhất cho dữ liệu không hợp lệ; tối thiểu phải phân biệt `400`, `401`, `403`, `404`, `409` và `500`.

## 7. Mô hình dữ liệu

| Entity | Trường chính | Quan hệ |
|---|---|---|
| Customer | `customerId`, `userId`, `fullname`, `phone`, `address`, `email` | Một customer có nhiều order/unit |
| Order | `orderId`, `customerId`, `createdBy`, `warehouseId`, `totalAmount`, `status`, `createdAt` | Một order có nhiều item/payment/history |
| OrderItem | `orderItemId`, `orderId`, `variantId`, `quantity`, `unitPrice`, `subtotal` | Thuộc một order; có thể có nhiều unit |
| Payment | `paymentId`, `orderId`, `amount`, `method`, `status`, `provider`, `providerTransactionId` | Thuộc một order |
| PaymentCase | `caseId`, `orderId`, `paymentId`, `type`, `status`, `amount`, `reason`, `decisionReason`, `restockedAt` | Yêu cầu xử lý sau thanh toán |
| ProductUnit | `unitId`, `orderItemId`, `customerId`, `serialNumber`, `soldAt`, `status` | Thiết bị thực tế của order item |
| Warranty | `warrantyId`, `unitId`, `type`, `startDate`, `endDate`, `status` | Bảo hành của product unit |
| OrderStatusHistory | `historyId`, `orderId`, `fromStatus`, `toStatus`, `reason`, `createdAt` | Audit trạng thái order |

## 8. Yêu cầu phi chức năng

- **NFR-01 Bảo mật:** Dùng Bearer access token; không tin `customerId` từ client nếu không khớp user context.
- **NFR-02 Phân quyền:** Tách quyền customer, staff và admin cho thao tác đọc, tạo, cập nhật, duyệt và xóa.
- **NFR-03 Nhất quán:** Các thao tác tạo order/payment và cập nhật trạng thái phải nằm trong transaction phù hợp; lỗi tích hợp phải rollback hoặc có cơ chế bù trừ.
- **NFR-04 Idempotency:** Retry webhook, payment, commit/release reservation và restock không được tạo tác động lặp.
- **NFR-05 Audit:** Lưu actor, thời điểm, trạng thái cũ/mới và lý do đối với thao tác nhạy cảm.
- **NFR-06 Hiệu năng:** API list phải phân trang; truy vấn phải hỗ trợ lọc theo customer/status và không trả toàn bộ lịch sử khi không cần.
- **NFR-07 Quan sát:** Log request correlation ID, order/payment/case ID và lỗi tích hợp; không ghi số thẻ hoặc secret vào log.
- **NFR-08 Khả năng kiểm thử:** Phải có unit/integration test cho state machine, ownership, idempotency, refund cap, webhook signature và reservation rollback.

## 9. Tiêu chí nghiệm thu chính

1. Khách hàng hợp lệ tạo được order có ít nhất một item; tổng tiền trả về đúng theo item và không phụ thuộc tổng do client gửi.
2. Order không tạo được khi variant không tồn tại, quantity không hợp lệ hoặc Inventory Service không reserve được hàng.
3. Retry cùng idempotency key không tạo order/payment thứ hai.
4. Không thể chuyển order sang `COMPLETED` nếu payment chưa được provider xác nhận thành công.
5. Payment webhook sai chữ ký, trùng event hoặc sai payment bị từ chối an toàn.
6. Payment thất bại/hủy làm release reservation; payment thành công chỉ commit reservation một lần.
7. Tổng refund được duyệt không vượt payment amount; case đã quyết định không thể duyệt lại.
8. Restock sau case được duyệt chỉ xảy ra một lần và có marker `restockedAt`.
9. Customer A không thể xem hoặc sửa order, unit, warranty của customer B.
10. Mọi chuyển trạng thái order đều xuất hiện trong status history.
11. Serial trùng bị từ chối; warranty hết hạn được phản ánh là `EXPIRED` theo `endDate`.
12. API trả lỗi rõ ràng, đúng HTTP status và không làm mất dữ liệu giỏ hàng khi checkout thất bại.

## 10. Phụ thuộc và điểm cần chốt trước production

- Chốt contract mapping `Identity userId → Sales customerId` và permission cụ thể cho staff/admin.
- Thay mock payment webhook bằng provider thật, secret quản lý qua secret store, webhook verification và reconciliation.
- Chốt chính sách return window, điều kiện hoàn tiền, partial refund và quyền duyệt.
- Hoàn thiện contract idempotency/outbox với Inventory Service để xử lý crash giữa các bước liên dịch vụ.
- Xác định có quản lý shipment/tracking trong Sales hay tách thành service khác.

## 11. Tài liệu tham chiếu

- [Sales OpenAPI contract](../api/openapi/sales-service.yaml)
- [Sales schema](../database/sales-and-warranty/sales-schema.sql)
- [Project feature requirements](../../PROJECT_FEATURES.md)
- [Order/return/refund audit](area-5-order-management-returns-refunds-disputes-audit.md)
- [Admin sales audit](area-8-admin-sales-inventory-procurement-audit.md)
