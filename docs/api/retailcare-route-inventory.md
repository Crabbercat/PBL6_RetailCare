# RetailCare — Danh mục API theo mã nguồn (28/12/2026)

Đường dẫn nội bộ, không phải URL client. Gateway chuyển tiếp `/api/{service}/**` và `/api/v1/{service}/**`. Nguồn là mapping controller hoặc hợp đồng interface (Identity ngoài auth, Repair ngoài payment). InventoryApi có hai thao tác đọc tồn và tạo giao dịch theo interface. Không tính actuator, máy chủ mock riêng, wildcard gateway hoặc từng giá trị tham số. Có tính webhook mock và sự kiện thử nghiệm. Không phải kết quả chạy thử. Xem [phân tích chức năng](../requirements/retailcare-gap-audit.md).

## identity-service (32)

| HTTP | Route | Nguồn |
|---|---|---|
| GET | `/auth/contacts` | [ContactVerification.java](../../backend/identity-service/src/main/java/com/retailcare/identity/auth/ContactVerification.java) |
| POST | `/auth/request-phone-verification` | [ContactVerification.java](../../backend/identity-service/src/main/java/com/retailcare/identity/auth/ContactVerification.java) |
| POST | `/auth/verify-phone` | [ContactVerification.java](../../backend/identity-service/src/main/java/com/retailcare/identity/auth/ContactVerification.java) |
| DELETE | `/api/v1/notifications/{notificationId}` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| PATCH | `/api/v1/notifications/{notificationId}/read` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| GET | `/api/v1/permissions` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| POST | `/api/v1/permissions` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| GET | `/api/v1/permissions/{permissionId}` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| PUT | `/api/v1/permissions/{permissionId}` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| DELETE | `/api/v1/permissions/{permissionId}` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| GET | `/api/v1/roles` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| POST | `/api/v1/roles` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| GET | `/api/v1/roles/{roleId}` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| PUT | `/api/v1/roles/{roleId}` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| DELETE | `/api/v1/roles/{roleId}` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| GET | `/api/v1/roles/{roleId}/permissions` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| PUT | `/api/v1/roles/{roleId}/permissions/{permissionId}` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| DELETE | `/api/v1/roles/{roleId}/permissions/{permissionId}` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| GET | `/api/v1/users` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| POST | `/api/v1/users` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| GET | `/api/v1/users/{userId}` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| GET | `/api/v1/users/{userId}/notifications` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| POST | `/api/v1/users/{userId}/notifications` | [api.yaml](../../backend/identity-service/src/main/resources/openapi/api.yaml) |
| POST | `/auth/forgot-password` | [AuthController.java](../../backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java) |
| POST | `/auth/login` | [AuthController.java](../../backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java) |
| POST | `/auth/logout` | [AuthController.java](../../backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java) |
| POST | `/auth/refresh` | [AuthController.java](../../backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java) |
| POST | `/auth/register` | [AuthController.java](../../backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java) |
| POST | `/auth/request-email-verification` | [AuthController.java](../../backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java) |
| POST | `/auth/reset-password` | [AuthController.java](../../backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java) |
| POST | `/auth/revoke` | [AuthController.java](../../backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java) |
| POST | `/auth/verify-email` | [AuthController.java](../../backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java) |

## inventory-service (69)

