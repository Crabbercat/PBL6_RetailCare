# RetailCare — Checkout do Sales điều phối

## Trước và sau

Trước đây Web/Flutter gọi ba API: tạo đơn, PATCH đơn sang `CONFIRMED`, rồi tạo payment. PATCH yêu cầu quyền nhân viên nên luồng khách không nhất quán với RBAC. Nay Web/Flutter gửi một yêu cầu Checkout. Gateway xác thực access token và định tuyến; Identity vẫn phát hành token; Sales sở hữu đơn, payment, idempotency và điều phối; Inventory sở hữu giá và tồn; Repair không thay đổi.

```mermaid
flowchart LR
  Client[Web / Flutter] --> G[API Gateway]
  G --> Identity[Identity]
  G --> Sales[Sales Checkout]
  Sales --> Inventory[Inventory]
  G --> Repair[Repair]
  Repair --> Sales
  Sales --> DB[(Sales DB: order, checkout, payment, outbox)]
  Inventory --> Stock[(Inventory DB)]
```

```mermaid
sequenceDiagram
  participant C as Customer
  participant G as Gateway
  participant S as Sales
  participant D as Sales DB
  participant I as Inventory
  C->>G: POST checkout + UUID
  G->>S: Verified identity + checkout caller token
  S->>I: Read current catalog prices
  S->>D: Atomic order, key, snapshot, ORDER_RESERVE
  S-->>C: 202 RESERVING
  S->>I: Reserve batch (outbox)
  alt COD
    S->>I: Commit (outbox)
  end
  S->>D: Confirm order and create PENDING payment
  C->>G: GET checkout status
  G->>S: Get owned checkout
```

```mermaid
stateDiagram-v2
  [*] --> RESERVING
  RESERVING --> CONFIRMED: reserve (online) / commit (COD)
  RESERVING --> PENDING: definitive reserve rejection
  CONFIRMED --> PROCESSING: inventory commit succeeded
  PROCESSING --> COMPLETED: payment settled
  PENDING --> CANCELLING: eligible cancellation
  CONFIRMED --> CANCELLING: eligible cancellation or expiry
  CANCELLING --> CANCELLED: release or restock succeeded
```

```mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> SUCCESS: MOCK callback or staff COD collection
  PENDING --> FAILED
  PENDING --> CANCELLED
  FAILED --> SUCCESS: late MOCK result; reconcile, do not fulfill
  CANCELLED --> SUCCESS: late MOCK result; reconcile, do not fulfill
  SUCCESS --> REFUNDED: confirmed refund workflow
```

```mermaid
flowchart LR
  A[Customer + checkout UUID] --> B{Existing checkout?}
  B -->|Same cart and method| C[Return same order]
  B -->|Different request| D[409]
  B -->|New| E[Get price outside transaction]
  E --> F[Lock customer and recheck UUID]
  F --> G[Commit order + unique checkout row + outbox]
  G --> H[Worker claims operation with lease]
  H --> I[Inventory HTTP call outside transaction]
  I -->|Temporary failure| J[Retry with backoff / recover expired lease]
  J --> H
  I -->|Rejected| K[FAILED / reconciliation flag if paid]
  I -->|Success| L[Commit operation result in Sales DB]
```

```mermaid
flowchart LR
  A[Cancel request or online hold expiry] --> B[Lock order and check payment]
  B -->|Unpaid online| C[Cancel payment and queue release]
  B -->|Unpaid committed COD| D[Cancel payment and queue restock per variant]
  C --> E[Mark order CANCELLED after completion]
  D --> E
  E -->|Late online MOCK payment| F[Record received payment and flag reconciliation]
```

## Hợp đồng và cấu hình

| Public API | Hành vi |
|---|---|
| `POST /api/v1/sales/checkout` | CUSTOMER; body gồm items và COD/BANK_TRANSFER, UUID trong `Idempotency-Key`. Trả 202 khi đang giữ/chốt tồn; 200 khi đã có kết quả; 409 khi đổi payload với cùng key. |
| `GET /api/v1/sales/checkout/{orderId}` | Chỉ chủ Checkout; trạng thái đơn, trạng thái checkout, tổng tiền, payment ID/trạng thái. |
| `POST /api/v1/sales/orders/{orderId}/cancel` | Chỉ chủ Checkout, chưa thu tiền, chưa xử lý giao hàng. Lặp lại trả cùng đơn; compensation chạy bất đồng bộ. |
| `GET /api/v1/sales/orders/{orderId}/items` | Đọc dòng đơn theo ownership hiện hữu; Flutter dùng khi mở chi tiết. |

