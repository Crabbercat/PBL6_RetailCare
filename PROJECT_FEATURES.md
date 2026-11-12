# RetailCare — Mô tả dự án theo feature

> Tài liệu được tổng hợp từ source code, route frontend, API client, controller backend, OpenAPI contract và tài liệu vận hành trong repository. Trạng thái feature phản ánh những gì đang có trong mã nguồn tại thời điểm rà soát **11/11/2026**.

## 1. Tổng quan

RetailCare là nền tảng quản lý bán lẻ điện tử và dịch vụ hậu mãi. Hệ thống tập trung vào các nhóm nghiệp vụ:

- Khách hàng duyệt catalog, tìm kiếm sản phẩm, thêm vào giỏ và tạo đơn hàng.
- Nhân viên/quản trị viên quản lý khách hàng, đơn hàng, thanh toán, thiết bị đã bán và bảo hành.
- Nhân viên vận hành quản lý sản phẩm, danh mục, biến thể, giá, kho, nhà cung cấp, đơn mua hàng và giao dịch tồn kho.
- Khách hàng gửi yêu cầu sửa chữa/bảo hành, theo dõi tiến độ và thanh toán chi phí sửa chữa.
- Hệ thống quản lý tài khoản, access/refresh token, role, permission và thông báo.

Kiến trúc hiện tại là domain-oriented SOA:

| Thành phần | Vai trò | Công nghệ/trạng thái |
|---|---|---|
| Web frontend | Giao diện mua hàng, tài khoản và quản trị | React + TypeScript + Vite |
| Identity Service | Đăng ký, đăng nhập, token, user/role/permission, notification | Java 21 + Spring Boot |
| Inventory Service | Catalog, tồn kho, reservation, procurement | Java 21 + Spring Boot |
| Sales Service | Customer, order, payment, product unit, warranty | Java 21 + Spring Boot |
| Repair Service | Service request, repair record, diagnosis, decision, completion, repair payment | Java 21 + Spring Boot |
| API Gateway | Proxy các service và kiểm tra route/authentication | Java 21 + Spring Boot |
| Mobile | Ứng dụng di động dự kiến | Flutter/Dart, hiện là scaffold |
| Hạ tầng | PostgreSQL, Nginx, Docker Compose | Docker |

Các cổng local được tài liệu hóa: Nginx `8080`, Gateway `8081`, Identity `8082`, Inventory `8083`, Sales `8084`, Repair `8085`.

## 2. Actor và quyền sử dụng

| Actor | Mục tiêu chính | Phạm vi feature |
|---|---|---|
| Khách vãng lai | Xem sản phẩm và thông tin cửa hàng | Home, shop, category, brand, deals, product detail, support |
| Khách hàng đã đăng nhập | Mua hàng, quản lý hồ sơ, thiết bị, bảo hành, sửa chữa | Auth, cart, checkout, profile, orders, assets, repair, notifications |
| Nhân viên vận hành | Xử lý bán hàng và dữ liệu nghiệp vụ | Customer, order, payment, product unit, warranty |
| Quản trị viên | Quản lý hệ thống và danh mục/kho | Admin sales, catalog, inventory, procurement, authorization |
| Kỹ thuật viên | Chẩn đoán và xử lý yêu cầu sửa chữa | Repair record, diagnosis, status, completion |
| Hệ thống dịch vụ | Đồng bộ tồn kho, trạng thái, thông báo | Reservation, payment webhook, notification integration |

## 3. Bản đồ feature tổng quát

