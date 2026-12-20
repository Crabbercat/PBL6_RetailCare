# RetailCare — bằng chứng cho buổi bảo vệ SOA

**Bản cập nhật Checkout:** Xem [báo cáo Checkout SOA](docs/RETAILCARE_CHECKOUT_SOA_IMPROVEMENT.md) cho luồng hiện tại và kết quả riêng của đợt này. Các số liệu kiểm thử cũ trong tài liệu là mốc lịch sử, không cộng dồn với lần chạy mới.

**Chốt phân tích ban đầu:** 18/12/2026, giờ Việt Nam. Nhánh `feature/service-integration`, commit `1c2438d`; kết quả mô tả working tree, không chỉ HEAD. Mobile có thay đổi chưa commit ở `mobile/flutter/lib/app/app.dart`; các audit nghiệp vụ, đặc tả Sales, báo cáo QA và prompt có file chưa theo dõi. Phạm vi: backend, frontend/web, mobile/flutter, infrastructure, .github/workflows và docs. Phiên phân tích ban đầu không gọi provider, không chạy migration hoặc khởi động stack. Kết quả kiểm thử bổ sung ngày 19/12/2026 được ghi riêng bên dưới.

|Điểm dễ bị hỏi|Kết luận có thể dùng|Đối chiếu|
|---|---|---|
|Slide 14|Có triển khai trong mã: JWT và localStorage cùng tồn tại.|[Login.tsx:1–11](<frontend/web/src/pages/auth/Login.tsx>)|
|Slide 12|Checkout mới: Sales ghi đơn và lệnh giữ hàng cùng giao dịch; chỉ xác nhận sau khi Inventory xử lý thành công.|[Checkout.tsx](frontend/web/src/pages/cart/Checkout.tsx) · [SalesManagementService.java](backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java)|
|Slide 13|Một phần: webhook vẫn là MOCK, không chứng minh ngân hàng/cổng thanh toán sandbox; eventId đã được lưu để chống xử lý lặp.|[PaymentController.java:51–53](<backend/sales-service/src/main/java/com/example/test_db/controller/PaymentController.java>)<br>[schema.sql:56–58](<backend/sales-service/src/main/resources/schema.sql>)|
|Slide 4|Đã cải thiện: Repair gửi unitId hoặc serial; backend tra cứu thiết bị, kiểm tra ownership, variant, đối chiếu hai định danh nếu cùng gửi và lưu snapshot bảo hành.|[ServiceRequestService.java:27–50](<backend/service-repair/src/main/java/com/retailcare/repair/servicerequest/ServiceRequestService.java>)<br>[V5__service_request_device_warranty.sql:1–4](<backend/service-repair/src/main/resources/db/migration/V5__service_request_device_warranty.sql>)|
|Slide 17|Có triển khai trong mã: khóa dòng và khóa chống trùng giải quyết hai vấn đề khác nhau.|[IdempotencyService.java:34–72](<backend/service-repair/src/main/java/com/retailcare/repair/idempotency/IdempotencyService.java>)|
|Slide 16/18|Đã cải thiện: reserve/commit/release và nhập bù có outbox, retry backoff, lease recovery, idempotency và trạng thái FAILED; chưa phải bằng chứng hệ thống đã chạy live hoặc có circuit breaker/bulkhead.|[InventoryOperationOutbox.java:20–356](<backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryOperationOutbox.java>)<br>[SalesManagementService.java:276–312](<backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java>)|
|Slide 21|Một phần: có CI Repair, chưa chứng minh CD.|[ci-scaffold.yml:1–51](<.github/workflows/ci-scaffold.yml>)|
|Slide 23|Ngày 19/12: Sales 15/15, Inventory 17/17, Gateway 24/24; Repair verify thành công, gồm 13 integration tests chạy trong Compose network với PostgreSQL `repair-test-db`. 59/59 vẫn là ca thủ công cũ.|[SalesPaymentCaseTests.java](<backend/sales-service/src/test/java/com/example/test_db/SalesPaymentCaseTests.java>)<br>[ApiContractIT.java](<backend/service-repair/src/test/java/com/retailcare/repair/ApiContractIT.java>)|

### Slide 01. Xây dựng hệ thống quản lý bán hàng và sửa chữa thiết bị công nghệ (RetailCare)

Nhóm 23.10 · GVHD TS. Đồng Ngọc Nguyên Thịnh. Nguyễn Trọng Hiếu (102230292), Huỳnh Phước Mạnh (102230253), Nguyễn Xuân Tâm (102230266), Nguyễn Quốc Nguyên (102230203). Nguồn: prompt; không suy ra phân công từ Git.

### Slide 02. Overview

1. Tổng quan: theo một thiết bị từ giỏ hàng đến hậu mãi.
2. Kiến trúc: xác định ai sở hữu đơn, tồn, tài khoản và phiếu sửa.
3. API: giải thích cách cùng một URL thay đổi khi đi qua Gateway.
4. Bảo mật và độ tin cậy: tách kiểm tra token khỏi quyền trên tài nguyên, tách khóa dòng khỏi chống trùng.
5. Đóng gói và triển khai: phân biệt image build được với stack sẵn sàng.
6. Kết quả và hướng phát triển: phân biệt ca chạy thật, báo cáo cũ và đề xuất.

### Slide 03. Bài toán thực tế

**Nội dung đặt lên slide:** Khách đặt một biến thể nhưng cửa hàng phải giữ đúng số lượng ở đúng kho.

**Lời thuyết trình:** Nhân viên xử lý đơn, bộ phận kho quản lý lượng khả dụng, người tiếp nhận ghi tình trạng máy và khách quyết định báo giá. Nếu hai đơn cùng thấy lượng tồn cũ thì chỉ phép giữ hàng phía backend mới phân xử được.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Bài toán thực tế|Có triển khai trong mã|[Checkout.tsx:24–47](<frontend/web/src/pages/cart/Checkout.tsx>)<br>[InventoryReservationService.java:24–59](<backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/InventoryReservationService.java>)<br>[RepairRecordService.java:110–125](<backend/service-repair/src/main/java/com/retailcare/repair/repairrecord/RepairRecordService.java>)|Không. Inventory kiểm tra lại khi giữ hàng.|

**Minh họa:** [Checkout.tsx:24–47](<frontend/web/src/pages/cart/Checkout.tsx>); chụp phần thể hiện bài toán thực tế, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Tồn hiển thị có đảm bảo mua được không? Không. Inventory kiểm tra lại khi giữ hàng.

### Slide 04. Mục tiêu và phạm vi

**Nội dung đặt lên slide:** Web mua hàng và hậu mãi; Flutter có client Gateway; quản trị kho dùng API Catalog/Procurement.

**Lời thuyết trình:** Phân biệt sản phẩm được rao bán với máy cụ thể đã giao. Khi tiếp nhận Repair, backend yêu cầu unitId hoặc serial, tra cứu thiết bị trong Sales, xác minh thiết bị thuộc customer, kiểm tra variant và đối chiếu unitId với serial nếu gửi cả hai. Backend lưu serial cùng trạng thái/phạm vi bảo hành tại thời điểm tiếp nhận; thiết bị không có bảo hành ACTIVE vẫn được tiếp nhận và đánh dấu ngoài bảo hành.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Mục tiêu và phạm vi|Có triển khai trong mã|[ServiceRequestService.java:27–50](<backend/service-repair/src/main/java/com/retailcare/repair/servicerequest/ServiceRequestService.java>)<br>[Repair.tsx:29–58](<frontend/web/src/pages/account/Repair.tsx>)<br>[Assets.tsx:29–46](<frontend/web/src/pages/account/Assets.tsx>)<br>[V5__service_request_device_warranty.sql:1–4](<backend/service-repair/src/main/resources/db/migration/V5__service_request_device_warranty.sql>)|Repair đã gắn phiếu với thiết bị cụ thể; thanh toán vẫn dùng provider MOCK.|

**Minh họa:** [Repair.tsx:29–58](<frontend/web/src/pages/account/Repair.tsx>); chụp phần thể hiện mục tiêu và phạm vi, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Có thanh toán ngân hàng thật không? Luồng được truy vết dùng provider MOCK.

### Slide 05. Kiến trúc tổng thể

**Nội dung đặt lên slide:** Web dev và Flutter nhắm Gateway; Nginx trong Compose là trang scaffold.

**Lời thuyết trình:** Gateway giữ nguyên method, query và chuyển body đến một đích theo alias. Không vẽ Nginx như reverse proxy khi location chỉ trả chuỗi tĩnh.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Kiến trúc tổng thể|Có triển khai trong mã|[baseUrls.ts:1–10](<frontend/web/src/api/baseUrls.ts>)<br>[app_config.dart:1–5](<mobile/flutter/lib/core/config/app_config.dart>)<br>[default.conf:1–8](<infrastructure/nginx/default.conf>)<br>[ServiceProxyController.java:73–139](<backend/api-gateway/src/main/java/com/retailcare/gateway/ServiceProxyController.java>)|Không; location / trả 200 với văn bản cố định.|

**Minh họa:** [baseUrls.ts:1–10](<frontend/web/src/api/baseUrls.ts>); chụp phần thể hiện kiến trúc tổng thể, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Nginx có phục vụ ứng dụng trong cấu hình này không? Không; location / trả 200 với văn bản cố định.

### Slide 06. Phân rã dịch vụ

**Nội dung đặt lên slide:** Identity quản lý tài khoản; Inventory quản lý hàng và mua vào; Sales quản lý giao dịch, máy và bảo hành; Repair quản lý phiếu.

**Lời thuyết trình:** Catalog và Procurement nằm trong Inventory; Notification nằm trong Identity. Payment có controller trong Sales và Repair, không có container Payment riêng trong stack tổng.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Phân rã dịch vụ|Có triển khai trong mã|[docker-compose.yml:74–159](<infrastructure/docker-compose.yml>)<br>[NotificationController.java:1–47](<backend/identity-service/src/main/java/com/retailcare/identity/notification/NotificationController.java>)<br>[CatalogController.java:1–102](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)<br>[PaymentController.java:1–55](<backend/sales-service/src/main/java/com/example/test_db/controller/PaymentController.java>)<br>[RepairPaymentController.java:1–38](<backend/service-repair/src/main/java/com/retailcare/repair/payment/RepairPaymentController.java>)|Tài khoản đăng nhập thuộc Identity; hồ sơ mua hàng thuộc Sales.|

