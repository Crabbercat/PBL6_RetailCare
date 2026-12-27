# RetailCare — đối chiếu API Web / Flutter

GET qua gateway localhost:8100, tài khoản test.admin, 24/12/2026. Tiền tố /api/. ID mẫu lấy từ danh sách hoặc fixture. 404 có thể do thiếu bản ghi hoặc endpoint. 403 không chứng minh endpoint bị lỗi. Không lưu nội dung phản hồi.

## Kết quả

- 87 yêu cầu GET trong bảng: 77 HTTP 200, 9 HTTP 404, 1 HTTP 403. Không phải 87 chức năng khác nhau. Ngoài bảng, GET v1/identity/auth/contacts và v1/identity/auth/sessions đều trả 404; GET v1/inventory/warehouses/1 trả 200.
- Web: đăng nhập, tải khách hàng, xem lịch sử đồng bộ đơn 30 thành công. Flutter Web: đăng nhập và mở Administration, thấy danh sách khách hàng. Widget Flutter + gateway thật: POST, GET, PUT, GET, DELETE, GET trên danh mục tạm; xác nhận bản ghi biến mất. Xem [kiểm thử](test/admin_live_test.dart), chỉ chạy khi có RC_TEST_PASSWORD, dùng localhost:8100.
- Chưa thử ghi trên dữ liệu thật như tiền, quyền, đơn hàng hoặc thông báo. Phải dùng tài khoản sở hữu đơn để kiểm tra checkout. Không suy diễn kết quả của thao tác ghi từ GET.
- Backend đang chạy khác với hợp đồng nguồn ở một số đường dẫn. Không thay container hay khởi tạo lại CSDL khi đo.

## Ma trận chức năng và API ghi

Đối chiếu controller Spring và OpenAPI trong bốn dịch vụ; gom các alias của gateway và các thao tác tương đương. “Hai UI” mô tả mã nguồn, không phải kết quả chạy.

| Nhóm | Phương thức và tài nguyên | Web / Flutter |
|---|---|---|
| Identity | POST auth/login, register, logout, refresh, forgot-password, reset-password, request-email-verification, verify-email, request-phone-verification, verify-phone | Hai UI; xác minh không kiểm thử gửi mã thật |
| Phiên | GET auth/contacts, sessions; DELETE sessions/{jti}; POST revoke | Hai UI dùng xóa theo jti; không có nút riêng cho revoke theo token. GET phiên và liên hệ 404 |
| Tài khoản | GET, POST users; GET users/{id} | Danh sách và tạo; không có PUT/DELETE user trong contract |
| Phân quyền | GET, POST roles và permissions; GET, PUT, DELETE theo ID; GET roles/{id}/permissions; PUT, DELETE liên kết permission | Hai UI, cập nhật bằng ID; không kiểm thử đổi quyền thật |
| Thông báo | GET, POST users/{id}/notifications; PATCH notifications/{id}/read; DELETE notifications/{id} | Hai UI, gửi từ Access, đọc và xóa từ tài khoản |
| Catalog | GET, POST admin/{table}; GET, PUT, DELETE admin/{table}/{id} | Hai UI CRUD categories, products, product_variants, product_prices, warehouses, suppliers. Danh sách là nguồn chi tiết; không cần gọi riêng GET theo ID hoặc tables |
| Tồn kho | GET inventory, POST inventory/transactions; GET lịch sử qua admin/inventory_transactions | Hai UI dùng giao dịch; không cho sửa số dư hoặc xóa lịch sử trực tiếp qua các API CRUD cấp thấp |
| Mua hàng | GET, POST procurement/purchase-orders; GET, POST admin/receiving/{id} | Hai UI tạo đơn kèm dòng hàng, gửi duyệt và nhận hàng; đọc nhận hàng 404. Nhà cung cấp dùng admin/suppliers. Không ghi trực tiếp purchase_orders, purchase_order_items |
| Giữ hàng | POST reservations, batch, commit; DELETE theo orderId | Sales điều phối nội bộ; không thêm nút gọi trực tiếp |
| Khách hàng | GET, POST customers; GET, PUT, DELETE customers/{id} | Hai UI CRUD quản trị, tạo và sửa hồ sơ cá nhân |
| Đơn và thanh toán | POST orders, payments; PATCH status theo ID; POST checkout, orders/{id}/cancel | Hai UI. Lịch sử, dòng hàng và thanh toán theo đơn. Không có DELETE |
| Khiếu nại | POST payment-cases, activity, inventory-operations/retry; PATCH approval | Hai UI. Hỗ trợ REQUESTED và dữ liệu PENDING cũ; activity trả 404 với case mẫu |
| Thiết bị | POST product-units; PATCH {serialNumber}/status | Hai UI dùng serial, cần xác nhận kiểm định hoặc thanh lý khi tương ứng |
| Bảo hành | POST warranties; PUT warranties/{id}; PATCH status | Hai UI dùng PUT cho chỉnh sửa gồm trạng thái, không cần nút PATCH riêng |
| Outbox | GET outbox/monitoring và inventory-operations theo đơn hoặc case | Hai UI, không tự động retry theo đơn |
| Directory | GET brands, stores, offers; GET, POST manage/{kind}; POST quote | Hai UI có form tạo, sửa, bật/tắt; cả sáu GET trả 404. Flutter có danh sách thương hiệu dự phòng từ catalog |
| Sửa chữa | POST service-requests; PATCH status; PUT diagnosis, completion; POST decision, payments | Hai UI sử dụng Idempotency-Key; đọc theo repair_id của từng item, không lấy request_id thay thế |
| Hạ tầng | POST payments/webhook/mock, internal/events/test; các route alias, CRUD bảng thô | Không phải chức năng người dùng; không gọi webhook hoặc phát sự kiện thử |