| Mã | Feature | Người dùng | Trạng thái |
|---|---|---|---|
| F-01 | Trang chủ và điều hướng cửa hàng | Mọi người | Đã có |
| F-02 | Catalog, danh mục, thương hiệu, tìm kiếm | Khách vãng lai/khách hàng | Đã có một phần |
| F-03 | Chi tiết sản phẩm và kiểm tra khả năng mua | Khách vãng lai/khách hàng | Đã có |
| F-04 | Giỏ hàng | Khách hàng | Đã có |
| F-05 | Checkout và tạo đơn hàng | Khách hàng | Đã có, cần hoàn thiện nghiệp vụ |
| F-06 | Đăng ký, đăng nhập và phiên làm việc | Khách hàng/quản trị viên | Đã có |
| F-07 | Hồ sơ và lịch sử đơn hàng | Khách hàng | Đã có |
| F-08 | Chi tiết đơn hàng, thanh toán và audit history | Khách hàng/nhân viên | Đã có |
| F-09 | Thiết bị đã bán và bảo hành | Khách hàng/nhân viên | Đã có một phần |
| F-10 | Yêu cầu sửa chữa và bảo hành | Khách hàng/kỹ thuật viên | Backend + frontend cơ bản đã có |
| F-11 | Thông báo người dùng | Khách hàng | CRUD đã có |
| F-12 | Quản trị bán hàng | Quản trị viên/nhân viên | Đã có |
| F-13 | Quản trị catalog và tồn kho | Quản trị viên | Đã có một phần |
| F-14 | Procurement và nhà cung cấp | Quản trị viên | API/UI cơ bản đã có |
| F-15 | Reservation tồn kho | Sales/Inventory | Backend đã có |
| F-16 | Hoàn trả, refund, dispute | Quản trị viên/khách hàng | Backend đã có theo TODO, UI chưa đầy đủ |
| F-17 | Promotions, review, newsletter | Khách hàng/marketing | Chưa có backend đầy đủ |
| F-18 | Ứng dụng mobile | Khách hàng/nhân viên | Scaffold |

## 4. Mô tả chi tiết theo feature

### F-01 — Trang chủ và điều hướng cửa hàng

**Mục đích:** Cung cấp điểm vào cho người dùng, giới thiệu RetailCare và dẫn tới các khu vực mua sắm, hỗ trợ và tài khoản.

**Luồng chính:** Người dùng mở `/` → xem nội dung giới thiệu/banner → chọn Shop, Categories, Brands, Deals, Retail hoặc Support.

**Phạm vi hiện có:** Header, footer, auto slider, các route landing page và layout dùng chung. Nội dung promotion/newsletter hiện chủ yếu là thông tin tĩnh.

**Yêu cầu:**

- `REQ-001`: Hệ thống phải hiển thị điều hướng tới các khu vực chính của cửa hàng.
- `REQ-002`: Hệ thống phải hiển thị trạng thái lỗi hoặc nội dung thay thế khi dữ liệu động không tải được.

### F-02 — Catalog, danh mục, thương hiệu và tìm kiếm

**Mục đích:** Cho phép người dùng duyệt danh sách sản phẩm từ Inventory Service.

**Luồng chính:** Người dùng mở `/shop` → chọn danh mục hoặc thương hiệu → nhập từ khóa → xem danh sách sản phẩm phù hợp.

**Dữ liệu hiển thị:** Tên, ảnh, thương hiệu, danh mục, SKU, biến thể, thông số, giá, trạng thái và số lượng tồn.

**API liên quan:** `GET /categories`, `GET /products`, `GET /product_variants`, `GET /product_prices` và dữ liệu inventory.

**Yêu cầu:**

- `REQ-003`: Hệ thống phải lọc sản phẩm theo `category_id` và thương hiệu.
- `REQ-004`: Hệ thống phải tìm kiếm theo tên sản phẩm, thương hiệu hoặc SKU.
- `REQ-005`: Sản phẩm hết hàng phải được nhận diện rõ và không được cho thêm vào giỏ.
- `REQ-006`: Khi không có kết quả, hệ thống phải hiển thị trạng thái rỗng phù hợp với bộ lọc.

### F-03 — Chi tiết sản phẩm và khả năng mua

**Mục đích:** Cung cấp đủ thông tin để khách hàng quyết định mua.

**Luồng chính:** Người dùng chọn một sản phẩm → mở `/products/:id` → xem mô tả, thông số, biến thể, giá và tồn kho → thêm vào giỏ nếu đủ điều kiện.

**Yêu cầu:**