[OpenAPI Sales](api/openapi/sales-service.yaml) và [Gateway](api/openapi/api-gateway.yaml) mô tả các tuyến. Đặt cùng một giá trị ngẫu nhiên, riêng biệt với JWT secret, cho `CHECKOUT_GATEWAY_TOKEN` ở Sales và Gateway. Compose truyền biến này cho hai service. Nếu chưa cấu hình, các tuyến Checkout từ chối hoạt động; các tuyến cũ không phụ thuộc token mới. Gateway loại bỏ header token do client gửi và chỉ thêm token cho các tuyến mới có danh tính từ access token.

## SOA và bằng chứng code

| Nguyên lý | Bằng chứng và mức đáp ứng | Giới hạn |
|---|---|---|
| Standardized Service Contract | Tốt hơn: OpenAPI v1, cùng contract cho [Web](../frontend/web/src/api/sales.ts) và [Flutter](../mobile/flutter/lib/features/checkout/checkout.dart). | Các API cũ giữ nguyên cấu trúc. |
| Loose Coupling | Khá: HTTP Inventory qua [InventoryReservationClient](../backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryReservationClient.java), Outbox cho ghi tồn. | Giá vẫn cần Inventory trực tuyến, truy vấn theo variant. |
| Service Abstraction | Tốt: [CheckoutController](../backend/sales-service/src/main/java/com/example/test_db/controller/CheckoutController.java) không phơi bày thao tác nội bộ cho client. | Checkout không phải service triển khai độc lập. |
| Service Reusability | Khá: [SalesManagementService](../backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java) dùng chung pricing, snapshot và state machine với API cũ. | Chính sách COD chỉ áp dụng Checkout mới. |
| Service Autonomy | Khá: [SalesSchemaInitializer](../backend/sales-service/src/main/java/com/example/test_db/SalesSchemaInitializer.java) tạo bảng riêng trong Sales DB; bảng giá và tồn vẫn ở Inventory. | Tính nhất quán liên dịch vụ đạt theo từng bước. |
| Service Statelessness | Khá: checkout key và operation tồn tại trong DB, không phụ thuộc instance. | Web/Flutter chỉ giữ key của thao tác đang mở trong bộ nhớ. |
| Service Discoverability | Một phần: route, schema và điều kiện vận hành có trong tài liệu API. | Không có dynamic registry. |
| Service Composability | Tốt hơn: [InventoryOperationOutbox](../backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryOperationOutbox.java) ghép đặt hàng, giữ/chốt tồn, payment và bù tồn. | Không có thanh toán thật hay hoàn tiền tự động. |

Pattern: **Transactional Outbox**, điều phối **Saga** với release/nhập bù, snapshot giá, idempotency theo khách + operation + fingerprint, pessimistic lock cho tranh chấp theo đơn/khách. Không tuyên bố exactly-once: lease/retry có thể gọi Inventory lại; nghiệp vụ phụ thuộc idempotency tại Inventory.

### Thay đổi theo thành phần

