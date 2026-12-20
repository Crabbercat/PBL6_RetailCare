# Tính năng frontend và backend chưa triển khai

Ngày rà soát: 2026-10-29

## Phạm vi và cách đánh giá

Danh sách này được đối chiếu từ source code hiện tại, route frontend, API client, controller backend và nội dung README. Một tính năng được xem là **chưa triển khai** khi chưa có UI/API tương ứng; **triển khai một phần** khi đã có màn hình hoặc endpoint nhưng chưa hoàn thành luồng nghiệp vụ end-to-end.

## Tóm tắt

| Khu vực | Chưa triển khai rõ ràng | Triển khai một phần |
|---|---:|---:|
| Frontend web | 9 | 7 |
| Backend/API | 8 | 6 |
| Mobile Flutter | 1 | 0 |

## A. Frontend web

### A1. Chưa triển khai rõ ràng

| ID | Tính năng | Bằng chứng hiện tại | Mức độ |
|---|---|---|---|
| FE-001 | Đăng ký newsletter | Home chỉ hiển thị thông báo “Newsletter subscriptions are not available yet”; không có form submit/API call. | Cao |
| FE-002 | Đánh giá sản phẩm và bình luận | Product detail không có khu vực review/rating và không có API client tương ứng. | Trung bình |
| FE-003 | Khuyến mãi/coupon/voucher | Trang Deals chỉ lọc sản phẩm có giá và trạng thái ACTIVE, chưa có logic promotion, mã giảm giá hoặc tính giảm giá. | Cao |
| FE-004 | Thanh toán trực tuyến | Checkout hỗ trợ COD và chuyển khoản MOCK, có trạng thái payment; chưa có cổng thanh toán thật hoặc redirect của provider. | Cao |
| FE-005 | Gửi yêu cầu hỗ trợ/đổi trả | Trang Support chỉ có nội dung tĩnh, không có form liên hệ, ticket, return request hay API call. | Cao |
| FE-006 | Luồng tạo yêu cầu sửa chữa/bảo hành | Frontend có trang thiết bị/bảo hành để đọc dữ liệu nhưng không có trang/API client cho create service request, chẩn đoán, quyết định khách hàng hoặc lịch sử sửa chữa. | Cao |
| FE-007 | Quản lý người dùng, role và permission trên admin | Không có màn hình/API client quản lý users, roles, permissions hoặc role-permission assignments. | Cao |
| FE-008 | Quản trị người dùng, role và permission trên admin | Admin hiện đã quản lý thêm payments, product units và warranties; phần identity users/roles/permissions vẫn chưa có màn hình. | Cao |
| FE-009 | Luồng mua hàng hoàn chỉnh | Inventory page đã có CRUD cho suppliers, purchase_orders và purchase_order_items; chưa có workflow duyệt đơn, nhận hàng, cập nhật tồn kho và đối soát nhà cung cấp. | Trung bình |

### A2. Triển khai một phần

| ID | Tính năng | Phần đã có | Phần còn thiếu |
|---|---|---|---|
| FE-010 | Quản lý catalog/inventory | Có màn hình đọc và CRUD products, categories, variants, prices, warehouses, suppliers, purchase_orders và purchase_order_items; có ghi stock transaction. | Chưa có validation nghiệp vụ nâng cao, bulk import/export và workflow mua hàng/nhập kho hoàn chỉnh. |
| FE-011 | Đặt hàng | Checkout nhiều dòng do Sales điều phối, có theo dõi, hủy đơn đủ điều kiện và cập nhật tồn kho. | Chưa có provider thật hoặc hoàn tiền tự động. |
| FE-012 | Quản lý trạng thái đơn hàng | Admin có thể cập nhật status order. | Chưa có màn hình chi tiết order, order items, payment status, shipment/return và audit history. |
| FE-013 | Đăng nhập/đăng ký | Có login/register và route bảo vệ. | Chưa có session/token refresh, logout phía server, quên/đổi mật khẩu, xác thực email và phân quyền theo role ở UI/API request. |
| FE-014 | Hồ sơ khách hàng | Có xem/sửa profile và lịch sử order. | Chưa có tạo customer profile tự động khi đăng ký, địa chỉ giao hàng nhiều cấp, đổi email/số điện thoại có xác minh. |
| FE-015 | Thông báo | Có list, mark read và delete notification. | Chưa có realtime/push notification, tạo notification từ các nghiệp vụ order/repair/payment và phân trang. |
| FE-016 | Danh mục thương hiệu/deals/điểm bán | Có các trang đọc dữ liệu hoặc nội dung tĩnh. | Deals chưa dùng promotion thật; Retail locations chưa lấy từ backend, chưa có giờ mở cửa, bản đồ và thông tin cửa hàng động. |

## B. Backend/API

### B1. Chưa triển khai rõ ràng