- `REQ-007`: Hệ thống phải hiển thị thông tin sản phẩm và trạng thái tồn kho.
- `REQ-008`: Nút mua phải bị vô hiệu hóa khi thiếu biến thể, thiếu giá hoặc số lượng tồn bằng 0.
- `REQ-009`: Khi thêm thành công, hệ thống phải lưu đúng biến thể và chuyển người dùng tới giỏ hàng.

### F-04 — Giỏ hàng

**Mục đích:** Cho phép khách hàng kiểm tra và điều chỉnh sản phẩm trước khi đặt.

**Luồng chính:** Khách hàng thêm sản phẩm → mở `/cart` → thay đổi số lượng hoặc xóa sản phẩm → xem tổng tiền → chuyển sang checkout.

**Yêu cầu:**

- `REQ-010`: Giỏ hàng phải nhóm sản phẩm theo `variant_id`.
- `REQ-011`: Số lượng phải nằm trong khoảng từ 1 tới tồn kho hiện tại của biến thể.
- `REQ-012`: Tổng tiền phải được tính lại sau mỗi thay đổi số lượng hoặc xóa dòng hàng.
- `REQ-013`: Giỏ rỗng phải có liên kết quay lại trang shop.

### F-05 — Checkout và tạo đơn hàng

**Mục đích:** Chuyển giỏ hàng thành order và ghi nhận payment.

**Luồng hiện có:** Khách hàng đăng nhập → kiểm tra customer profile → chọn COD hoặc bank transfer mock → tạo order → tạo payment → cập nhật payment thành `SUCCESS` trong môi trường phát triển → xóa giỏ → mở chi tiết order.

**Điểm cần lưu ý:** Đây là luồng mock/development. Việc tích hợp payment provider thực tế, webhook và reconciliation cần được hoàn thiện trước production.

**Yêu cầu:**

- `REQ-014`: Checkout phải yêu cầu đăng nhập và customer profile hợp lệ.
- `REQ-015`: Hệ thống phải tạo order từ các dòng hàng gồm variant, quantity và unit price.
- `REQ-016`: Tổng order phải được tính ở backend, không tin tuyệt đối vào tổng do client gửi.
- `REQ-017`: Hệ thống phải liên kết payment với order và lưu phương thức thanh toán.
- `REQ-018`: Khi tạo order/payment thất bại, hệ thống phải giữ thông báo lỗi và không xóa giỏ hàng.
- `REQ-019`: Khi thanh toán thất bại hoặc order bị hủy, reservation tồn kho phải được release.

### F-06 — Đăng ký, đăng nhập và phiên làm việc

**Mục đích:** Xác thực người dùng và bảo vệ các chức năng yêu cầu tài khoản.

**Luồng chính:** Người dùng đăng ký tại `/auth/register` hoặc đăng nhập tại `/auth/login` → nhận session → truy cập route được bảo vệ → logout để kết thúc phiên.

**API liên quan:** `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/revoke`, password recovery và email verification.

**Yêu cầu:**

- `REQ-020`: Hệ thống phải kiểm tra thông tin đăng nhập và trả lỗi dễ hiểu khi thất bại.
- `REQ-021`: Frontend phải gửi Bearer access token cho request cần xác thực.
- `REQ-022`: Khi nhận `401`, client phải thử refresh token một lần rồi mới báo lỗi phiên.
- `REQ-023`: Logout phải xóa session phía client và gửi yêu cầu kết thúc/revoke session phía server.
- `REQ-024`: Route admin phải kiểm tra role admin, không chỉ kiểm tra việc có user trong local context.

### F-07 — Hồ sơ và lịch sử đơn hàng

**Mục đích:** Cho khách hàng tự quản lý thông tin liên hệ và xem các đơn đã mua.

**Luồng chính:** Khách hàng mở `/profile` → cập nhật họ tên, số điện thoại, địa chỉ, email → chuyển tab Orders → chọn một đơn.

**Yêu cầu:**

- `REQ-025`: Hệ thống phải tải đúng customer profile theo `userId`.
- `REQ-026`: Khách hàng phải có thể cập nhật các thông tin liên hệ được phép.
- `REQ-027`: Danh sách order phải chỉ hiển thị các đơn gắn với customer hiện tại.
- `REQ-028`: Mỗi order phải hiển thị mã đơn, thời gian, trạng thái và tổng tiền.