- **API và persistence:** [CheckoutRequest](../backend/sales-service/src/main/java/com/example/test_db/dto/CheckoutRequest.java), [CheckoutResponse](../backend/sales-service/src/main/java/com/example/test_db/dto/CheckoutResponse.java), [CheckoutController](../backend/sales-service/src/main/java/com/example/test_db/controller/CheckoutController.java), [OrderController](../backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java), [OwnershipGuard](../backend/sales-service/src/main/java/com/example/test_db/security/OwnershipGuard.java) và [SalesManagementService](../backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java). Thay đổi DB là bổ sung bảng `sales_checkouts` qua initializer, có khóa chính theo khách + UUID và unique theo đơn; không xóa hay chuyển đổi dữ liệu cũ.
- **Tích hợp:** [Gateway proxy](../backend/api-gateway/src/main/java/com/retailcare/gateway/ServiceProxyController.java), [Compose](../infrastructure/docker-compose.yml), [Inventory catalog](../backend/inventory-service/src/main/java/com/retailcare/inventory/catalog/CatalogRepository.java), [Inventory reservation](../backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/InventoryReservationService.java), [Inventory HTTP client](../backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryReservationClient.java) và [Outbox](../backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryOperationOutbox.java).
- **Client:** [Web Checkout](../frontend/web/src/pages/cart/Checkout.tsx), [Web order detail](../frontend/web/src/pages/account/OrderDetail.tsx), [Sales API client](../frontend/web/src/api/sales.ts), [URL builders](../frontend/web/src/api/baseUrls.ts), [Flutter Checkout](../mobile/flutter/lib/features/checkout/checkout.dart) và [Flutter order detail](../mobile/flutter/lib/features/account/presentation/screens/account_screens.dart).
- **Regression:** [Sales Checkout integration](../backend/sales-service/src/test/java/com/example/test_db/SalesCheckoutPersistenceTests.java), [Inventory reservation integration](../backend/inventory-service/src/test/java/com/retailcare/inventory/reservation/InventoryReservationServiceTest.java).

## Giới hạn

- MOCK không mang số tiền/tiền tệ từ provider. Sales chỉ đối chiếu với dữ liệu nội bộ. Late payment và lỗi commit khi đã nhận tiền được gắn cờ đối soát; chưa có màn xử lý hoặc refund tự động.
- Xác thực caller mới chỉ áp dụng các tuyến Checkout/cancel; các tuyến Sales cũ không được harden toàn bộ.
- Chưa chuẩn hóa việc tạo hồ sơ Sales cho mọi đăng ký mới; khách phải có hồ sơ liên kết `user_id` hiện hữu.

## Kiểm thử

| Lệnh / môi trường | Kết quả |
|---|---|
| `mvn -q -f backend/sales-service/pom.xml test` | 17 đạt, 0 lỗi, 0 skipped. Gồm Spring/H2, Inventory mock cho COD/replay/compensation và từ chối giữ hàng. |
| `mvn -q -f backend/inventory-service/pom.xml test` | 18 đạt, 0 lỗi, 0 skipped. Gồm reserve đồng thời, rollback batch và không commit khi chỉ một dòng hết hạn. |
| `mvn -q -f backend/api-gateway/pom.xml test` | 24 đạt, 0 lỗi, 0 skipped. |
| `npm run build`, `npm test` tại Web | Build đạt; 6 test đạt. |
| `flutter analyze --no-pub`, `flutter test --no-pub` | Không có issue analyzer; 2 test đạt. |
| `docker compose … config --quiet`, `up -d --build --wait` với project `rc-checkout-verify` | Cấu hình hợp lệ, các container healthy. Cổng Gateway loopback riêng, tài khoản thử và PostgreSQL test riêng. |
| HTTP qua Gateway và đối chiếu PostgreSQL | Login CUSTOMER, COD commit trước khi tạo payment PENDING, replay cùng UUID, từ chối đọc Checkout khách khác, hủy nhập bù một lần, hết hàng không tạo payment, callback online MOCK lặp không trừ tồn hai lần. Inventory ngừng rồi phục hồi: quan sát Outbox RETRY, restart Sales không mất key; hai đơn chờ một sản phẩm chỉ một đơn có payment. |
| Hết hạn và callback đến muộn | Lần đầu phát hiện PostgreSQL từ chối `SELECT FOR UPDATE` vì worker thừa kế transaction chỉ đọc; đã sửa và chạy lại đạt. Giả lập thời điểm hết hạn trong DB test, quan sát worker hủy payment/đơn và release, sau đó callback MOCK đến muộn chuyển sang `RECONCILIATION_REQUIRED` mà không sinh giao dịch xuất kho. |

Không chạy browser E2E hoặc thiết bị Flutter thật. Chưa kiểm chứng end-to-end việc worker bị giết đúng lúc đang giữ lease hoặc HTTP response mất sau commit; kết quả restart ở đây là **Outbox đang chờ/retry**, không phải bằng chứng cho mọi failure window. Không chạy các suite Identity/Repair riêng; Compose xác nhận các service khởi động và Identity thực sự phát access token trong smoke test.

Xem thêm [Evidence](../RetailCare_SOA_Evidence.md).
