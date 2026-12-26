# ĐÁNH GIÁ HIỆN TRẠNG VÀ ĐỊNH HƯỚNG HOÀN THIỆN KIẾN TRÚC MICROSERVICES

## 1. Đánh giá hiện trạng hệ thống

Sau khi hoàn thành quá trình refactor backend và merge nhánh `Feat-Refactor-back-end` vào nhánh `main`, hệ thống RetailCare đã có nền tảng kiến trúc microservices tương đối hoàn chỉnh. Các domain chính được tách thành những service độc lập, sử dụng API Gateway làm điểm truy cập tập trung và duy trì nguyên tắc Database per Service.

Tuy nhiên, để nâng cao khả năng vận hành, tính ổn định và khả năng mở rộng của hệ thống, cần tiếp tục hoàn thiện một số thành phần liên quan đến giao tiếp bất đồng bộ, xử lý lỗi, khả năng phục hồi và giám sát hệ thống.

Bảng dưới đây tổng hợp trạng thái các hạng mục theo mã nguồn hiện tại:

| STT | Hạng mục                                                          | Trạng thái hiện tại      | Đánh giá       |
| :-: | ------------------------------------------------------------------- | ---------------------------- | ----------------- |
|  1  | Chuẩn hóa API Gateway, timeout, error handling                    | Đã có nền tảng          | Cần hoàn thiện |
|  2  | Tích hợp RabbitMQ và thử nghiệm event giữa Sales – Inventory | Chưa tích hợp             | Chưa triển khai |
|  3  | Bổ sung Circuit Breaker, Retry                                     | Chưa thấy triển khai      | Chưa triển khai |
|  4  | Tích hợp Distributed Tracing                                      | Repair có một phần        | Cần chuẩn hóa  |
|  5  | Bổ sung Service Registry nếu cần                                 | Chưa có                    | Cần đánh giá  |
|  6  | Monitoring và Centralized Logging                                  | Actuator đã có một phần | Cần hoàn thiện |

## 2. Phân tích chi tiết các hạng mục

### 2.1. Chuẩn hóa API Gateway, Timeout và Error Handling

**Trạng thái: Đã có nền tảng, cần hoàn thiện.**

Hệ thống hiện tại đã triển khai API Gateway theo hướng Custom API Gateway sử dụng Spring Boot MVC và `RestClient`. Đây là thành phần trung gian tiếp nhận các request từ phía client, thực hiện xác thực và chuyển tiếp yêu cầu đến các domain service tương ứng.

Các thành phần chính đã được triển khai:

- `ServiceProxyController`: thực hiện định tuyến và chuyển tiếp request đến các service.
- `GatewayAuthInterceptor`: xử lý xác thực JWT.
- `GatewayExceptionHandler`: tiếp nhận và xử lý các ngoại lệ phát sinh trong quá trình giao tiếp với upstream service.
- `CorrelationIdFilter`: tạo và truyền `X-Request-ID` nhằm hỗ trợ theo dõi request giữa các thành phần.
- Cấu hình timeout cho kết nối và phản hồi từ upstream service.

Tuy nhiên, cần tiếp tục hoàn thiện các nội dung sau:

- Chuẩn hóa cấu trúc error response giữa Gateway và các domain service.
- Phân biệt rõ các trường hợp timeout, connection failure và lỗi HTTP từ upstream.
- Đồng bộ chính sách timeout giữa Nginx và API Gateway.
- Bổ sung cơ chế xử lý các trường hợp upstream service không khả dụng.
- Hoàn thiện integration test cho routing, header forwarding, timeout và error handling.
- Đảm bảo các thông tin correlation được truyền xuyên suốt quá trình xử lý request.

**Định hướng:** Tiếp tục phát triển trên Custom API Gateway hiện tại, không thay thế bằng Spring Cloud Gateway nếu chưa có yêu cầu kiến trúc thực sự cần thiết.

### 2.2. Tích hợp RabbitMQ và giao tiếp bất đồng bộ giữa Sales – Inventory

**Trạng thái: Chưa triển khai.**

Hiện tại, Sales Service và Inventory Service vẫn giao tiếp trực tiếp thông qua REST API. Sales sử dụng `InventoryReservationClient` để thực hiện các thao tác liên quan đến giữ hàng, xác nhận xuất kho, giải phóng hàng và hoàn trả hàng.

Cách tiếp cận đồng bộ này giúp việc xử lý nghiệp vụ tương đối trực quan, nhưng cũng tạo ra sự phụ thuộc về khả năng phản hồi giữa hai service.

Khi Inventory Service gặp sự cố hoặc phản hồi chậm, quá trình xử lý nghiệp vụ tại Sales có thể bị ảnh hưởng.