### F-08 — Chi tiết đơn hàng, thanh toán và lịch sử trạng thái

**Mục đích:** Minh bạch tình trạng xử lý đơn sau khi đặt.

**Luồng chính:** Khách hàng mở `/orders/:orderId` → xem thông tin order → xem payment → xem timeline trạng thái.

**API liên quan:** `GET /orders/:id`, `/orders/:id/items`, `/orders/:id/payments`, `/orders/:id/status-history`.

**Yêu cầu:**

- `REQ-029`: Hệ thống phải hiển thị trạng thái hiện tại và tổng giá trị order.
- `REQ-030`: Hệ thống phải hiển thị các payment transaction và trạng thái tương ứng.
- `REQ-031`: Hệ thống phải hiển thị lịch sử thay đổi trạng thái theo thứ tự thời gian.
- `REQ-032`: Chỉ người dùng có quyền đối với order hoặc nhân viên được phân quyền mới được xem chi tiết.

### F-09 — Thiết bị đã bán và bảo hành

**Mục đích:** Cho khách hàng tra cứu thiết bị đã mua và thời hạn bảo hành.

**Luồng chính:** Khách hàng mở `/assets` → xem serial number, trạng thái thiết bị, order item → xem loại, thời gian và trạng thái warranty.

**API liên quan:** `/product-units`, `/warranties`, và các API tra cứu warranty theo serial.

**Yêu cầu:**

- `REQ-033`: Hệ thống phải chỉ hiển thị product unit thuộc customer hiện tại.
- `REQ-034`: Mỗi thiết bị phải hiển thị serial number và trạng thái.
- `REQ-035`: Warranty phải hiển thị loại, ngày bắt đầu, ngày kết thúc và trạng thái.
- `REQ-036`: Hệ thống phải hỗ trợ kiểm tra warranty theo serial cho nghiệp vụ hậu mãi.

### F-10 — Yêu cầu sửa chữa và bảo hành

**Mục đích:** Tiếp nhận và xử lý yêu cầu sửa chữa thiết bị.

**Luồng khách hàng:** Khách hàng mở `/repair` → nhập variant/device, tình trạng và mô tả → gửi request → xem các request đã gửi.

**Luồng kỹ thuật viên:** Tiếp nhận request → tạo/đọc repair record → ghi diagnosis và chi phí → chờ khách hàng approve/reject → cập nhật trạng thái → ghi kết quả hoàn tất.

**API liên quan:** `/service-requests`, `/repair-records`, `/diagnosis`, `/decision`, `/completion`, `/history` và repair payments.

**Yêu cầu:**

- `REQ-037`: Khách hàng phải đăng nhập và được liên kết với customer profile trước khi tạo request.
- `REQ-038`: Request phải lưu người tạo, customer, thiết bị, tình trạng và mô tả.
- `REQ-039`: Hệ thống phải kiểm tra ownership của customer và quyền của technician khi đọc/cập nhật repair record.
- `REQ-040`: Kỹ thuật viên phải ghi được diagnosis, loại xử lý `WARRANTY` hoặc `REPAIR` và chi phí.
- `REQ-041`: Khách hàng phải có thể approve hoặc reject báo giá sửa chữa.
- `REQ-042`: Hệ thống phải lưu lịch sử chuyển trạng thái và phát thông báo khi trạng thái thay đổi.
- `REQ-043`: Payment sửa chữa phải có idempotency và không được vượt quá chi phí đã chẩn đoán.

### F-11 — Thông báo người dùng

**Mục đích:** Cho người dùng xem và quản lý các thông báo nghiệp vụ.

**Luồng chính:** Người dùng mở `/notifications` → xem thông báo mới/cũ → mark as read hoặc delete.

**API liên quan:** `GET /v1/users/:userId/notifications`, `PATCH /v1/notifications/:id/read`, `DELETE /v1/notifications/:id`.

**Yêu cầu:**