**Minh họa:** [docker-compose.yml:74–159](<infrastructure/docker-compose.yml>); chụp phần thể hiện phân rã dịch vụ, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Vì sao customerId khác userId? Tài khoản đăng nhập thuộc Identity; hồ sơ mua hàng thuộc Sales.

### Slide 07. Database per Service

**Nội dung đặt lên slide:** Bốn PostgreSQL có volume riêng. Hai database mặc định cùng tên retailcare không nằm trên cùng instance.

**Lời thuyết trình:** variantId nối dòng đơn với biến thể kho qua payload, không phải khóa ngoại liên máy chủ. Repair nhận customerId và variantId; không thể lấy riêng variantId làm bằng chứng hai máy cùng mẫu là một máy.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Database per Service|Có triển khai trong mã|[docker-compose.yml:4–73](<infrastructure/docker-compose.yml>)<br>[InventoryOperationOutbox.java:39–356](<backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryOperationOutbox.java>)<br>[Repair.tsx:29–58](<frontend/web/src/pages/account/Repair.tsx>)|Mỗi service có DB riêng; outbox giúp retry release/commit khi liên service lỗi, nhưng operation FAILED kéo dài vẫn cần đối soát.|

**Minh họa:** [docker-compose.yml:4–73](<infrastructure/docker-compose.yml>); chụp phần thể hiện database per service, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Dữ liệu nào có thể lệch? Timeout hoặc lỗi vĩnh viễn có thể để operation ở FAILED; outbox hỗ trợ retry và lease recovery. Ngày 19/12 đã thêm dashboard/metric/cảnh báo log và runbook; đối soát thủ công vẫn phải thực hiện khi có cảnh báo.

### Slide 08. Giao tiếp

**Nội dung đặt lên slide:** Sales chờ HTTP Inventory theo từng dòng hàng. Repair có publisher HTTP tới Identity; webhook mock là HTTP callback.

**Lời thuyết trình:** Publisher cần cờ bật và URL; lỗi được ghi log, không chứng minh có hàng đợi. Nhận xét thiết kế: REST phù hợp tài nguyên JSON hiện có; SOAP thêm envelope, gRPC cần stub, GraphQL không tự giải quyết giữ tồn đồng thời.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Giao tiếp|Có triển khai trong mã|[InventoryReservationClient.java:20–93](<backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryReservationClient.java>)<br>[RepairNotificationPublisher.java:18–48](<backend/service-repair/src/main/java/com/retailcare/repair/notification/RepairNotificationPublisher.java>)<br>[SalesManagementService.java:314–337](<backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java>)|Không. Publisher gọi RestClient và chờ response.|

**Minh họa:** [InventoryReservationClient.java:20–93](<backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryReservationClient.java>); chụp phần thể hiện giao tiếp, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Thông báo nghiệp vụ có đồng nghĩa dùng broker? Không. Publisher gọi RestClient và chờ response.

### Slide 09. Thiết kế REST

**Nội dung đặt lên slide:** GET danh mục; POST giữ hàng; DELETE giải phóng; PATCH chuyển trạng thái đơn.

**Lời thuyết trình:** PATCH status là lệnh chuyển trạng thái có tiền điều kiện, không phải phép ghi tùy ý. Chỉ một số thao tác có khóa chống lặp; không suy rộng sang mọi POST.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Thiết kế REST|Có triển khai trong mã|[CatalogController.java:47–60](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)<br>[InventoryReservationController.java:17–41](<backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/InventoryReservationController.java>)<br>[OrderController.java:29–70](<backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java>)|Không thể hứa như vậy: Sales kiểm tra chuyển trạng thái.|

**Minh họa:** [CatalogController.java:47–60](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>); chụp phần thể hiện thiết kế rest, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** PATCH lặp lại luôn thành công? Không thể hứa như vậy: Sales kiểm tra chuyển trạng thái.

### Slide 10. Định tuyến

**Nội dung đặt lên slide:** Gateway dùng switch trong Spring MVC, không dùng chuỗi StripPrefix/RewritePath khai báo.

**Lời thuyết trình:** Prefix /api/{service} được bỏ trước khi ghép tiền tố backend. Inventory đã tự thêm /api/v1/inventory nên URL lặp tiền tố trong báo cáo không khớp.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Định tuyến|Có triển khai trong mã|[ServiceProxyController.java:73–123](<backend/api-gateway/src/main/java/com/retailcare/gateway/ServiceProxyController.java>)<br>[GatewayAuthInterceptor.java:31–77](<backend/api-gateway/src/main/java/com/retailcare/gateway/GatewayAuthInterceptor.java>)|Không thấy bus biến đổi hợp đồng hay registry động: URI trong Compose dùng tên DNS dịch vụ.|

**Minh họa:** [ServiceProxyController.java:73–123](<backend/api-gateway/src/main/java/com/retailcare/gateway/ServiceProxyController.java>); chụp phần thể hiện định tuyến, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Đây có phải ESB hay registry? Không thấy bus biến đổi hợp đồng hay registry động: URI trong Compose dùng tên DNS dịch vụ.

### Slide 11. Hợp đồng ghi

**Nội dung đặt lên slide:** POST reservation nhận bốn số nguyên dương; thành công trả 201; thiếu tồn trả 409.

**Lời thuyết trình:** Kiểm tra hình dạng dữ liệu trước khi kiểm tra lượng còn khả dụng. Repair đi theo hướng contract-first; Gateway đã có prefix public `/api/v1/{service}` và schema lỗi ứng dụng chung cho Sales/Inventory/Gateway. Đường dẫn nội bộ khác nhau; Identity và lỗi framework chưa được chứng minh thống nhất hoàn toàn.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Hợp đồng ghi|Có triển khai trong mã|[ReservationRequest.java:1–11](<backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/ReservationRequest.java>)<br>[ReservationResponse.java:1–13](<backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/ReservationResponse.java>)<br>[InventoryReservationController.java:24–31](<backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/InventoryReservationController.java>)<br>[InventoryReservationService.java:30–60](<backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/InventoryReservationService.java>)<br>[openapi-v1.yaml:1–35](<backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml>)|Không; lỗi DTO khác lỗi nghiệp vụ sau khi tìm tồn.|

**Minh họa:** [ReservationRequest.java:1–11](<backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/ReservationRequest.java>); chụp phần thể hiện hợp đồng ghi, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Validation sai có đồng nghĩa xung đột tồn không? Không; lỗi DTO khác lỗi nghiệp vụ sau khi tìm tồn.

### Slide 12. Đặt hàng

**Nội dung đặt lên slide:** Web/Flutter gửi variant, số lượng, phương thức và khóa Checkout. Sales tra giá Inventory, lưu snapshot, giữ hàng qua Outbox rồi mới khởi tạo payment.

**Lời thuyết trình:** Sales tính subtotal từ giá Inventory. Inventory giữ các dòng theo batch transaction; nếu batch bị từ chối thì Sales không tạo payment. Với COD, Sales chốt tồn trước khi tạo payment PENDING; không ghi nhận đã thu tiền khi đặt hàng.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Đặt hàng|Có triển khai trong mã|[Checkout.tsx:24–49](<frontend/web/src/pages/cart/Checkout.tsx>)<br>[SalesManagementService.java:154–208](<backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java>)<br>[SalesManagementService.java:227–261](<backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java>)<br>[InventoryReservationClient.java:34–50](<backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryReservationClient.java>)|Chưa: reserve và commit là hai lệnh khác nhau.|

**Minh họa:** [Checkout.tsx:24–49](<frontend/web/src/pages/cart/Checkout.tsx>); chụp phần thể hiện đặt hàng, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Tạo đơn thành công đã trừ tồn chưa? Chưa: reserve và commit là hai lệnh khác nhau.

### Slide 13. Bảo mật dịch vụ

**Nội dung đặt lên slide:** Identity so khớp password hash. Webhook mock so chữ ký trên eventId, paymentId và status.

**Lời thuyết trình:** Header nhận dạng khi proxy được dựng từ claims đã kiểm tra. Lịch sử phiếu ghi người thao tác và trạng thái; đó là audit ứng dụng, không phải bằng chứng chống chối bỏ bằng chữ ký riêng của khách.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Bảo mật dịch vụ|Có triển khai trong mã|[AuthController.java:66–75](<backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java>)<br>[SalesManagementService.java:314–336](<backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java>)<br>[ServiceProxyController.java:108–124](<backend/api-gateway/src/main/java/com/retailcare/gateway/ServiceProxyController.java>)<br>[RepairRecordService.java:147–161](<backend/service-repair/src/main/java/com/retailcare/repair/repairrecord/RepairRecordService.java>)|Không. Đây là xác minh thông điệp của provider giả lập.|

**Minh họa:** [AuthController.java:66–75](<backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java>); chụp phần thể hiện bảo mật dịch vụ, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Chữ ký callback chứng minh khách đã trả tiền thật? Không. Đây là xác minh thông điệp của provider giả lập.

### Slide 14. Đăng nhập, JWT và RBAC

**Nội dung đặt lên slide:** Backend hiện có JWT. localStorage chứa phiên, không thay thế xác thực phía server.

**Lời thuyết trình:** Form gọi Identity qua Gateway. Login đúng trả accessToken và refreshToken; request sau dùng Bearer. Gateway kiểm tra MAC, loại access và exp; không tra danh sách thu hồi trong verifier này. Logout thu hồi refresh, không chứng minh access token lập tức vô hiệu ở Gateway.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Đăng nhập, JWT và RBAC|Đã cải thiện trong mã|[Login.tsx:1–11](<frontend/web/src/pages/auth/Login.tsx>)<br>[AuthContext.tsx:9–24](<frontend/web/src/auth/AuthContext.tsx>)<br>[authFetch.ts:24–46](<frontend/web/src/api/authFetch.ts>)<br>[JwtTokenVerifier.java:23–38](<backend/api-gateway/src/main/java/com/retailcare/gateway/JwtTokenVerifier.java>)<br>[OwnershipGuard.java:1–115](<backend/sales-service/src/main/java/com/example/test_db/security/OwnershipGuard.java>)<br>[SalesManagementService.java:136–895](<backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java>)|Gateway truyền identity headers do token đã xác minh; Sales kiểm tra ownership cho customer, order, payment, order item, product unit và warranty. Repair đối chiếu customerId với Sales dưới cùng identity. Chưa bao phủ mọi endpoint nghiệp vụ.|