## Mẫu GET thực tế

| Đường dẫn | HTTP | Số phần tử danh sách |
|---|---:|---:|
| identity/auth/sessions | 404 | — |
| v1/identity/users | 200 | 36 |
| v1/identity/users/12 | 200 | — |
| v1/identity/users/12/notifications | 200 | 0 |
| v1/identity/roles | 200 | 21 |
| v1/identity/roles/1 | 200 | — |
| v1/identity/roles/1/permissions | 200 | 17 |
| v1/identity/permissions | 200 | 17 |
| v1/identity/permissions/1 | 200 | — |
| catalog/admin/categories | 200 | 7 |
| catalog/admin/categories/3 | 200 | — |
| catalog/categories | 200 | 7 |
| catalog/categories/3 | 200 | — |
| catalog/admin/products | 200 | 27 |
| catalog/admin/products/30 | 200 | — |
| catalog/products | 200 | 27 |
| catalog/products/30 | 200 | — |
| catalog/admin/product_variants | 200 | 27 |
| catalog/admin/product_variants/900025 | 200 | — |
| catalog/product_variants/900025/current-price | 200 | — |
| catalog/product_variants | 200 | 27 |
| catalog/product_variants/900025 | 200 | — |
| catalog/admin/product_prices | 200 | 27 |
| catalog/admin/product_prices/10 | 200 | — |
| catalog/product_prices | 200 | 27 |
| catalog/product_prices/10 | 200 | — |
| catalog/admin/warehouses | 200 | 2 |
| catalog/admin/warehouses/1 | 200 | — |
| catalog/admin/suppliers | 200 | 3 |
| catalog/admin/suppliers/1 | 200 | — |
| catalog/suppliers | 200 | 3 |
| catalog/suppliers/1 | 200 | — |
| catalog/admin/inventory | 200 | 35 |
| catalog/admin/inventory/32 | 200 | — |
| catalog/admin/inventory_transactions | 200 | 22 |
| catalog/admin/inventory_transactions/17 | 200 | — |
| catalog/admin/purchase_orders | 200 | 3 |
| catalog/admin/purchase_orders/1 | 200 | — |
| catalog/admin/receiving/1 | 404 | — |
| catalog/purchase_orders | 200 | 3 |
| catalog/purchase_orders/1 | 200 | — |
| catalog/admin/purchase_order_items | 200 | 5 |
| catalog/admin/purchase_order_items/6 | 200 | — |
| catalog/purchase_order_items | 200 | 5 |
| catalog/purchase_order_items/6 | 200 | — |
| catalog/admin/tables | 200 | 10 |
| inventory | 200 | 35 |
| inventory/transactions | 200 | 22 |
| v1/inventory/warehouses | 200 | 2 |
| catalog/procurement/suppliers | 200 | 3 |
| catalog/procurement/purchase-orders | 200 | 3 |
| v1/sales/outbox/monitoring | 200 | — |
| v1/sales/directory/brands | 404 | — |
| v1/sales/directory/manage/brands | 404 | — |
| v1/sales/directory/stores | 404 | — |
| v1/sales/directory/manage/stores | 404 | — |
| v1/sales/directory/offers | 404 | — |
| v1/sales/directory/manage/offers | 404 | — |
| v1/sales/customers | 200 | 20 |
| v1/sales/customers/1 | 200 | — |
| v1/sales/customers/1/product-units | 200 | 0 |
| v1/sales/orders | 200 | 15 |
| v1/sales/orders/30 | 200 | — |
| v1/sales/orders/30/items | 200 | 1 |
| v1/sales/order-items/25 | 200 | — |
| v1/sales/orders/30/status-history | 200 | 2 |
| v1/sales/orders/30/payments | 200 | 1 |
| v1/sales/orders/30/inventory-operations | 200 | 2 |
| v1/sales/checkout/30 | 403 | — |
| v1/sales/payment-cases/order/30 | 200 | 0 |
| v1/sales/payments | 200 | 15 |
| v1/sales/payments/25 | 200 | — |
| v1/sales/payment-cases | 200 | 1 |
| v1/sales/payment-cases/1 | 200 | — |
| v1/sales/payment-cases/1/activity | 404 | — |
| v1/sales/payment-cases/1/inventory-operations | 200 | 0 |
| v1/sales/product-units | 200 | 5 |
| v1/sales/product-units/{serialNumber} | 200 | — |
| v1/sales/product-units/{serialNumber}/warranty | 200 | — |
| v1/sales/product-units/by-id/9 | 200 | — |
| v1/sales/warranties | 200 | 5 |
| v1/sales/warranties/9 | 200 | — |
| repair/api/repair-service/v1/service-requests | 200 | 5 |
| repair/api/repair-service/v1/service-requests/9001 | 200 | — |
| repair/api/repair-service/v1/repair-records/7001 | 200 | — |
| repair/api/repair-service/v1/repair-records/7001/history | 200 | 3 |
| repair/api/repair-service/v1/repair-records/7001/payments | 200 | 0 |