- `REQ-044`: Người dùng chỉ được xem thông báo của chính mình, trừ actor quản trị được cấp quyền.
- `REQ-045`: Người dùng phải có thể đánh dấu notification đã đọc.
- `REQ-046`: Người dùng phải có thể xóa notification khỏi danh sách của mình.
- `REQ-047`: Sales, payment và repair nên phát notification tự động khi có sự kiện nghiệp vụ quan trọng.

### F-12 — Quản trị bán hàng

**Mục đích:** Cho nhân viên/quản trị viên quản lý các bản ghi bán hàng.

**Phạm vi UI:** Customer, order, payment, product unit và warranty; hỗ trợ list, search, create/update/delete tùy collection, cùng cập nhật trạng thái order.

**Yêu cầu:**

- `REQ-048`: Admin phải có thể tìm kiếm và xem danh sách bản ghi bán hàng.
- `REQ-049`: Admin phải có thể tạo/cập nhật customer theo validation nghiệp vụ.
- `REQ-050`: Admin phải có thể tạo order có ít nhất một line item và xem tổng do backend tính.
- `REQ-051`: Admin phải có thể theo dõi payment, product unit và warranty.
- `REQ-052`: Các thao tác quản trị phải được kiểm tra role/permission và ghi nhận lỗi rõ ràng.

### F-13 — Quản trị catalog và tồn kho

**Mục đích:** Duy trì dữ liệu sản phẩm và số lượng hàng.

**Phạm vi:** Categories, products, product variants, product prices, warehouses, inventory, inventory transactions.

**Luồng chính:** Admin chọn bảng → xem/search dữ liệu → thêm/sửa/xóa bản ghi được phép → ghi stock transaction `IN` hoặc `OUT`.

**Yêu cầu:**

- `REQ-053`: Admin phải quản lý được dữ liệu catalog theo các entity riêng, không phụ thuộc vào tên cột tùy ý từ client.
- `REQ-054`: Product variant phải gắn với product và có SKU/thông tin cần thiết theo validation.
- `REQ-055`: Giá và số lượng phải được kiểm tra là số hợp lệ, không âm trong các trường hợp nghiệp vụ.
- `REQ-056`: Stock transaction phải xác định warehouse, variant, quantity và loại giao dịch.
- `REQ-057`: Hệ thống phải ngăn stock out làm tồn kho âm.

### F-14 — Procurement và nhà cung cấp

**Mục đích:** Quản lý nguồn cung và đơn mua hàng.

**Phạm vi:** Supplier, purchase order và purchase order item.

**Yêu cầu:**

- `REQ-058`: Admin phải tạo và xem được supplier.
- `REQ-059`: Purchase order phải gắn với supplier và có các item hợp lệ.
- `REQ-060`: Tổng tiền purchase order phải được tính ở backend từ các item.
- `REQ-061`: Quy trình production cần bổ sung trạng thái duyệt, nhận hàng và cập nhật tồn kho từ purchase order.

### F-15 — Reservation tồn kho

**Mục đích:** Giữ hàng trong thời gian xử lý order và tránh bán vượt tồn.

**Luồng:** Order được xác nhận → reserve trong thời hạn → payment thành công thì commit → hủy/thất bại thì release.

**API nội bộ:** `POST /api/inventory/reservations`, `POST /{orderId}/commit`, `DELETE /{orderId}`.

**Yêu cầu:**

- `REQ-062`: Hệ thống phải kiểm tra variant và quantity trước khi reserve.
- `REQ-063`: Reservation phải có thời hạn và được định danh theo order.
- `REQ-064`: Payment thành công chỉ được chuyển reservation sang committed một lần.
- `REQ-065`: Release/commit phải idempotent và không tạo thay đổi tồn kho lặp.

### F-16 — Hủy đơn, hoàn trả, refund và dispute

**Mục đích:** Xử lý vòng đời sau bán hàng ngoài trạng thái hoàn tất.

**Trạng thái hiện tại:** TODO của repository ghi nhận backend đã có return/refund/dispute với admin approval, audit history và restock; frontend chưa có màn hình end-to-end tương ứng.

**Yêu cầu:**