**Minh họa:** [Login.tsx:1–11](<frontend/web/src/pages/auth/Login.tsx>); chụp phần thể hiện đăng nhập, jwt và rbac, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Có thể khẳng định toàn bộ API đã có RBAC không? Chưa. Các tài nguyên Sales/Repair chính đã có ownership guard; nhưng chưa có kiểm thử và chính sách thống nhất cho mọi endpoint của toàn hệ thống.

### Slide 15. Bảo vệ API

**Nội dung đặt lên slide:** Gateway phân biệt 401 và 403; public GET có danh sách cho phép. Internal notification có header riêng.

**Lời thuyết trình:** Identity management yêu cầu admin, với ngoại lệ cho route thông báo người dùng. Catalog có điều kiện theo roleId. Gateway truyền `X-RetailCare-User-Id` và `X-RetailCare-Role-Id` sau khi xác minh JWT; Sales và Repair dùng các identity headers này để kiểm tra ownership ở tầng service. Không lấy CORS làm cơ sở phân quyền.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Bảo vệ API|Đã cải thiện trong mã|[GatewayAuthInterceptor.java:34–99](<backend/api-gateway/src/main/java/com/retailcare/gateway/GatewayAuthInterceptor.java>)<br>[OwnershipGuard.java:1–115](<backend/sales-service/src/main/java/com/example/test_db/security/OwnershipGuard.java>)<br>[SalesDeviceClient.java:83–109](<backend/service-repair/src/main/java/com/retailcare/repair/servicerequest/SalesDeviceClient.java>)<br>[docker-compose.yml:1–166](<infrastructure/docker-compose.yml>)|Stack tổng không publish backend trực tiếp; customer role bị giới hạn theo ownership ở Sales/Repair. TLS, rate limiter và kiểm thử ownership trên mọi endpoint vẫn chưa hoàn tất.|

**Minh họa:** [GatewayAuthInterceptor.java:34–99](<backend/api-gateway/src/main/java/com/retailcare/gateway/GatewayAuthInterceptor.java>); chụp phần thể hiện bảo vệ api, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Đã xác minh TLS, mTLS, OAuth hay rate limiter? Chưa; đây vẫn là phần hardening production còn lại. Ownership đã được bổ sung ở các tài nguyên Sales/Repair chính.

### Slide 16. Độ tin cậy

**Nội dung đặt lên slide:** Thiếu tồn → FAILED/không chuyển trạng thái cuối; timeout hoặc lỗi tạm thời → retry theo backoff; lease hết hạn → tự nhận lại thao tác.

**Lời thuyết trình:** Gateway mặc định connect/read 2/10 giây; Sales → Inventory 2/5 giây. Reserve/commit/release không còn phụ thuộc vào một HTTP call đồng bộ duy nhất: thao tác được ghi vào outbox cùng giao dịch Sales, có retry backoff, phân loại lỗi 4xx thành FAILED và tự phục hồi khi lease hết hạn. Idempotency key giúp retry sau timeout không cộng/trừ tồn trùng. Chưa có bằng chứng về circuit breaker/bulkhead, HA hay thử nghiệm mất DB trên stack live.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Độ tin cậy|Đã cải thiện trong mã|[InventoryOperationOutbox.java:20–356](<backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryOperationOutbox.java>)<br>[InventoryReservationClient.java:20–93](<backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryReservationClient.java>)<br>[InventoryReservationService.java:30–160](<backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/InventoryReservationService.java>)|Đã có retry/idempotency/lease recovery cho luồng tồn kho; chưa chứng minh circuit breaker, bulkhead, HA hoặc khả năng khôi phục DB live.|

**Minh họa:** [InventoryReservationClient.java:20–74](<backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryReservationClient.java>); chụp phần thể hiện độ tin cậy, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Có nên retry ngay khi timeout? Có thể retry qua outbox với operation key ổn định; Inventory phải xử lý idempotent để không thực hiện nghiệp vụ hai lần.

### Slide 17. Chống trùng và giao dịch cục bộ

**Nội dung đặt lên slide:** Repair claim khóa theo UUID và user; so SHA-256 của method, URI và command.

**Lời thuyết trình:** Cùng nội dung trả lại kết quả đã lưu; khác nội dung bị từ chối. Mốc lưu 24 giờ, dọn theo giờ. Khóa pessimistic trên phiếu bảo vệ chuyển trạng thái/histories; nó không thay cho khóa nhận diện request. Các thao tác tồn kho dùng operation key ổn định; webhook thanh toán lưu eventId để chống xử lý lặp. Payment vẫn là provider MOCK nên chưa chứng minh chữ ký của nhà cung cấp thật.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Chống trùng và giao dịch cục bộ|Có triển khai trong mã|[IdempotencyService.java:34–72](<backend/service-repair/src/main/java/com/retailcare/repair/idempotency/IdempotencyService.java>)<br>[IdempotencyIT.java:27–104](<backend/service-repair/src/test/java/com/retailcare/repair/idempotency/IdempotencyIT.java>)<br>[WebLayerTest.java:75–81](<backend/service-repair/src/test/java/com/retailcare/repair/common/WebLayerTest.java>)<br>[RepairRecordRepository.java:11–16](<backend/service-repair/src/main/java/com/retailcare/repair/repairrecord/RepairRecordRepository.java>)<br>[RepairRecordService.java:138–161](<backend/service-repair/src/main/java/com/retailcare/repair/repairrecord/RepairRecordService.java>)<br>[SalesManagementService.java:154–169](<backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java>)|Có IT tương ứng theo hành vi, kể cả hai request đồng thời; không đồng nhất mã ca hoặc tuyên bố đã chạy.|

**Minh họa:** [IdempotencyService.java:34–72](<backend/service-repair/src/main/java/com/retailcare/repair/idempotency/IdempotencyService.java>); chụp phần thể hiện chống trùng và giao dịch cục bộ, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** REP-17 chỉ có mô tả thủ công? Có IT tương ứng theo hành vi, kể cả hai request đồng thời; không đồng nhất mã ca hoặc tuyên bố đã chạy.

### Slide 18. Giao dịch phân tán

**Nội dung đặt lên slide:** FAILED/CANCELLED kích hoạt release; SUCCESS gọi commit kho trước khi trả kết quả.

**Lời thuyết trình:** Đây là Saga phối hợp bằng outbox chứ không phải 2PC. Sales ghi reserve/commit/release trong cùng giao dịch database, worker retry với backoff và lease recovery; trạng thái đơn chỉ chuyển cuối khi Inventory xác nhận. Lỗi 4xx dừng retry vô hạn và chuyển FAILED để xem hoặc retry có chủ đích. Đã có metric, dashboard, cảnh báo log và runbook cho FAILED kéo dài; vận hành thực tế vẫn cần cấu hình chuyển cảnh báo và thực hiện đối soát.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Giao dịch phân tán|Đã cải thiện bằng Saga/outbox|[InventoryOperationOutbox.java:39–356](<backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryOperationOutbox.java>)<br>[SalesManagementService.java:276–312](<backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java>)<br>[InventoryController.java:1–](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryController.java>)|Không dùng 2PC; nhất quán đạt qua outbox, retry, lease và idempotency. Chưa phải bằng chứng HA hoặc khôi phục dữ liệu khi DB mất.|

**Minh họa:** [SalesManagementService.java:276–312](<backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java>); chụp phần thể hiện giao dịch phân tán, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Tại sao rollback Sales không đủ? Transaction manager cục bộ không điều khiển transaction PostgreSQL của kho.

### Slide 19. Docker và đóng gói

**Nội dung đặt lên slide:** Năm module JVM có Dockerfile riêng: Maven/Temurin 21 build JAR, JRE Alpine chạy bằng user app.

**Lời thuyết trình:** Ví dụ Repair tải dependency, package bỏ qua test trong stage build, copy app.jar sang stage runtime. Build image thành công vì vậy không chứng minh suite test đạt.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Docker và đóng gói|Có triển khai trong mã|[backend/service-repair/Dockerfile:4–25](<backend/service-repair/Dockerfile>)<br>[docker-compose.yml:74–159](<infrastructure/docker-compose.yml>)|Không; artifact đã được tạo ở stage đầu.|

**Minh họa:** [backend/service-repair/Dockerfile:4–25](<backend/service-repair/Dockerfile>); chụp phần thể hiện docker và đóng gói, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** JRE cuối có cần Maven không? Không; artifact đã được tạo ở stage đầu.

### Slide 20. Compose và vận hành

**Nội dung đặt lên slide:** Stack tổng chỉ publish 8081 Gateway và Nginx 8080; Identity, Inventory, Sales, Repair và bốn database chỉ truy cập trong network Compose. Các port service riêng trong Compose development, nếu dùng, không đại diện cho stack triển khai tổng.

**Lời thuyết trình:** Gateway và Nginx là hai điểm vào được publish ra host; backend và database không có host port mapping trong stack tổng. Healthcheck pg_isready của DB không đảm bảo API đã sẵn sàng, và một instance mỗi thành phần không phải HA. Không khởi động stack hay thay đổi volume.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Compose và vận hành|Đã cải thiện điểm vào mạng|[docker-compose.yml:1–166](<infrastructure/docker-compose.yml>)<br>[default.conf:1–8](<infrastructure/nginx/default.conf>)|Gateway/Nginx là điểm vào duy nhất của stack tổng; volume giữ dữ liệu qua vòng đời container, không thay bản sao phục hồi. API readiness, HA và backup vẫn chưa được chứng minh.|

**Minh họa:** [docker-compose.yml:4–172](<infrastructure/docker-compose.yml>); chụp phần thể hiện compose và vận hành, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Volume có phải backup không? Không; volume giữ dữ liệu qua vòng đời container, không thay bản sao phục hồi.

### Slide 21. CI/CD và mở rộng

**Nội dung đặt lên slide:** CI scaffold kiểm tra cấu trúc; workflow Repair gọi script test riêng.

**Lời thuyết trình:** Không dùng định nghĩa workflow làm kết quả lần chạy. Đề xuất build/test từng module Maven, kiểm thử FE rồi mới publish image theo commit và smoke-check trước chuyển traffic. Có thể tách gửi thông báo sau commit nếu có hàng đợi; cold start tăng trễ và không đáng thêm khi lưu lượng thấp.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|CI/CD và mở rộng|Có triển khai trong mã|[ci-scaffold.yml:1–51](<.github/workflows/ci-scaffold.yml>)<br>[service-repair-tests.yml:1–43](<.github/workflows/service-repair-tests.yml>)<br>[RepairNotificationPublisher.java:1–43](<backend/service-repair/src/main/java/com/retailcare/repair/notification/RepairNotificationPublisher.java>)|Chưa thấy bằng chứng trong hai workflow.|