| ID | Tính năng backend | Bằng chứng hiện tại | Mức độ |
|---|---|---|---|
| BE-001 | API newsletter subscription | README xác nhận promotions, reviews và newsletter subscriptions chưa có backend API. | Trung bình |
| BE-002 | API product reviews/ratings | Chưa có controller, entity, repository hoặc OpenAPI contract cho review/rating. | Trung bình |
| BE-003 | API promotion/coupon/voucher | Chưa có domain service/controller/schema cho promotion, coupon hoặc discount rule. | Cao |
| BE-004 | Quy trình thanh toán hoàn chỉnh | Sales có endpoint Payment create/get/status nhưng chưa thấy frontend tích hợp hoặc webhook/provider/payment transaction workflow. | Cao |
| BE-005 | Return/refund/cancel order | Order controller có create/list/detail/status nhưng chưa có endpoint riêng cho cancel, return, refund hoặc dispute. | Cao |
| BE-006 | Repair request API qua gateway/frontend contract hoàn chỉnh | Repair service có create/list/get request và các thao tác repair record, nhưng frontend chưa có API client và gateway chưa chứng minh contract end-to-end đã tích hợp với UI. | Cao |
| BE-007 | Identity session và password recovery | Auth hiện có register/login trả user information; chưa có refresh token/session revoke, forgot password, reset password, email verification hoặc MFA. | Cao |
| BE-008 | Notification event integration | Notification CRUD có trong identity contract/service, nhưng chưa có bằng chứng các service sales/repair/payment phát event và tạo notification tự động. | Trung bình |

### B2. Triển khai một phần hoặc thiếu nghiệp vụ hoàn chỉnh

| ID | Tính năng backend | Phần đã có | Phần còn thiếu |
|---|---|---|---|
| BE-009 | Catalog/inventory management | Inventory service có generic GET/POST/PUT/DELETE cho bảng catalog và endpoint inventory transaction. | Chưa thấy validation/nghiệp vụ riêng cho sản phẩm, variant, price, supplier, purchase order; generic table API cần hardening quyền truy cập và quy tắc domain. |
| BE-010 | Sales order | Có customer CRUD, order create/list/detail/status và order item detail. | Chưa có order update toàn diện, delete/cancel, stock reservation/rollback, shipping/return và transaction orchestration với Inventory. |
| BE-011 | Payment | Có idempotency, webhook MOCK và cờ yêu cầu đối soát khi đã nhận tiền nhưng không thể chốt tồn. | Chưa có cổng thanh toán thật, đối soát tự động với provider hoặc hoàn tiền tự động. |
| BE-012 | Product unit/warranty | Có create/list/detail/status cho product unit và CRUD/status cho warranty. | Chưa có nghiệp vụ tự động sinh unit/warranty từ order đã thanh toán, tra cứu theo serial công khai và quy trình claim warranty. |
| BE-013 | Repair domain | Có service request, repair record, diagnosis, customer decision, completion và history. | Chưa có tích hợp Sales/Identity/Notification/Payment, phân quyền rõ theo customer/staff/admin và luồng phí sửa chữa end-to-end. |
| BE-014 | Authorization | Identity có user/role/permission/role-permission domain và frontend có ProtectedRoute. | Gateway/frontend chưa gửi hoặc kiểm tra access token; ProtectedRoute hiện chỉ kiểm tra user trong local context, chưa phải authorization server enforcement. |

## C. Mobile Flutter

| ID | Tính năng | Bằng chứng hiện tại | Mức độ |
|---|---|---|---|
| MOB-001 | Ứng dụng mobile RetailCare | App mobile đã có mã nguồn nền tảng trong `mobile/flutter/lib/`; cần tiếp tục hoàn thiện và kiểm thử các flow nghiệp vụ còn thiếu. | Cao |

## D. Ưu tiên đề xuất

1. **P0 – Luồng mua hàng:** payment thật, order cancel/return/refund, stock reservation và đồng bộ order-payment-inventory.
2. **P0 – Luồng sửa chữa:** frontend tạo/tracking repair request, backend tích hợp notification và payment repair.
3. **P1 – Quản trị:** CRUD catalog/inventory/purchase order, quản lý payment/warranty/product unit, authorization thực sự ở gateway.
4. **P1 – Tài khoản:** password recovery, session/token lifecycle, customer profile provisioning và xác minh thông tin.
5. **P2 – Tăng trưởng:** promotion/coupon, review/rating, newsletter và retail location động.
6. **P2 – Mobile:** triển khai các luồng login, catalog, order, warranty/repair sau khi API contract ổn định.

## E. Lưu ý

- Đây là danh sách tính năng chưa có hoặc chưa hoàn chỉnh trong code hiện tại, không phải danh sách lỗi runtime.
- Payment, product-unit và warranty backend đã có endpoint; chúng được đánh dấu “một phần” vì frontend và quy trình nghiệp vụ end-to-end chưa triển khai.
- Inventory backend đã có generic CRUD; phần frontend vẫn chưa cung cấp thao tác CRUD tương ứng nên được đánh dấu “một phần”, không phải hoàn toàn thiếu backend.