- `REQ-066`: Khách hàng hoặc nhân viên được cấp quyền phải tạo được yêu cầu hủy/return/refund theo điều kiện nghiệp vụ.
- `REQ-067`: Refund/return phải qua trạng thái phê duyệt phù hợp.
- `REQ-068`: Hàng hoàn được duyệt phải cập nhật restock đúng một lần.
- `REQ-069`: Hệ thống phải lưu audit history cho các quyết định và thay đổi trạng thái.

### F-17 — Promotions, review, newsletter và nội dung marketing

**Mục đích dự kiến:** Tăng khả năng chuyển đổi và tương tác sau mua.

**Trạng thái:** Chưa có đầy đủ backend API và UI nghiệp vụ cho newsletter subscription, review/rating, coupon/voucher và promotion rule. Trang Deals hiện chủ yếu lọc/sắp xếp sản phẩm có giá hoặc trạng thái.

**Yêu cầu tương lai:**

- `REQ-070`: Khách hàng phải gửi được newsletter subscription và có cơ chế chống đăng ký trùng.
- `REQ-071`: Khách hàng đã mua phải đánh giá và nhận xét được sản phẩm theo chính sách.
- `REQ-072`: Hệ thống phải áp dụng coupon/promotion với thời hạn, điều kiện và giới hạn sử dụng.
- `REQ-073`: Giá sau khuyến mãi phải được giải thích minh bạch trong catalog và checkout.

### F-18 — Ứng dụng mobile

**Mục đích dự kiến:** Cung cấp trải nghiệm RetailCare trên mobile.

**Trạng thái:** `mobile/flutter/lib/main.dart` hiện mới render scaffold. Chưa có bằng chứng về login, catalog, cart, order, warranty hoặc repair flow trên mobile.

**Yêu cầu tương lai:**

- `REQ-074`: Mobile phải đăng nhập được bằng cùng Identity API.
- `REQ-075`: Mobile phải duyệt catalog và xem chi tiết sản phẩm.
- `REQ-076`: Mobile phải xem order, warranty, notification và repair status.
- `REQ-077`: Mobile phải xử lý lỗi mạng, loading và session hết hạn nhất quán với web.

## 5. Luồng nghiệp vụ end-to-end

### 5.1 Mua hàng

```text
Browse catalog
  → Xem product detail
  → Add to cart
  → Đăng nhập / xác định customer
  → Create order
  → Reserve inventory
  → Create payment
  → Payment success
  → Commit inventory
  → Hoàn tất order
  → Tạo/tra cứu product unit và warranty
```

Nếu payment thất bại hoặc order bị hủy, reservation phải được release. Shipping state hiện không thuộc phạm vi trạng thái chính theo TODO của repository.

### 5.2 Sửa chữa

```text
Customer tạo service request
  → Nhân viên tiếp nhận
  → Tạo repair record
  → Diagnosis + quote
  → Customer approve/reject
  → Repair payment nếu cần
  → Technician xử lý
  → Completion
  → Cập nhật history + notification
```

### 5.3 Nhập hàng

```text
Tạo supplier
  → Tạo purchase order
  → Thêm purchase order items
  → Duyệt/nhận hàng (cần hoàn thiện UI workflow)
  → Stock IN
  → Catalog hiển thị quantity mới
```

## 6. Entity và dữ liệu chính

| Entity | Mô tả | Domain |
|---|---|---|
| User | Tài khoản đăng nhập | Identity |
| Role / Permission | Phân quyền người dùng | Identity |
| Notification | Thông báo theo user | Identity |
| Customer | Hồ sơ khách hàng liên kết user | Sales |
| Category / Product / Variant | Cấu trúc catalog | Inventory |
| Product price | Giá theo variant và thời gian | Inventory |
| Warehouse / Inventory transaction | Kho và biến động tồn | Inventory |
| Supplier / Purchase order / Item | Mua hàng và nguồn cung | Inventory |
| Order / Order item | Đơn bán và dòng hàng | Sales |
| Payment | Giao dịch thanh toán order | Sales |
| Product unit | Thiết bị/serial đã bán | Sales |
| Warranty | Bảo hành của product unit | Sales |
| Service request | Yêu cầu sửa chữa ban đầu | Repair |
| Repair record / History | Hồ sơ xử lý và lịch sử sửa chữa | Repair |
| Repair payment | Thanh toán chi phí sửa chữa | Repair |
| Reservation | Giữ tồn kho tạm thời theo order | Inventory/Sales |