Để giảm sự phụ thuộc trực tiếp và nâng cao khả năng mở rộng, định hướng tiếp theo là tích hợp RabbitMQ làm Message Broker, hỗ trợ giao tiếp bất đồng bộ giữa các domain service.

Các nội dung cần triển khai:

- Bổ sung RabbitMQ vào Docker Compose.
- Xây dựng Exchange, Queue và Routing Key theo từng loại sự kiện.
- Thiết kế event contract có version, event ID và correlation ID.
- Triển khai cơ chế Publisher tại Sales Service.
- Triển khai Consumer tại Inventory Service.
- Bổ sung Transactional Outbox nhằm đảm bảo tính nhất quán giữa transaction database và việc phát hành sự kiện.
- Xây dựng cơ chế Idempotency để tránh xử lý trùng sự kiện.
- Bổ sung Dead Letter Queue (DLQ) để lưu trữ các message xử lý thất bại sau khi vượt quá số lần retry cho phép.

Luồng thử nghiệm dự kiến:

1. Sales Service tiếp nhận và xử lý yêu cầu tạo đơn hàng.
2. Khi đạt điều kiện nghiệp vụ phù hợp, Sales Service ghi nhận sự kiện vào Outbox.
3. Outbox Publisher phát hành sự kiện lên RabbitMQ.
4. Inventory Service tiếp nhận sự kiện và thực hiện nghiệp vụ tương ứng.
5. Inventory Service ghi nhận kết quả xử lý và phản hồi thông qua một sự kiện hoặc API phù hợp với thiết kế nghiệp vụ.

Việc chuyển đổi phải bảo đảm không xảy ra tình trạng trừ tồn kho hai lần hoặc xác nhận đơn hàng khi chưa đáp ứng điều kiện giữ hàng.

### 2.3. Bổ sung Circuit Breaker và Retry

**Trạng thái: Chưa triển khai.**

Các service hiện tại đã có cấu hình timeout cho một số kết nối HTTP, tuy nhiên chưa thấy triển khai cơ chế Circuit Breaker và Retry thống nhất.

Timeout chỉ giới hạn thời gian chờ phản hồi, trong khi Circuit Breaker có nhiệm vụ phát hiện tình trạng lỗi kéo dài và tạm ngừng gửi request đến service đang gặp sự cố.

Định hướng triển khai sử dụng Resilience4j để bổ sung các cơ chế:

- **Circuit Breaker:** Theo dõi tỷ lệ lỗi và thời gian phản hồi, tự động chuyển trạng thái khi upstream service gặp sự cố.
- **Retry:** Thực hiện gọi lại request khi gặp các lỗi tạm thời có khả năng phục hồi.
- **Exponential Backoff:** Tăng dần khoảng thời gian chờ giữa các lần thử lại.
- **Fallback:** Cung cấp phương án thay thế khi service không khả dụng, chỉ áp dụng khi có thể bảo đảm tính đúng đắn của nghiệp vụ.

Các chính sách cần được cấu hình theo từng service và từng loại thao tác. Không thực hiện retry tùy tiện đối với những thao tác ghi dữ liệu chưa có cơ chế bảo đảm idempotency.

### 2.4. Tích hợp Distributed Tracing

**Trạng thái: Đã có một phần tại Repair Service, cần chuẩn hóa toàn hệ thống.**

Repair Service hiện đã có một số dependency liên quan đến Micrometer Tracing và Logbook. Tuy nhiên, chưa hình thành một cơ chế Distributed Tracing thống nhất giữa toàn bộ các thành phần của hệ thống.

Trong kiến trúc microservices, một request có thể đi qua nhiều service trước khi hoàn thành. Việc chỉ sử dụng Request ID giúp nhận diện request nhưng chưa cung cấp đầy đủ thông tin về thời gian xử lý và quan hệ giữa các operation.

Định hướng hoàn thiện:

- Chuẩn hóa Micrometer Tracing trên các backend service.
- Sử dụng W3C Trace Context để truyền thông tin trace qua HTTP.
- Bổ sung trace context propagation khi giao tiếp qua RabbitMQ.
- Tích hợp OpenTelemetry exporter hoặc OTLP-compatible exporter.
- Sử dụng Jaeger hoặc một tracing backend tương thích để trực quan hóa trace.
- Liên kết Trace ID với log của từng service.

Mục tiêu là có thể theo dõi toàn bộ quá trình xử lý từ client, API Gateway, các domain service cho đến các message consumer.

### 2.5. Đánh giá nhu cầu triển khai Service Registry

**Trạng thái: Chưa triển khai, cần đánh giá theo nhu cầu thực tế.**

Hiện tại, các service trong hệ thống sử dụng Docker Compose và Docker DNS để phân giải địa chỉ nội bộ thông qua tên container/service.