**Minh họa:** [ci-scaffold.yml:1–51](<.github/workflows/ci-scaffold.yml>); chụp phần thể hiện ci/cd và mở rộng, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Có rollback tự động đã xác minh? Chưa thấy bằng chứng trong hai workflow.

### Slide 22. Demo 4 phút 30

**Nội dung đặt lên slide:** 0:00–0:40 đăng nhập; 0:40–2:00 mua một biến thể còn tồn; 2:00–2:45 quan sát order và reservation; 2:45–3:30 ca thiếu tồn; 3:30–4:30 hậu mãi.

**Lời thuyết trình:** Dùng khách và máy giả, hai phiên tranh đơn vị cuối, kiểm tra status HTTP và lịch sử đơn. Nếu kho rỗng không diễn thành công giả: chuyển sang đơn chuẩn bị sẵn. Tra serial trong Assets rồi tạo phiếu từ thiết bị đã có; nói rõ đây là điểm chuyển thủ công.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Demo 4 phút 30|Đề xuất|[Checkout.tsx:24–49](<frontend/web/src/pages/cart/Checkout.tsx>)<br>[Assets.tsx:29–46](<frontend/web/src/pages/account/Assets.tsx>)<br>[Repair.tsx:29–58](<frontend/web/src/pages/account/Repair.tsx>)<br>[OrderController.java:52–70](<backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java>)|Che email, token, header ký và serial thật; chỉ hiển thị mã đơn giả.|

**Minh họa:** [Checkout.tsx:24–49](<frontend/web/src/pages/cart/Checkout.tsx>); chụp phần thể hiện demo 4 phút 30, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Cần che gì khi trình diễn? Che email, token, header ký và serial thật; chỉ hiển thị mã đơn giả.

### Slide 23. Kiểm thử

**Nội dung đặt lên slide:** Tách kết quả test mới khỏi số liệu 59/59 của báo cáo cũ.

**Lời thuyết trình:** 59/59 là số ca chức năng trong báo cáo cũ, không phải số test tự động vừa chạy. Ngày 19/12: Sales 15/15 trên H2, Inventory 17/17, Gateway 24/24; Repair `mvn verify` đạt với 13 integration tests trong Compose network. Mã Sales dùng JDBC generated keys thay cho `INSERT ... RETURNING case_id`. Không đồng nhất các kết quả này với test thủ công 59/59 hay smoke test toàn bộ stack.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Kiểm thử|Sales 15/15, Inventory 17/17, Gateway 24/24; Repair contract IT đã chạy trong Compose|[SalesManagementService.java](<backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java>)<br>[SalesPaymentCaseTests.java](<backend/sales-service/src/test/java/com/example/test_db/SalesPaymentCaseTests.java>)<br>[ApiContractIT.java](<backend/service-repair/src/test/java/com/retailcare/repair/ApiContractIT.java>)|Đạt các suite nêu trên; chưa phải smoke test live toàn hệ thống.|

**Minh họa:** [storefrontRules.test.ts:1–20](<frontend/web/src/components/storefrontRules.test.ts>); chụp phần thể hiện kiểm thử, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** 59/59 có phải độ phủ không? Không: đó là tỷ lệ đạt trên một tập ca được báo cáo.

### Slide 24. Kết luận và hướng phát triển

**Nội dung đặt lên slide:** Sáu kết quả: JWT có verifier; Inventory admin tự xác minh JWT; stack tổng chỉ vào qua Gateway/Nginx; Sales có outbox cho reserve/commit/release và nhập bù; Sales/Repair đã bổ sung kiểm tra ownership theo identity; Repair gắn phiếu với thiết bị và snapshot bảo hành. Các giới hạn còn lại: payment vẫn MOCK, chưa bao phủ ownership bằng test trên mọi endpoint, và chưa có bằng chứng HA/backup/CI-CD đầy đủ.

**Lời thuyết trình:** Outbox có retry backoff, lease recovery, API xem/retry operation, dashboard/metric/cảnh báo log và runbook đối soát. Sales dùng OwnershipGuard để giới hạn dữ liệu customer và tài nguyên liên quan; Repair đối chiếu customer với Sales dưới cùng identity. Stack tổng đã đóng các host port của backend/database, chỉ để Gateway/Nginx làm điểm vào; dev token đã tắt mặc định và JWT secret bắt buộc phải truyền từ môi trường. Ngày 19/12 Sales 15/15, Inventory 17/17, Gateway 24/24 và Repair 13 integration tests đạt. Còn cần kiểm chứng ownership sai chủ sở hữu trên từng endpoint, kết nối alerting production và quản lý secret bằng secret store/rotation.

**Bằng chứng**

|Nhận định|Trạng thái|File, dòng và ký hiệu|Bằng chứng hoặc giới hạn|
|---|---|---|---|
|Kết luận và hướng phát triển|Có triển khai trong mã|[InventoryReservationClient.java:63–74](<backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryReservationClient.java>)<br>[Checkout.tsx:24–36](<frontend/web/src/pages/cart/Checkout.tsx>)<br>[Repair.tsx:54–59](<frontend/web/src/pages/account/Repair.tsx>)|Đối soát sau lỗi mạng vì lệch giữa thanh toán và tồn ảnh hưởng trực tiếp đến bán hàng.|

**Minh họa:** [InventoryReservationClient.java:63–74](<backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryReservationClient.java>); chụp phần thể hiện kết luận và hướng phát triển, không chụp thông tin xác thực hoặc dữ liệu thật.

**Câu hỏi phản biện:** Ưu tiên xử lý nào trước? Đối soát sau lỗi mạng vì lệch giữa thanh toán và tồn ảnh hưởng trực tiếp đến bán hàng.

### Slide 25. Hỏi đáp

Xin cảm ơn thầy cô. Khi cần đối chiếu, nhóm bắt đầu từ handler hoặc caller thay vì từ tên công nghệ trên slide.

1. **Vì sao customerId khác userId?** Tài khoản đăng nhập thuộc Identity; hồ sơ mua hàng thuộc Sales. Identity quản lý tài khoản; Inventory quản lý hàng và mua vào; Sales quản lý giao dịch, máy và bảo hành; Repair quản lý phiếu. ([docker-compose.yml:74–159](<infrastructure/docker-compose.yml>))
2. **Đây có phải ESB hay registry?** Không thấy bus biến đổi hợp đồng hay registry động: URI trong Compose dùng tên DNS dịch vụ. Gateway dùng switch trong Spring MVC, không dùng chuỗi StripPrefix/RewritePath khai báo. ([ServiceProxyController.java:73–123](<backend/api-gateway/src/main/java/com/retailcare/gateway/ServiceProxyController.java>))
3. **Dữ liệu nào có thể lệch?** Outbox giúp retry/recover khi release hoặc commit gặp timeout, nhưng operation vẫn có thể ở FAILED và cần đối soát hoặc retry có chủ đích. Bốn PostgreSQL có volume riêng; volume không phải backup. Hai database mặc định cùng tên retailcare không nằm trên cùng instance. ([InventoryOperationOutbox.java:154–356](<backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryOperationOutbox.java>))
4. **PATCH lặp lại luôn thành công?** Không thể hứa như vậy: Sales kiểm tra chuyển trạng thái. GET danh mục; POST giữ hàng; DELETE giải phóng; PATCH chuyển trạng thái đơn. ([CatalogController.java:47–60](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>))
5. **Có thể khẳng định toàn bộ API đã có RBAC không?** Không. Có rule theo route; xác minh JWT không tự chứng minh kiểm tra chủ sở hữu mọi tài nguyên. Backend hiện có JWT. localStorage chứa phiên, không thay thế xác thực phía server. ([Login.tsx:1–11](<frontend/web/src/pages/auth/Login.tsx>))
6. **Đã xác minh TLS, mTLS, OAuth hay rate limiter?** Chưa tìm thấy trong tuyến HTTP Compose được khảo sát. Gateway phân biệt 401 và 403; public GET có danh sách cho phép. Internal notification có header riêng. Stack tổng đã không publish trực tiếp backend/database, nhưng TLS, rate limiter và bảo vệ nội bộ vẫn cần đánh giá riêng. ([GatewayAuthInterceptor.java:34–99](<backend/api-gateway/src/main/java/com/retailcare/gateway/GatewayAuthInterceptor.java>))
7. **REP-17 chỉ có mô tả thủ công?** Có IT tương ứng theo hành vi, kể cả hai request đồng thời; không đồng nhất mã ca hoặc tuyên bố đã chạy. Repair claim khóa theo UUID và user; so SHA-256 của method, URI và command. ([IdempotencyService.java:34–72](<backend/service-repair/src/main/java/com/retailcare/repair/idempotency/IdempotencyService.java>))
8. **Tại sao rollback Sales không đủ?** Transaction manager cục bộ không điều khiển transaction PostgreSQL của kho, nên dùng Saga/outbox thay vì giả định rollback liên service. FAILED/CANCELLED được ghi operation release; SUCCESS chỉ chuyển trạng thái cuối sau khi operation commit được xác nhận. ([InventoryOperationOutbox.java:39–356](<backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryOperationOutbox.java>))
9. **JRE cuối có cần Maven không?** Không; artifact đã được tạo ở stage đầu. Năm module JVM có Dockerfile riêng: Maven/Temurin 21 build JAR, JRE Alpine chạy bằng user app. ([backend/service-repair/Dockerfile:4–25](<backend/service-repair/Dockerfile>))
10. **59/59 có phải độ phủ không?** Không: đó là tỷ lệ đạt trên một tập ca thủ công trong báo cáo cũ. Ngày 19/12, kết quả tự động riêng là Sales 15/15, Inventory 17/17, Gateway 24/24; Repair contract integration đã chạy thành công trong Compose network (13 integration tests trong `mvn verify`). ([SalesPaymentCaseTests.java](<backend/sales-service/src/test/java/com/example/test_db/SalesPaymentCaseTests.java>))

## Phụ lục A — Theo dấu giao dịch

```mermaid
flowchart LR
Web -->|HTTP dev| Gateway
Flutter -->|Dio| Gateway
Gateway --> Identity
Gateway --> Inventory
Gateway --> Sales
Gateway --> Repair
Sales -->|reserve / commit / release| Inventory
Repair -->|notification nếu bật| Identity
Nginx --> Static[200 scaffold]
```