## 7. API và tích hợp chính

- Frontend gọi các base URL riêng cho Sales, Inventory/Catalog, Identity và Repair trong môi trường local.
- API Gateway cung cấp namespace proxy `/api/{service}/**`; production nên dùng Gateway hoặc reverse proxy thay vì cho frontend gọi trực tiếp từng service.
- OpenAPI contract nằm trong [`docs/api/openapi/`](./docs/api/openapi/), cùng các contract nội bộ của Inventory và Repair.
- Identity hỗ trợ access/refresh token, refresh rotation, logout, revoke, password recovery và email verification theo TODO hiện tại; MFA còn phụ thuộc kênh OTP/email provider.
- Payment order hiện dùng mock/development flow ở frontend; repair payment có idempotency và mock payment workflow.
- Inventory reservation là tích hợp giữa Sales và Inventory, cần bảo đảm idempotency, rollback và timeout.

## 8. Trạng thái hoàn thiện và khoảng trống

### Đã có nền tảng

- Web storefront, catalog, product detail, cart và checkout cơ bản.
- Identity service và frontend auth flow.
- Sales CRUD cơ bản, order/payment/product unit/warranty API.
- Inventory catalog, stock transaction, supplier và purchase order API/UI cơ bản.
- Repair service với request, record, diagnosis, decision, completion, history và payment.
- Docker Compose, Nginx, PostgreSQL, OpenAPI và các script test/build.

### Cần hoàn thiện trước production

- Payment provider thực tế, webhook signature verification, reconciliation và refund.
- UI đầy đủ cho cancel/return/refund/dispute, repair staff workflow và procurement workflow.
- Authorization enforcement nhất quán ở Gateway và từng service.
- Tự động tạo customer profile, xác minh email/số điện thoại và hoàn thiện password recovery UI.
- Event-driven notification từ order/payment/repair.
- Promotion/coupon, review/rating và newsletter.
- Mobile application thực tế.
- Test end-to-end toàn stack và chuẩn hóa các tài liệu có trạng thái cũ.

## 9. Tiêu chí nghiệm thu tổng quát

- Người dùng có thể từ catalog tới tạo một order hợp lệ mà không mất dữ liệu giỏ hàng khi có lỗi.
- Không thể tạo order cho variant hết hàng hoặc làm tồn kho âm.
- Mọi request yêu cầu tài khoản đều từ chối user chưa xác thực; route admin từ chối user không có role phù hợp.
- Khách hàng chỉ xem được profile, order, device, warranty, repair request và notification của mình.
- Mỗi thay đổi trạng thái order/repair/payment quan trọng có lịch sử hoặc audit tương ứng.
- Các thao tác payment, reservation và repair payment có idempotency để retry không tạo giao dịch trùng.
- Các API chính có OpenAPI contract và phản hồi lỗi nhất quán.
- Các feature được đánh dấu “đã có” phải có ít nhất một test unit/integration hoặc smoke test tương ứng trước khi release.

## 10. Tài liệu và mã nguồn tham chiếu

- Kiến trúc và setup tổng quan: [`README.md`](./README.md)
- Công việc và trạng thái backend: [`TODO.md`](./TODO.md)
- Danh sách khoảng trống cũ cần đối chiếu: [`docs/requirements/unimplemented-features.md`](./docs/requirements/unimplemented-features.md)
- Route frontend: [`frontend/web/src/App.tsx`](./frontend/web/src/App.tsx)
- API client frontend: [`frontend/web/src/api/`](./frontend/web/src/api/)
- API contract: [`docs/api/openapi/`](./docs/api/openapi/)
- Database documentation: [`docs/database/`](./docs/database/)
- Test strategy: [`docs/testing/README.md`](./docs/testing/README.md)