| HTTP | Route | Nguồn |
|---|---|---|
| POST | `/api/admin/receiving/{id}` | [ReceivingController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ReceivingController.java) |
| GET | `/api/admin/receiving/{id}` | [ReceivingController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ReceivingController.java) |
| GET | `/api/product_variants/lookup` | [CatalogProductController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogProductController.java) |
| POST | `/api/admin/products/with-variants` | [CatalogProductController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogProductController.java) |
| GET | `/api/admin/{table}` | [DatabaseTableController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/DatabaseTableController.java) |
| POST | `/api/admin/{table}` | [DatabaseTableController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/DatabaseTableController.java) |
| GET | `/api/admin/{table}/{id}` | [DatabaseTableController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/DatabaseTableController.java) |
| PUT | `/api/admin/{table}/{id}` | [DatabaseTableController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/DatabaseTableController.java) |
| DELETE | `/api/admin/{table}/{id}` | [DatabaseTableController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/DatabaseTableController.java) |
| GET | `/api/admin/tables` | [DatabaseTableController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/DatabaseTableController.java) |
| GET | `/api/categories` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| POST | `/api/categories` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| GET | `/api/categories/{id}` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| PUT | `/api/categories/{id}` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| DELETE | `/api/categories/{id}` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| POST | `/api/inventory/reservations` | [InventoryReservationController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/InventoryReservationController.java) |
| DELETE | `/api/inventory/reservations/{orderId}` | [InventoryReservationController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/InventoryReservationController.java) |
| POST | `/api/inventory/reservations/{orderId}/commit` | [InventoryReservationController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/InventoryReservationController.java) |
| POST | `/api/inventory/reservations/batch` | [InventoryReservationController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/InventoryReservationController.java) |
| GET | `/api/procurement/purchase-orders` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/procurement/ProcurementController.java) |
| POST | `/api/procurement/purchase-orders` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/procurement/ProcurementController.java) |
| GET | `/api/procurement/suppliers` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/procurement/ProcurementController.java) |
| POST | `/api/procurement/suppliers` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/procurement/ProcurementController.java) |
| GET | `/api/product_prices` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| POST | `/api/product_prices` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| GET | `/api/product_prices/{id}` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| PUT | `/api/product_prices/{id}` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| DELETE | `/api/product_prices/{id}` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| GET | `/api/product_variants` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| POST | `/api/product_variants` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| GET | `/api/product_variants/{id}` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| PUT | `/api/product_variants/{id}` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| DELETE | `/api/product_variants/{id}` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| GET | `/api/product_variants/{id}/current-price` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| GET | `/api/products` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| POST | `/api/products` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| GET | `/api/products/{id}` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| PUT | `/api/products/{id}` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| DELETE | `/api/products/{id}` | [CatalogController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java) |
| GET | `/api/purchase_order_items` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java) |
| POST | `/api/purchase_order_items` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java) |
| GET | `/api/purchase_order_items/{id}` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java) |
| PUT | `/api/purchase_order_items/{id}` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java) |
| DELETE | `/api/purchase_order_items/{id}` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java) |
| GET | `/api/purchase_orders` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java) |
| POST | `/api/purchase_orders` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java) |
| GET | `/api/purchase_orders/{id}` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java) |
| PUT | `/api/purchase_orders/{id}` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java) |
| DELETE | `/api/purchase_orders/{id}` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java) |
| GET | `/api/suppliers` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java) |
| POST | `/api/suppliers` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java) |
| GET | `/api/suppliers/{id}` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java) |
| PUT | `/api/suppliers/{id}` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java) |
| DELETE | `/api/suppliers/{id}` | [ProcurementController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java) |
| GET | `/api/v1/inventory` | [InventoryController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryController.java) |
| POST | `/api/v1/inventory` | [InventoryCrudController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryCrudController.java) |
| GET | `/api/v1/inventory/{inventoryId}` | [InventoryCrudController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryCrudController.java) |
| PUT | `/api/v1/inventory/{inventoryId}` | [InventoryCrudController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryCrudController.java) |
| DELETE | `/api/v1/inventory/{inventoryId}` | [InventoryCrudController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryCrudController.java) |
| POST | `/api/v1/inventory/transactions` | [InventoryController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryController.java) |
| GET | `/api/v1/inventory/transactions` | [TransactionController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/TransactionController.java) |
| GET | `/api/v1/inventory/transactions/{transactionId}` | [TransactionController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/TransactionController.java) |
| PUT | `/api/v1/inventory/transactions/{transactionId}` | [TransactionController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/TransactionController.java) |
| DELETE | `/api/v1/inventory/transactions/{transactionId}` | [TransactionController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/TransactionController.java) |
| GET | `/api/v1/warehouses` | [InventoryResourceController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryResourceController.java) |
| POST | `/api/v1/warehouses` | [InventoryResourceController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryResourceController.java) |
| GET | `/api/v1/warehouses/{id}` | [InventoryResourceController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryResourceController.java) |
| PUT | `/api/v1/warehouses/{id}` | [InventoryResourceController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryResourceController.java) |
| DELETE | `/api/v1/warehouses/{id}` | [InventoryResourceController.java](../../backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryResourceController.java) |