Đối với môi trường triển khai hiện tại, cơ chế này đã đáp ứng được nhu cầu giao tiếp giữa các service mà không cần bổ sung một thành phần quản lý discovery riêng biệt.

Do đó, việc tích hợp Eureka hoặc Consul chưa phải yêu cầu bắt buộc.

Chỉ xem xét triển khai Service Registry khi hệ thống có nhu cầu:

- Triển khai nhiều instance của cùng một service trên nhiều máy chủ.
- Quản lý địa chỉ service thay đổi động.
- Thực hiện client-side load balancing.
- Hỗ trợ service discovery trong môi trường triển khai phân tán phức tạp hơn.

**Định hướng:** Tiếp tục sử dụng Docker DNS trong giai đoạn hiện tại. Việc bổ sung Service Registry sẽ được quyết định dựa trên yêu cầu mở rộng thực tế, tránh làm tăng độ phức tạp của hệ thống khi chưa cần thiết.

### 2.6. Monitoring và Centralized Logging

**Trạng thái: Đã có nền tảng Actuator, cần hoàn thiện.**

Các backend service hiện đã có dependency Spring Boot Actuator, tạo nền tảng để cung cấp các endpoint kiểm tra trạng thái và thu thập metrics.

Tuy nhiên, cần tiếp tục triển khai một hệ thống giám sát tập trung để có thể theo dõi tình trạng hoạt động của toàn bộ hệ thống.

Các thành phần dự kiến:

- **Spring Boot Actuator:** Cung cấp health check và management endpoints.
- **Micrometer:** Thu thập các chỉ số hoạt động của ứng dụng.
- **Prometheus:** Thu thập và lưu trữ metrics.
- **Grafana:** Xây dựng dashboard trực quan.
- **Loki:** Tập trung hóa và truy vấn log từ các service.

Các chỉ số cần giám sát bao gồm:

- Request rate, error rate và response latency.
- CPU, memory và JVM metrics.
- Database connection pool.
- Trạng thái hoạt động của từng domain service.
- RabbitMQ queue depth, consumer count và số lượng message lỗi.
- Trạng thái Circuit Breaker và số lần Retry.

Đối với logging, cần thống nhất định dạng log giữa các service, bao gồm timestamp, log level, service name, request ID và trace ID. Các thông tin nhạy cảm như JWT, password và dữ liệu cá nhân không được ghi trực tiếp vào log.

## 3. Thứ tự triển khai và kế hoạch hoàn thiện

Dựa trên mức độ ưu tiên và sự phụ thuộc giữa các thành phần, quá trình hoàn thiện hệ thống được chia thành các giai đoạn:

| Giai đoạn | Hạng mục triển khai             | Kết quả mong đợi                                       |
| :---------: | ---------------------------------- | ---------------------------------------------------------- |
|   Phase 1   | API Gateway hardening              | Routing, timeout và error handling thống nhất           |
|   Phase 2   | RabbitMQ Integration               | Giao tiếp bất đồng bộ giữa Sales và Inventory       |
|   Phase 3   | Circuit Breaker và Retry          | Nâng cao khả năng phục hồi khi service gặp sự cố   |
|   Phase 4   | Distributed Tracing                | Theo dõi request xuyên suốt các service                |
|   Phase 5   | Monitoring và Centralized Logging | Giám sát tập trung và quản lý log                    |
|   Phase 6   | Service Registry Assessment        | Đánh giá và quyết định có cần registry hay không |

Mỗi giai đoạn cần đi kèm với unit test, integration test và tài liệu hướng dẫn vận hành. Các thay đổi về infrastructure phải được kiểm tra thông qua Docker Compose trước khi tích hợp vào nhánh chính.

## 4. Kết luận

Sau khi hoàn thành quá trình refactor backend, RetailCare đã xây dựng được nền tảng microservices với các domain service độc lập, API Gateway và cơ chế Database per Service.

Giai đoạn tiếp theo tập trung vào việc nâng cao chất lượng vận hành thông qua giao tiếp bất đồng bộ, cơ chế phục hồi khi xảy ra lỗi, distributed tracing và monitoring tập trung.

Trong đó, RabbitMQ và Circuit Breaker là hai hạng mục cần được ưu tiên triển khai nhằm giảm sự phụ thuộc đồng bộ giữa các service và tăng khả năng chịu lỗi. Các thành phần Distributed Tracing, Monitoring và Centralized Logging sẽ hỗ trợ quản trị, phân tích và phát hiện sự cố trong quá trình vận hành.

Đối với Service Registry, hệ thống sẽ tiếp tục sử dụng Docker DNS trong môi trường hiện tại và chỉ bổ sung giải pháp discovery chuyên biệt khi có yêu cầu mở rộng phù hợp.