```mermaid
sequenceDiagram
participant Web
participant Gateway
participant Identity
Web->>Gateway: POST /api/identity/auth/login
Gateway->>Identity: POST /auth/login
Identity->>Identity: passwordEncoder.matches
Identity-->>Web: qua Gateway, token hoặc 401
Web->>Gateway: Bearer access token
Gateway->>Gateway: MAC, type, exp, rule route
```

```mermaid
sequenceDiagram
participant Web
participant Sales
participant Inventory
Web->>Sales: qua Gateway POST Checkout
Sales->>Inventory: lấy giá hiện hành
Sales->>Sales: lưu đơn + snapshot + ORDER_RESERVE
Sales-->>Web: 202 khi đang giữ hàng
Sales->>Inventory: Outbox reserve theo batch
alt Không giữ được
Sales-->>Web: GET trạng thái INVENTORY_FAILED; chưa tạo payment
else Đã giữ
alt COD
Sales->>Inventory: commit trước khi khởi tạo payment
end
Sales->>Sales: payment PENDING
Web->>Sales: GET trạng thái Checkout
Note over Sales: Online dùng callback MOCK; COD thu tiền qua thao tác nhân viên
end
```

**Đề xuất, không phải hiện trạng:**

```mermaid
flowchart LR
Callback --> Dedupe[Lưu event duy nhất]
Dedupe --> Outbox[Giao dịch Sales và outbox]
Outbox --> Worker
Worker -->|commit hoặc release có khóa| Inventory
Worker -->|lỗi quá số lần thử| Review[Đối soát theo orderId]
```

**Triển khai khai báo, chưa kiểm tra container sống:**

```mermaid
flowchart LR
G[Gateway 8081] --> I[Identity 8082]
G --> K[Inventory 8083]
G --> S[Sales 8084]
G --> R[Repair 8085]
I --> ID[(identity-db)]
K --> KD[(inventory-db)]
S --> SD[(sales-db)]
R --> RD[(postgres)]
```

|Alias Gateway|Sau switch → backend|Handler/kết luận|
|---|---|---|
|/api/identity/auth/login|/auth/login|AuthController.login|
|/api/catalog/products|/api/products|CatalogController GET|
|/api/inventory/api/v1/inventory|/api/v1/inventory/api/v1/inventory|Sai prefix; dùng /api/inventory|
|/api/sales/orders|/api/orders|OrderController GET/POST|
|/api/repair/api/repair-service/v1/service-requests|/api/repair-service/v1/service-requests|giữ suffix; ServiceRequestsApi sinh từ hợp đồng|

### Hợp đồng minh họa (slide 11)

Request nội bộ Sales → Inventory: `POST /api/inventory/reservations`, Content-Type application/json, qua Gateway dùng cùng URL nhưng áp dụng Bearer. Ví dụ dựng theo DTO, không phải transcript:
```json
{"orderId":701,"warehouseId":1,"variantId":7,"quantity":1}
```
201:
```json
{"reservationId":901,"orderId":701,"warehouseId":1,"variantId":7,"quantity":1,"status":"RESERVED","expiresAt":"2026-12-18T21:30:00"}
```
409 khi không đủ tồn: reason trong service là `Insufficient available inventory`; chưa quan sát body serializer thực tế nên không gán cấu trúc lỗi giả. Khác với login: thiếu username/password trả 400 không body, không khớp mật khẩu trả 401.

### Kiểm tra tám nguyên lý (slide 05)

|Nguyên lý|Minh chứng|Mức và giới hạn|
|---|---|---|
|Hợp đồng chuẩn ★|Repair có OpenAPI contract-first; Gateway có public `/api/v1/{service}` và alias cũ; Sales, Inventory, Gateway có schema lỗi ứng dụng `code/message/details` và test route/handler|Đã cải thiện ngày 19/12; Identity và lỗi framework chưa thống nhất hoàn toàn, contract-first chưa áp dụng cho mọi service|
|Liên kết lỏng|Sales gọi HTTP bằng URL cấu hình|Một phần; vẫn chờ kho|
|Trừu tượng|Client chỉ thấy reservation DTO|Một phần; caller biết warehouseId|
|Tái sử dụng|commit dùng khi SUCCESS và COMPLETED|Có triển khai trong mã; phải xử lý lặp|
|Tự chủ ★|Bốn DB và module build riêng|Một phần; checkout cần Sales và kho|
|Phi trạng thái|Gateway xác minh JWT từng request|Một phần; Identity lưu refresh|
|Tìm thấy|Tên DNS trong Compose|Một phần; không phải registry động|
|Kết hợp ★|Checkout ghép đơn, giữ hàng, payment; outbox điều phối reserve/commit/release và nhập bù|Một phần; payment vẫn MOCK. Outbox đã có metric, dashboard, cảnh báo log và runbook; chưa có bằng chứng alert delivery production|

### Vận hành và kiểm thử (slide 19–23)

Compose mặc định dùng network dự án; DB PostgreSQL 16 Alpine chỉ mở nội bộ với các service phụ thuộc. Tên DB tương ứng retailcare, retailcare, inventory, sales. Mỗi DB một volume và pg_isready; các app phụ thuộc DB healthy. Stack tổng chỉ publish Gateway 8081 và Nginx 8080; Nginx mount config chỉ đọc. Không thấy restart policy trong file tổng. Các context build tương ứng thư mục backend cùng tên. Lệnh tham khảo từ gốc: `docker compose -f infrastructure/docker-compose.yml up --build -d`; kiểm tra bằng cùng tùy chọn file và `ps`. Không thực thi hai lệnh trong phiên này.

|Nguồn|Identity|Inventory|Sales|Repair|Diễn giải|
|---|---:|---:|---:|---:|---|
|Bảng 71–74 theo prompt|10/10|15/15|16/16|18/18|59/59 thủ công theo báo cáo cũ, không phải test tự động hiện tại|
|Kết quả triển khai mới|—|12 test|12/12 full suite trên H2|40 test|Sales gồm 2 test payment case; Inventory authorization 16/16 đạt theo lần kiểm tra trước|
|Phần đã xác minh 19/12|—|17/17 unit/integration nhỏ|15/15 full suite H2|13 integration tests qua Compose|Gateway 24/24; Repair `mvn verify` thành công và hostname `repair-test-db` phân giải trong Compose network|

Kết quả xác minh ngày 19/12: Sales **15/15** trên H2, Inventory **17/17**, Gateway **24/24**, Repair `mvn verify` thành công với **13 integration tests** qua PostgreSQL trong Compose network, web `npm run build` đạt và `git diff --check` đạt. Stack test đã dọn sau chạy; không coi kết quả này là smoke test toàn bộ hệ thống live. [QA ngày 18/11](docs/testing/RETAILCARE_TEST_EXECUTION_REPORT.md) và số liệu 59/59 là nguồn cũ, cần tách khỏi kết quả mới.

### Danh mục HTTP tĩnh (slide 09)


**Identity: 29 cặp method + path theo hợp đồng**, bao gồm auth viết tay và interface sinh từ OpenAPI do UserController, RoleController, PermissionController, RolePermissionController và NotificationController triển khai. Không cộng lại các mapping trong AuthController.