## sales-service (49)

| HTTP | Route | Nguồn |
|---|---|---|
| POST | `/api/payment-cases/{caseId}/activity` | [PaymentCaseController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/PaymentCaseController.java) |
| GET | `/api/payment-cases/{caseId}/activity` | [PaymentCaseController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/PaymentCaseController.java) |
| POST | `/api/directory/manage/{kind}` | [DirectoryController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/DirectoryController.java) |
| GET | `/api/directory/manage/{kind}` | [DirectoryController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/DirectoryController.java) |
| GET | `/api/directory/{kind}` | [DirectoryController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/DirectoryController.java) |
| POST | `/api/directory/quote` | [DirectoryController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/DirectoryController.java) |
| POST | `/api/checkout` | [CheckoutController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/CheckoutController.java) |
| GET | `/api/checkout/{orderId}` | [CheckoutController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/CheckoutController.java) |
| GET | `/api/customers` | [CustomerController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/CustomerController.java) |
| POST | `/api/customers` | [CustomerController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/CustomerController.java) |
| GET | `/api/customers/{customerId}` | [CustomerController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/CustomerController.java) |
| PUT | `/api/customers/{customerId}` | [CustomerController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/CustomerController.java) |
| DELETE | `/api/customers/{customerId}` | [CustomerController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/CustomerController.java) |
| GET | `/api/customers/{customerId}/product-units` | [CustomerController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/CustomerController.java) |
| GET | `/api/order-items/{orderItemId}` | [OrderItemController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/OrderItemController.java) |
| GET | `/api/orders` | [OrderController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java) |
| POST | `/api/orders` | [OrderController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java) |
| GET | `/api/orders/{orderId}` | [OrderController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java) |
| POST | `/api/orders/{orderId}/cancel` | [CheckoutController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/CheckoutController.java) |
| GET | `/api/orders/{orderId}/inventory-operations` | [OrderController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java) |
| GET | `/api/orders/{orderId}/items` | [OrderController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java) |
| GET | `/api/orders/{orderId}/payments` | [OrderController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java) |
| PATCH | `/api/orders/{orderId}/status` | [OrderController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java) |
| GET | `/api/orders/{orderId}/status-history` | [OrderController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java) |
| GET | `/api/outbox/monitoring` | [InventoryOutboxMonitoringController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/InventoryOutboxMonitoringController.java) |
| POST | `/api/payment-cases` | [PaymentCaseController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/PaymentCaseController.java) |
| GET | `/api/payment-cases` | [PaymentCaseController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/PaymentCaseController.java) |
| GET | `/api/payment-cases/{caseId}` | [PaymentCaseController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/PaymentCaseController.java) |
| PATCH | `/api/payment-cases/{caseId}/approval` | [PaymentCaseController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/PaymentCaseController.java) |
| GET | `/api/payment-cases/{caseId}/inventory-operations` | [PaymentCaseController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/PaymentCaseController.java) |
| POST | `/api/payment-cases/{caseId}/inventory-operations/retry` | [PaymentCaseController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/PaymentCaseController.java) |
| GET | `/api/payment-cases/order/{orderId}` | [PaymentCaseController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/PaymentCaseController.java) |
| POST | `/api/payments` | [PaymentController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/PaymentController.java) |
| GET | `/api/payments` | [PaymentController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/PaymentController.java) |
| GET | `/api/payments/{paymentId}` | [PaymentController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/PaymentController.java) |
| PATCH | `/api/payments/{paymentId}/status` | [PaymentController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/PaymentController.java) |
| POST | `/api/payments/webhook/mock` | [PaymentController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/PaymentController.java) |
| POST | `/api/product-units` | [ProductUnitController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/ProductUnitController.java) |
| GET | `/api/product-units` | [ProductUnitController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/ProductUnitController.java) |
| GET | `/api/product-units/{serialNumber}` | [ProductUnitController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/ProductUnitController.java) |
| PATCH | `/api/product-units/{serialNumber}/status` | [ProductUnitController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/ProductUnitController.java) |
| GET | `/api/product-units/{serialNumber}/warranty` | [ProductUnitController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/ProductUnitController.java) |
| GET | `/api/product-units/by-id/{unitId}` | [ProductUnitController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/ProductUnitController.java) |
| POST | `/api/warranties` | [WarrantyController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/WarrantyController.java) |
| GET | `/api/warranties` | [WarrantyController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/WarrantyController.java) |
| GET | `/api/warranties/{warrantyId}` | [WarrantyController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/WarrantyController.java) |
| PUT | `/api/warranties/{warrantyId}` | [WarrantyController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/WarrantyController.java) |
| PATCH | `/api/warranties/{warrantyId}/status` | [WarrantyController.java](../../backend/sales-service/src/main/java/com/example/test_db/controller/WarrantyController.java) |
| POST | `/internal/events/test` | [SalesEventController.java](../../backend/sales-service/src/main/java/com/example/test_db/messaging/SalesEventController.java) |

## service-repair (11)

| HTTP | Route | Nguồn |
|---|---|---|
| GET | `/api/repair-service/v1/repair-records/{repair_id}` | [openapi-v1.yaml](../../backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml) |
| PUT | `/api/repair-service/v1/repair-records/{repair_id}/completion` | [openapi-v1.yaml](../../backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml) |
| POST | `/api/repair-service/v1/repair-records/{repair_id}/decision` | [openapi-v1.yaml](../../backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml) |
| PUT | `/api/repair-service/v1/repair-records/{repair_id}/diagnosis` | [openapi-v1.yaml](../../backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml) |
| GET | `/api/repair-service/v1/repair-records/{repair_id}/history` | [openapi-v1.yaml](../../backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml) |
| PATCH | `/api/repair-service/v1/repair-records/{repair_id}/status` | [openapi-v1.yaml](../../backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml) |
| POST | `/api/repair-service/v1/repair-records/{repairId}/payments` | [RepairPaymentController.java](../../backend/service-repair/src/main/java/com/retailcare/repair/payment/RepairPaymentController.java) |
| GET | `/api/repair-service/v1/repair-records/{repairId}/payments` | [RepairPaymentController.java](../../backend/service-repair/src/main/java/com/retailcare/repair/payment/RepairPaymentController.java) |
| POST | `/api/repair-service/v1/service-requests` | [openapi-v1.yaml](../../backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml) |
| GET | `/api/repair-service/v1/service-requests` | [openapi-v1.yaml](../../backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml) |
| GET | `/api/repair-service/v1/service-requests/{request_id}` | [openapi-v1.yaml](../../backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml) |

## assistant-gateway (8)

Máy chủ riêng, không qua Java Gateway. [Router Go](../../backend/assistant-gateway/internal/gateway/app.go) yêu cầu Bearer JWT cho các route sau. Health check riêng: `GET /healthz`.

| HTTP | Route | Quyền |
|---|---|---|
| GET | `/api/assistant/v1/config` | Đăng nhập |
| GET | `/api/assistant/v1/queue/status` | Đăng nhập |
| PUT | `/api/assistant/v1/consent` | Đăng nhập |
| POST | `/api/assistant/v1/events` | Đăng nhập |
| POST | `/api/assistant/v1/chat` | Đăng nhập |
| GET | `/api/assistant/v1/admin/llm-target` | Admin |
| POST | `/api/assistant/v1/admin/llm-target/check` | Admin |
| PUT | `/api/assistant/v1/admin/llm-target` | Admin |