|Method + path|Hợp đồng|
|---|---|
|`POST /auth/register`|[api.yaml:27](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`POST /auth/login`|[api.yaml:40](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`POST /auth/refresh`|[api.yaml:53](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`POST /auth/logout`|[api.yaml:66](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`POST /auth/revoke`|[api.yaml:76](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`POST /auth/forgot-password`|[api.yaml:86](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`POST /auth/reset-password`|[api.yaml:97](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`POST /auth/request-email-verification`|[api.yaml:108](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`POST /auth/verify-email`|[api.yaml:119](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`GET /api/v1/users`|[api.yaml:130](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`POST /api/v1/users`|[api.yaml:144](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`GET /api/v1/users/{userId}`|[api.yaml:167](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`GET /api/v1/roles`|[api.yaml:189](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`POST /api/v1/roles`|[api.yaml:202](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`GET /api/v1/roles/{roleId}`|[api.yaml:223](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`PUT /api/v1/roles/{roleId}`|[api.yaml:238](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`DELETE /api/v1/roles/{roleId}`|[api.yaml:259](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`GET /api/v1/permissions`|[api.yaml:272](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`POST /api/v1/permissions`|[api.yaml:285](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`GET /api/v1/permissions/{permissionId}`|[api.yaml:306](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`PUT /api/v1/permissions/{permissionId}`|[api.yaml:321](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`DELETE /api/v1/permissions/{permissionId}`|[api.yaml:342](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`GET /api/v1/roles/{roleId}/permissions`|[api.yaml:355](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`PUT /api/v1/roles/{roleId}/permissions/{permissionId}`|[api.yaml:374](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`DELETE /api/v1/roles/{roleId}/permissions/{permissionId}`|[api.yaml:386](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`GET /api/v1/users/{userId}/notifications`|[api.yaml:398](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`POST /api/v1/users/{userId}/notifications`|[api.yaml:415](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`PATCH /api/v1/notifications/{notificationId}/read`|[api.yaml:438](backend/identity-service/src/main/resources/openapi/api.yaml)|
|`DELETE /api/v1/notifications/{notificationId}`|[api.yaml:455](backend/identity-service/src/main/resources/openapi/api.yaml)|

Đối chiếu riêng các handler auth viết tay:

|Method + path|Nguồn|
|---|---|
|`POST /auth/register`|[AuthController.java:47](<backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java>)|
|`POST /auth/login`|[AuthController.java:66](<backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java>)|
|`POST /auth/refresh`|[AuthController.java:78](<backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java>)|
|`POST /auth/logout`|[AuthController.java:94](<backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java>)|
|`POST /auth/revoke`|[AuthController.java:100](<backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java>)|
|`POST /auth/verify-email`|[AuthController.java:135](<backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java>)|
|`POST /auth/request-email-verification`|[AuthController.java:143](<backend/identity-service/src/main/java/com/retailcare/identity/auth/AuthController.java>)|

**service-repair: 11 cặp method + path khai báo nhận diện được** (không nhân alias Gateway; template động tính một lần; không tính Actuator hoặc mã sinh lần nữa).

|Method + path|Nguồn|
|---|---|
|`POST /api/repair-service/v1/repair-records/{repairId}/payments`|[RepairPaymentController.java:26](<backend/service-repair/src/main/java/com/retailcare/repair/payment/RepairPaymentController.java>)|
|`GET /api/repair-service/v1/repair-records/{repairId}/payments`|[RepairPaymentController.java:33](<backend/service-repair/src/main/java/com/retailcare/repair/payment/RepairPaymentController.java>)|
|`POST /api/repair-service/v1/service-requests`|[openapi-v1.yaml:1–930](<backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml>)|
|`GET /api/repair-service/v1/service-requests`|[openapi-v1.yaml:1–930](<backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml>)|
|`GET /api/repair-service/v1/service-requests/{request_id}`|[openapi-v1.yaml:1–930](<backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml>)|
|`PATCH /api/repair-service/v1/repair-records/{repair_id}/status`|[openapi-v1.yaml:1–930](<backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml>)|
|`PUT /api/repair-service/v1/repair-records/{repair_id}/diagnosis`|[openapi-v1.yaml:1–930](<backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml>)|
|`PUT /api/repair-service/v1/repair-records/{repair_id}/completion`|[openapi-v1.yaml:1–930](<backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml>)|
|`POST /api/repair-service/v1/repair-records/{repair_id}/decision`|[openapi-v1.yaml:1–930](<backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml>)|
|`GET /api/repair-service/v1/repair-records/{repair_id}`|[openapi-v1.yaml:1–930](<backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml>)|
|`GET /api/repair-service/v1/repair-records/{repair_id}/history`|[openapi-v1.yaml:1–930](<backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml>)|

**Inventory: 63 cặp method + path nhận diện được**, gồm 61 cặp khai báo trực tiếp bên dưới và hai cặp bổ sung từ [inventory-api.yaml:14–53](backend/inventory-service/src/main/resources/openapi/inventory-api.yaml): GET /api/v1/inventory và POST /api/v1/inventory/transactions. GET /api/v1/inventory/transactions trong hợp đồng đã có trong danh mục, không đếm lần hai. GET tồn chỉ đọc repository; POST transaction cập nhật số lượng dưới khóa dòng (InventoryController:32–95).

|Method + path|Nguồn|
|---|---|
|`GET /api/v1/inventory/transactions`|[TransactionController.java:24](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/TransactionController.java>)|
|`GET /api/v1/inventory/transactions/{transactionId}`|[TransactionController.java:29](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/TransactionController.java>)|
|`PUT /api/v1/inventory/transactions/{transactionId}`|[TransactionController.java:34](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/TransactionController.java>)|
|`DELETE /api/v1/inventory/transactions/{transactionId}`|[TransactionController.java:42](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/TransactionController.java>)|
|`GET /api/suppliers`|[ProcurementController.java:22](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java>)|
|`GET /api/suppliers/{id}`|[ProcurementController.java:24](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java>)|
|`POST /api/suppliers`|[ProcurementController.java:26](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java>)|
|`PUT /api/suppliers/{id}`|[ProcurementController.java:30](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java>)|
|`DELETE /api/suppliers/{id}`|[ProcurementController.java:34](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java>)|
|`GET /api/purchase_orders`|[ProcurementController.java:37](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java>)|
|`GET /api/purchase_orders/{id}`|[ProcurementController.java:41](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java>)|
|`POST /api/purchase_orders`|[ProcurementController.java:45](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java>)|
|`PUT /api/purchase_orders/{id}`|[ProcurementController.java:49](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java>)|
|`DELETE /api/purchase_orders/{id}`|[ProcurementController.java:53](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java>)|
|`GET /api/purchase_order_items`|[ProcurementController.java:58](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java>)|
|`GET /api/purchase_order_items/{id}`|[ProcurementController.java:62](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java>)|
|`POST /api/purchase_order_items`|[ProcurementController.java:66](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java>)|
|`PUT /api/purchase_order_items/{id}`|[ProcurementController.java:70](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java>)|
|`DELETE /api/purchase_order_items/{id}`|[ProcurementController.java:74](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/ProcurementController.java>)|
|`GET /api/v1/warehouses`|[InventoryResourceController.java:22](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryResourceController.java>)|
|`GET /api/v1/warehouses/{id}`|[InventoryResourceController.java:27](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryResourceController.java>)|
|`POST /api/v1/warehouses`|[InventoryResourceController.java:32](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryResourceController.java>)|
|`PUT /api/v1/warehouses/{id}`|[InventoryResourceController.java:38](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryResourceController.java>)|
|`DELETE /api/v1/warehouses/{id}`|[InventoryResourceController.java:44](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryResourceController.java>)|
|`GET /api/v1/inventory/{inventoryId}`|[InventoryCrudController.java:20](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryCrudController.java>)|
|`POST /api/v1/inventory`|[InventoryCrudController.java:25](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryCrudController.java>)|
|`PUT /api/v1/inventory/{inventoryId}`|[InventoryCrudController.java:32](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryCrudController.java>)|
|`DELETE /api/v1/inventory/{inventoryId}`|[InventoryCrudController.java:38](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/InventoryCrudController.java>)|
|`GET /api/admin/tables`|[DatabaseTableController.java:58](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/DatabaseTableController.java>)|
|`GET /api/admin/{table}`|[DatabaseTableController.java:65](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/DatabaseTableController.java>)|
|`GET /api/admin/{table}/{id}`|[DatabaseTableController.java:71](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/DatabaseTableController.java>)|
|`POST /api/admin/{table}`|[DatabaseTableController.java:77](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/DatabaseTableController.java>)|
|`PUT /api/admin/{table}/{id}`|[DatabaseTableController.java:109](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/DatabaseTableController.java>)|
|`DELETE /api/admin/{table}/{id}`|[DatabaseTableController.java:137](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/DatabaseTableController.java>)|
|`GET /api/categories`|[CatalogController.java:22](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`GET /api/categories/{id}`|[CatalogController.java:27](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`POST /api/categories`|[CatalogController.java:32](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`PUT /api/categories/{id}`|[CatalogController.java:37](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`DELETE /api/categories/{id}`|[CatalogController.java:42](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`GET /api/products`|[CatalogController.java:47](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`GET /api/products/{id}`|[CatalogController.java:49](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`POST /api/products`|[CatalogController.java:51](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`PUT /api/products/{id}`|[CatalogController.java:55](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`DELETE /api/products/{id}`|[CatalogController.java:59](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`GET /api/product_variants`|[CatalogController.java:62](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`GET /api/product_variants/{id}`|[CatalogController.java:64](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`POST /api/product_variants`|[CatalogController.java:66](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`PUT /api/product_variants/{id}`|[CatalogController.java:70](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`DELETE /api/product_variants/{id}`|[CatalogController.java:74](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`GET /api/product_prices`|[CatalogController.java:79](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`GET /api/product_prices/{id}`|[CatalogController.java:81](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`POST /api/product_prices`|[CatalogController.java:83](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`PUT /api/product_prices/{id}`|[CatalogController.java:87](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`DELETE /api/product_prices/{id}`|[CatalogController.java:91](<backend/inventory-service/src/main/java/com/retailcare/inventory/controller/CatalogController.java>)|
|`GET /api/procurement/suppliers`|[ProcurementController.java:19](<backend/inventory-service/src/main/java/com/retailcare/inventory/procurement/ProcurementController.java>)|
|`POST /api/procurement/suppliers`|[ProcurementController.java:21](<backend/inventory-service/src/main/java/com/retailcare/inventory/procurement/ProcurementController.java>)|
|`GET /api/procurement/purchase-orders`|[ProcurementController.java:23](<backend/inventory-service/src/main/java/com/retailcare/inventory/procurement/ProcurementController.java>)|
|`POST /api/procurement/purchase-orders`|[ProcurementController.java:25](<backend/inventory-service/src/main/java/com/retailcare/inventory/procurement/ProcurementController.java>)|
|`POST /api/inventory/reservations`|[InventoryReservationController.java:26](<backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/InventoryReservationController.java>)|
|`POST /api/inventory/reservations/{orderId}/commit`|[InventoryReservationController.java:31](<backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/InventoryReservationController.java>)|
|`DELETE /api/inventory/reservations/{orderId}`|[InventoryReservationController.java:37](<backend/inventory-service/src/main/java/com/retailcare/inventory/reservation/InventoryReservationController.java>)|

**sales-service: 32 cặp method + path khai báo nhận diện được** (không nhân alias Gateway; template động tính một lần; không tính Actuator hoặc mã sinh lần nữa).

|Method + path|Nguồn|
|---|---|
|`POST /api/warranties`|[WarrantyController.java:37](<backend/sales-service/src/main/java/com/example/test_db/controller/WarrantyController.java>)|
|`GET /api/warranties`|[WarrantyController.java:43](<backend/sales-service/src/main/java/com/example/test_db/controller/WarrantyController.java>)|
|`GET /api/warranties/{warrantyId}`|[WarrantyController.java:53](<backend/sales-service/src/main/java/com/example/test_db/controller/WarrantyController.java>)|
|`PATCH /api/warranties/{warrantyId}/status`|[WarrantyController.java:58](<backend/sales-service/src/main/java/com/example/test_db/controller/WarrantyController.java>)|
|`PUT /api/warranties/{warrantyId}`|[WarrantyController.java:65](<backend/sales-service/src/main/java/com/example/test_db/controller/WarrantyController.java>)|
|`POST /api/product-units`|[ProductUnitController.java:38](<backend/sales-service/src/main/java/com/example/test_db/controller/ProductUnitController.java>)|
|`GET /api/product-units`|[ProductUnitController.java:45](<backend/sales-service/src/main/java/com/example/test_db/controller/ProductUnitController.java>)|
|`PATCH /api/product-units/{serialNumber}/status`|[ProductUnitController.java:54](<backend/sales-service/src/main/java/com/example/test_db/controller/ProductUnitController.java>)|
|`GET /api/product-units/{serialNumber}`|[ProductUnitController.java:61](<backend/sales-service/src/main/java/com/example/test_db/controller/ProductUnitController.java>)|
|`GET /api/product-units/{serialNumber}/warranty`|[ProductUnitController.java:66](<backend/sales-service/src/main/java/com/example/test_db/controller/ProductUnitController.java>)|
|`POST /api/payments`|[PaymentController.java:33](<backend/sales-service/src/main/java/com/example/test_db/controller/PaymentController.java>)|
|`GET /api/payments/{paymentId}`|[PaymentController.java:39](<backend/sales-service/src/main/java/com/example/test_db/controller/PaymentController.java>)|
|`PATCH /api/payments/{paymentId}/status`|[PaymentController.java:44](<backend/sales-service/src/main/java/com/example/test_db/controller/PaymentController.java>)|
|`POST /api/payments/webhook/mock`|[PaymentController.java:51](<backend/sales-service/src/main/java/com/example/test_db/controller/PaymentController.java>)|
|`POST /api/payment-cases`|[PaymentCaseController.java:33](<backend/sales-service/src/main/java/com/example/test_db/controller/PaymentCaseController.java>)|
|`GET /api/payment-cases`|[PaymentCaseController.java:38](<backend/sales-service/src/main/java/com/example/test_db/controller/PaymentCaseController.java>)|
|`GET /api/payment-cases/{caseId}`|[PaymentCaseController.java:43](<backend/sales-service/src/main/java/com/example/test_db/controller/PaymentCaseController.java>)|
|`GET /api/payment-cases/order/{orderId}`|[PaymentCaseController.java:48](<backend/sales-service/src/main/java/com/example/test_db/controller/PaymentCaseController.java>)|
|`PATCH /api/payment-cases/{caseId}/approval`|[PaymentCaseController.java:53](<backend/sales-service/src/main/java/com/example/test_db/controller/PaymentCaseController.java>)|
|`GET /api/order-items/{orderItemId}`|[OrderItemController.java:24](<backend/sales-service/src/main/java/com/example/test_db/controller/OrderItemController.java>)|
|`GET /api/orders`|[OrderController.java:37](<backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java>)|
|`POST /api/orders`|[OrderController.java:46](<backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java>)|
|`GET /api/orders/{orderId}`|[OrderController.java:52](<backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java>)|
|`GET /api/orders/{orderId}/status-history`|[OrderController.java:57](<backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java>)|
|`PATCH /api/orders/{orderId}/status`|[OrderController.java:63](<backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java>)|
|`GET /api/orders/{orderId}/payments`|[OrderController.java:70](<backend/sales-service/src/main/java/com/example/test_db/controller/OrderController.java>)|
|`GET /api/customers`|[CustomerController.java:37](<backend/sales-service/src/main/java/com/example/test_db/controller/CustomerController.java>)|
|`POST /api/customers`|[CustomerController.java:45](<backend/sales-service/src/main/java/com/example/test_db/controller/CustomerController.java>)|
|`GET /api/customers/{customerId}`|[CustomerController.java:51](<backend/sales-service/src/main/java/com/example/test_db/controller/CustomerController.java>)|
|`PUT /api/customers/{customerId}`|[CustomerController.java:56](<backend/sales-service/src/main/java/com/example/test_db/controller/CustomerController.java>)|
|`DELETE /api/customers/{customerId}`|[CustomerController.java:63](<backend/sales-service/src/main/java/com/example/test_db/controller/CustomerController.java>)|
|`GET /api/customers/{customerId}/product-units`|[CustomerController.java:69](<backend/sales-service/src/main/java/com/example/test_db/controller/CustomerController.java>)|

### Điểm dừng cần nêu rõ khi demo

|Tác nhân và màn hình|Thao tác → backend|Mức hoàn thiện và điều kiện|
|---|---|---|
|Khách Web/Flutter / Checkout|POST Checkout → GET theo dõi|Client không PATCH trạng thái và không tự tạo payment; fixture cần khách liên kết Identity, variant có giá và tồn|
|Khách web / Assets|tra warranty theo serial → Sales|Có triển khai trong mã; cần unit và warranty đã tạo|
|Khách web / Repair|POST service-requests, POST decision|Đã đối chiếu customer với identity qua Sales; kiểm tra thiết bị thuộc customer và lưu snapshot serial/bảo hành; cần test thêm quyền truy cập sai chủ sở hữu trên toàn bộ API|
|Quản trị / danh mục và mua vào|CatalogController, hai ProcurementController|Có triển khai trong mã; API suppliers khác đường dẫn admin, cần đối chiếu quyền theo URL|
|Khách Flutter / checkout|Dio → API_GATEWAY_URL|Có triển khai client; chưa xác minh thiết bị thật hay toàn luồng|

**Chống trùng từ giao diện:** [repair.ts:21–34](frontend/web/src/api/repair.ts) tạo UUID cho từng lần gọi. Phát lại cùng request giữ nguyên header khác với nhấn nút lần nữa sinh UUID mới. IdempotencyKeyRepository.claim dùng INSERT ON CONFLICT DO NOTHING; complete ghi status và response JSON trong cùng transaction.

**Cấu hình vận hành (chỉ tên):** bốn DB nhận POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD. Bốn backend nhận SERVER_PORT, DB_URL, DB_USERNAME, DB_PASSWORD; Identity thêm JWT_SECRET, AUTH_EXPOSE_DEV_TOKENS; Sales thêm INVENTORY_SERVICE_URL, SQL_INIT_MODE; Repair thêm IDENTITY_SERVICE_URL, REPAIR_NOTIFICATIONS_ENABLED. Gateway nhận SERVER_PORT, CATALOG_SERVICE_URL, INVENTORY_SERVICE_URL, SALES_SERVICE_URL, IDENTITY_SERVICE_URL, REPAIR_SERVICE_URL, JWT_SECRET, GATEWAY_AUTH_REQUIRED (Compose:74–159). Thiết lập Hibernate trong application.yml/properties: Identity, Sales và Repair validate; Inventory none. Không đồng nhất validate với chạy migration.

- **Sales → kho phụ thuộc cấu hình:** `backend/sales-service/src/main/resources/application.properties` lấy INVENTORY_SERVICE_URL, mặc định trống. InventoryReservationClient:23–38 bỏ qua lời gọi khi URL rỗng; Compose tổng dòng 118 cấp URL. Vì vậy chạy Sales riêng và chạy Compose không nhất thiết cho cùng kết quả.
- **Sau bán:** SalesManagementService:503–527 kiểm tra trùng serial, lưu product unit bằng thao tác riêng; :605–628 tra/lưu bảo hành. Repair gửi unitId/serial; ServiceRequestService tra cứu Sales, xác minh ownership/variant, đối chiếu hai định danh nếu có và lưu snapshot serial cùng trạng thái/phạm vi bảo hành. Không thấy callback SUCCESS tự tạo serial.
- **Phân quyền có điều kiện:** Inventory `/api/admin/**` tự xác minh JWT HS256 còn hạn và chỉ cho phép `role_id=1`; Gateway và Inventory dùng chung `JWT_SECRET`. Sales dùng `OwnershipGuard` để kiểm tra customer, order, payment, order item, product unit và warranty theo identity; Repair gọi Sales để đối chiếu customer ownership khi tạo/xem phiếu, quyết định và thanh toán. Phạm vi kiểm tra đã mở rộng, nhưng vẫn cần test sai chủ sở hữu trên từng endpoint và chưa quy vai trò kỹ thuật viên hay quyền bàn giao chỉ từ tên màn hình.
- **Hardening cấu hình production:** `AUTH_EXPOSE_DEV_TOKENS` trong Compose được cố định `false`; `JWT_SECRET` không còn giá trị mặc định local, Compose fail-fast khi thiếu biến, còn Identity/Gateway/Inventory fail-fast khi secret rỗng, yếu hoặc chứa giá trị local mẫu. Production vẫn cần lấy secret từ secret manager và có quy trình rotation.
- **REP-17:** IdempotencyService:46–55: `if (!stored.getRequestHash().equals(requestHash)) { throw ApiException.idempotencyKeyMismatch(); }` — so nội dung trước replay. WebLayerTest:75–81 kiểm tra header thiếu; IdempotencyIT:27–100 có replay, mismatch, khác người dùng, rollback sau lỗi, đồng thời, dọn khóa. Các thao tác tồn kho và webhook payment cũng dùng operation/event key ổn định để chống xử lý lặp.
- **Maven:** repository mặc định trỏ tới `C:\.m2\repository` không ghi được trong môi trường này. Chạy offline với `MAVEN_OPTS=-Duser.home=C:\Users\huynh -Daether.syncContext.named.factory=rwlock-local` dùng cache Maven hiện có: full Sales suite đạt 12/12 test (0 failure/error/skip).

### Chỉ mục đối chiếu build, dữ liệu và ca tự động

- [backend/service-repair/Dockerfile](<backend/service-repair/Dockerfile>): `4 FROM maven:3.9.9-eclipse-temurin-21 AS build`; `7 COPY pom.xml .`; `8 RUN --mount=type=cache,target=/root/.m2 mvn -B -q dependency:go-offline`; `10 COPY src ./src`; `11 RUN --mount=type=cache,target=/root/.m2 mvn -B -q package -DskipTests \`; `15 FROM eclipse-temurin:21-jre-alpine`; `18 RUN addgroup -S app && adduser -S app -G app`; `19 USER app`; `21 COPY --from=build /workspace/app.jar app.jar`; `24 EXPOSE 8085`; `29 ENTRYPOINT ["java", "-jar", "/app/app.jar"]`.
- [backend/inventory-service/Dockerfile](<backend/inventory-service/Dockerfile>): `3 FROM maven:3.9.9-eclipse-temurin-21 AS build`; `6 COPY pom.xml .`; `7 RUN --mount=type=cache,target=/root/.m2 mvn -B -q dependency:go-offline`; `9 COPY src ./src`; `10 RUN --mount=type=cache,target=/root/.m2 mvn -B -q package -DskipTests \`; `13 FROM eclipse-temurin:21-jre-alpine`; `16 RUN addgroup -S app && adduser -S app -G app`; `17 USER app`; `19 COPY --from=build /workspace/app.jar app.jar`; `22 EXPOSE 8083`; `27 ENTRYPOINT ["java", "-jar", "/app/app.jar"]`.
- [backend/identity-service/Dockerfile](<backend/identity-service/Dockerfile>): `3 FROM maven:3.9.9-eclipse-temurin-21 AS build`; `6 COPY pom.xml .`; `7 RUN --mount=type=cache,target=/root/.m2 mvn -B -q dependency:go-offline`; `9 COPY src ./src`; `10 RUN --mount=type=cache,target=/root/.m2 mvn -B -q package -DskipTests \`; `13 FROM eclipse-temurin:21-jre-alpine`; `16 RUN addgroup -S app && adduser -S app -G app`; `17 USER app`; `19 COPY --from=build /workspace/app.jar app.jar`; `22 EXPOSE 8082`; `27 ENTRYPOINT ["java", "-jar", "/app/app.jar"]`.
- [backend/sales-service/Dockerfile](<backend/sales-service/Dockerfile>): `3 FROM maven:3.9.9-eclipse-temurin-21 AS build`; `6 COPY pom.xml .`; `7 RUN --mount=type=cache,target=/root/.m2 mvn -B -q dependency:go-offline`; `9 COPY src ./src`; `10 RUN --mount=type=cache,target=/root/.m2 mvn -B -q package -DskipTests \`; `13 FROM eclipse-temurin:21-jre-alpine`; `16 RUN addgroup -S app && adduser -S app -G app`; `17 USER app`; `19 COPY --from=build /workspace/app.jar app.jar`; `22 EXPOSE 8084`; `27 ENTRYPOINT ["java", "-jar", "/app/app.jar"]`.
- [backend/api-gateway/Dockerfile](<backend/api-gateway/Dockerfile>): `3 FROM maven:3.9.9-eclipse-temurin-21 AS build`; `6 COPY pom.xml .`; `7 RUN --mount=type=cache,target=/root/.m2 mvn -B -q dependency:go-offline`; `9 COPY src ./src`; `10 RUN --mount=type=cache,target=/root/.m2 mvn -B -q package -DskipTests \`; `13 FROM eclipse-temurin:21-jre-alpine`; `16 RUN addgroup -S app && adduser -S app -G app`; `17 USER app`; `19 COPY --from=build /workspace/app.jar app.jar`; `22 EXPOSE 8081`; `27 ENTRYPOINT ["java", "-jar", "/app/app.jar"]`.
- [backend/inventory-service/src/test/java/com/retailcare/inventory/reservation/InventoryReservationServiceTest.java](<backend/inventory-service/src/test/java/com/retailcare/inventory/reservation/InventoryReservationServiceTest.java>): @Test tại dòng 38, 39, 40, 44, 51, 63, 72, 84 (không phải kết quả thực thi).
- [backend/inventory-service/src/test/java/com/retailcare/inventory/procurement/ProcurementServiceTest.java](<backend/inventory-service/src/test/java/com/retailcare/inventory/procurement/ProcurementServiceTest.java>): @Test tại dòng 28, 38, 50 (không phải kết quả thực thi).
- [backend/service-repair/src/test/java/com/retailcare/repair/servicerequest/ServiceRequestServiceTest.java](<backend/service-repair/src/test/java/com/retailcare/repair/servicerequest/ServiceRequestServiceTest.java>): @Test tại dòng 46, 63, 73 (không phải kết quả thực thi).
- [backend/service-repair/src/test/java/com/retailcare/repair/idempotency/IdempotencyIT.java](<backend/service-repair/src/test/java/com/retailcare/repair/idempotency/IdempotencyIT.java>): @Test tại dòng 27, 40, 52, 63, 81, 95 (không phải kết quả thực thi).
- [backend/service-repair/src/test/java/com/retailcare/repair/repairrecord/RepairRecordServiceTest.java](<backend/service-repair/src/test/java/com/retailcare/repair/repairrecord/RepairRecordServiceTest.java>): @Test tại dòng 64, 71, 78, 86, 97, 106, 116, 125, 137, 149, 157, 167, 176, 186 (không phải kết quả thực thi).
- [backend/service-repair/src/test/java/com/retailcare/repair/repairrecord/RepairRecordIT.java](<backend/service-repair/src/test/java/com/retailcare/repair/repairrecord/RepairRecordIT.java>): @Test tại dòng 22, 34, 45, 63, 73 (không phải kết quả thực thi).
- [backend/sales-service/src/test/java/com/example/test_db/SalesServiceContextTests.java](<backend/sales-service/src/test/java/com/example/test_db/SalesServiceContextTests.java>): @Test tại dòng 47 (không phải kết quả thực thi).
- [backend/sales-service/src/test/java/com/example/test_db/SalesPaymentCaseTests.java](<backend/sales-service/src/test/java/com/example/test_db/SalesPaymentCaseTests.java>): @Test tại dòng 41 (không phải kết quả thực thi).
- [backend/sales-service/src/test/java/com/example/test_db/SalesLookupControllerTests.java](<backend/sales-service/src/test/java/com/example/test_db/SalesLookupControllerTests.java>): @Test tại dòng 44 (không phải kết quả thực thi).
- [backend/sales-service/src/test/java/com/example/test_db/SalesCheckoutPersistenceTests.java](<backend/sales-service/src/test/java/com/example/test_db/SalesCheckoutPersistenceTests.java>): @Test tại dòng 43, 58, 70, 84 (không phải kết quả thực thi).
- [backend/sales-service/src/test/java/com/example/test_db/CustomerControllerTests.java](<backend/sales-service/src/test/java/com/example/test_db/CustomerControllerTests.java>): @Test tại dòng 32, 46, 61 (không phải kết quả thực thi).
- [backend/service-repair/src/test/java/com/retailcare/repair/common/WebLayerTest.java](<backend/service-repair/src/test/java/com/retailcare/repair/common/WebLayerTest.java>): @Test tại dòng 46, 56, 66, 75, 83, 92, 99, 107, 117, 127 (không phải kết quả thực thi).
- [backend/service-repair/src/test/java/com/retailcare/repair/ApiContractIT.java](<backend/service-repair/src/test/java/com/retailcare/repair/ApiContractIT.java>): @Test tại dòng 26, 53 (không phải kết quả thực thi).
- [backend/identity-service/src/test/java/com/retailcare/identity/auth/IdentityManagementAuthInterceptorTest.java](<backend/identity-service/src/test/java/com/retailcare/identity/auth/IdentityManagementAuthInterceptorTest.java>): @Test tại dòng 18, 28, 41, 54, 63 (không phải kết quả thực thi).
- [backend/identity-service/src/test/java/com/retailcare/identity/auth/AuthControllerTest.java](<backend/identity-service/src/test/java/com/retailcare/identity/auth/AuthControllerTest.java>): @Test tại dòng 17, 36 (không phải kết quả thực thi).
- [backend/sales-service/src/main/resources/schema.sql](<backend/sales-service/src/main/resources/schema.sql>): `5 CREATE TABLE IF NOT EXISTS order_status_history (`; `14 CREATE TABLE IF NOT EXISTS payment_cases (`.
- [backend/api-gateway/src/test/java/com/retailcare/gateway/ServiceProxyControllerTest.java](<backend/api-gateway/src/test/java/com/retailcare/gateway/ServiceProxyControllerTest.java>): @Test tại dòng 20, 47 (không phải kết quả thực thi).
- [backend/api-gateway/src/test/java/com/retailcare/gateway/GatewayAuthInterceptorTest.java](<backend/api-gateway/src/test/java/com/retailcare/gateway/GatewayAuthInterceptorTest.java>): @Test tại dòng 17, 26, 38, 50, 67, 79 (không phải kết quả thực thi).
- [backend/service-repair/src/main/resources/db/migration/V1__init_repair_schema.sql](<backend/service-repair/src/main/resources/db/migration/V1__init_repair_schema.sql>): `5 CREATE TABLE service_requests (`; `15 CREATE TABLE service_request_items (`; `26 CREATE TABLE repair_records (`; `49 CREATE TABLE repair_history (`; `66 CREATE TABLE repair_service_idempotency_keys (`.
- [backend/service-repair/src/main/resources/db/migration/V3__repair_payments.sql](<backend/service-repair/src/main/resources/db/migration/V3__repair_payments.sql>): `1 CREATE TABLE repair_payments (`.

### Nguồn học phần và thông tin còn thiếu

|Phần học (theo prompt)|Slide áp dụng|
|---|---|
|LectureNotes ch.5 tr.39–48; c6 tr.4–12,18–28; c7 tr.5–15,17–25|13–18: xác thực, lỗi, giao dịch và bù|
|LectureNotes ch.6 tr.49–80; c3 tr.5–14,16–27; c4 tr.4–17,27–29|6–12,17: ranh giới, hợp đồng, REST và idempotency|
|LectureNotes ch.8 tr.112–122; c5 tr.4–12,16–24|19–21: build, phát hiện dịch vụ, vận hành|
|c1, c2; SystemDesignConcepts|5–7,18: nguyên lý, quyền sở hữu và nhất quán|

Chưa xác nhận profile/biến môi trường production, độ phủ ownership trên mọi endpoint, kết quả CI theo SHA, hiệu năng, hoặc khả năng phục hồi khi mất DB. Không suy rộng các kết quả trên Compose test sang production.

### Bằng chứng bổ sung — Checkout điều phối tại Sales

| Hạng mục | Hành vi và bằng chứng | Kiểm chứng |
|---|---|---|
| Contract và quyền | [CheckoutController](backend/sales-service/src/main/java/com/example/test_db/controller/CheckoutController.java) công bố create/status/cancel; [OpenAPI](docs/api/openapi/sales-service.yaml) dùng chung Web/Flutter; Gateway xác minh access token và gắn caller token riêng. | Gateway suite đạt; Compose test đăng nhập qua Gateway; khách khác bị từ chối đọc Checkout. Chưa harden mọi tuyến Sales cũ. |
| Pricing, replay, orchestration | [SalesManagementService.checkout](backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java#L213) tra giá Inventory trước transaction, dùng khóa DB theo khách cùng unique key và fingerprint, ghi order/snapshot/Outbox cùng giao dịch. | Suite Sales và E2E replay trả cùng order ID, snapshot lấy từ backend. |
| Payment và tồn | [InventoryOperationOutbox.complete](backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryOperationOutbox.java#L299) chỉ tạo payment sau giữ hàng online/chốt tồn COD. COD hủy hợp lệ thì nhập bù. Online dùng MOCK; thanh toán đến muộn/lỗi commit gắn cờ đối soát, không tự hoàn tiền. | Smoke PostgreSQL: COD còn PENDING trước thu tiền, hủy sinh một giao dịch nhập, hết hàng không tạo payment, callback MOCK lặp chỉ sinh một giao dịch xuất. |
| Kiểm thử | Maven: Sales 17/17, Inventory 18/18, Gateway 24/24. Web: build đạt, 6/6 test. Flutter: analyze không lỗi, 2/2 test. Compose dùng DB và volume test riêng. | Các số trên lấy từ lần chạy Checkout, không cộng với mốc 69 ca trước đó. |
| Phục hồi và hết hạn | [Outbox worker](backend/sales-service/src/main/java/com/example/test_db/inventory/InventoryOperationOutbox.java) retry khi Inventory ngừng; [expiration worker](backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java#L328) hủy Checkout online chưa trả tiền khi hết hạn. | Compose: quan sát RETRY, restart Sales giữ nguyên mã đơn, Inventory phục hồi cho một trong hai đơn tranh tồn cuối. Mô phỏng hết hạn trên DB test: release thành công và callback muộn chỉ yêu cầu đối soát, không xuất kho. |

