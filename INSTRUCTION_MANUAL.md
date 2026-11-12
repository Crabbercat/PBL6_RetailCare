# Hướng dẫn chạy RetailCare

Tài liệu này mô tả cách chạy đúng theo cấu hình hiện tại của repository trên Windows PowerShell.

## 1. Kiến trúc chạy local

RetailCare hiện có các thành phần chính:

| Thành phần                      | Cổng host | Ghi chú                                       |
| --------------------------------- | ---------: | ---------------------------------------------- |
| PostgreSQL dùng chung cho Repair |   `5432` | Database `retailcare`                        |
| Identity PostgreSQL               |   `5433` | Database `retailcare`                        |
| Inventory PostgreSQL              |   `5434` | Database `inventory`                         |
| Sales PostgreSQL                  |   `5435` | Database `sales`                             |
| Identity Service                  |   `8081` | Authentication và user                        |
| Inventory Service                 |   `8082` | Catalog và inventory                          |
| API Gateway                       |   `8083` | Entry point cho frontend                       |
| Sales Service                     |   `8084` | Orders và sales                               |
| Service Repair                    |  `20052` | Repair và warranty                            |
| Nginx scaffold                    |   `8080` | Hiện chỉ trả về text, chưa serve frontend |
| Frontend Vite                     |   `5173` | Chạy riêng bằng `npm run dev`             |

Frontend web không gọi trực tiếp Sales hoặc Inventory. Frontend gọi API Gateway qua:

```text
http://localhost:8083
```

Các API được proxy qua những đường dẫn như `/api/catalog`, `/api/inventory`, `/api/sales` và `/api/identity`.

## 2. Yêu cầu cài đặt

- Docker Desktop đang chạy.
- Node.js 20 trở lên và npm 10 trở lên.
- Java 21 và Maven 3.9 trở lên chỉ cần khi chạy backend bằng Maven thay vì Docker.

Kiểm tra Node.js và npm:

```powershell
node --version
npm --version
```

Kiểm tra Docker:

```powershell
docker --version
docker compose version
```

## 3. Chạy toàn bộ backend bằng Docker

Mở PowerShell tại thư mục gốc repository:

```powershell
cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare"
docker compose -f infrastructure\docker-compose.yml up --build -d
```

Kiểm tra trạng thái các container:

```powershell
docker compose -f infrastructure\docker-compose.yml ps
```

Xem log của một service:

```powershell
docker compose -f infrastructure\docker-compose.yml logs -f inventory-service
docker compose -f infrastructure\docker-compose.yml logs -f api-gateway
```

Compose hiện tự khởi tạo schema và seed cho các database riêng khi volume PostgreSQL được tạo lần đầu:

- `identity-db`: `docs/database/Identity & notification/identity-service-schema.sql` và seed.
- `inventory-db`: `docs/database/inventory/inventory-schema.sql` và seed.
- `sales-db`: `docs/database/sales-and-warranty/sales-schema.sql` được chạy tự động. File `sales-seed.sql` chỉ được mount vào container tại `/seed/sales-seed.sql`, không tự động chạy.
- `postgres`: database dùng chung cho Service Repair; Flyway của Service Repair tạo migration repair khi service khởi động.

Không cần chạy `docker cp`, `psql` hoặc `npm run db:init` khi dùng toàn bộ stack Docker.

> Các file SQL trong thư mục `docker-entrypoint-initdb.d` chỉ chạy khi database volume còn mới. Nếu volume đã tồn tại, Docker sẽ giữ dữ liệu hiện tại và không tự chạy lại schema/seed.

> Không dùng `docker compose down -v` nếu cần giữ dữ liệu product, user, order hoặc inventory. Lệnh này xóa các database volume.

## 4. Chạy frontend web

Mở PowerShell khác:

```powershell
cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare\frontend\web"
npm install
```

Nếu chưa có file `.env`, tạo từ file mẫu:

```powershell
Copy-Item .env.example .env
```

Frontend cần cấu hình Gateway:

```dotenv
VITE_API_GATEWAY_URL=http://localhost:8083
```

Khởi động Vite:

```powershell
npm run dev -- --host 127.0.0.1
```

Mở địa chỉ Vite in ra trong terminal, thường là:

```text
http://127.0.0.1:5173/shop
```

Giữ terminal Vite mở trong lúc sử dụng. Nhấn `Ctrl+C` để dừng frontend.

Kiểm tra TypeScript và build production:

```powershell
npm run build
```

Chạy test frontend:

```powershell
npm test
```

## 5. Kiểm tra các endpoint chính

Sau khi Docker Compose đã chạy, có thể kiểm tra:

```powershell
Invoke-WebRequest http://localhost:8083/api/catalog/products
Invoke-WebRequest http://localhost:8083/api/catalog/product_variants
Invoke-WebRequest http://localhost:8083/api/catalog/product_prices
Invoke-WebRequest http://localhost:8083/api/inventory/api/v1/warehouses
Invoke-WebRequest http://localhost:8083/api/inventory/api/v1/inventory
Invoke-WebRequest http://localhost:8083/api/inventory/api/v1/inventory/transactions
```

Các resource của Inventory Service được chia thành ba nhóm endpoint cố định:

**Catalog**

```text
/api/catalog/categories
/api/catalog/products
/api/catalog/product_variants
/api/catalog/product_prices
```

**Inventory**

```text
/api/inventory/api/v1/warehouses
/api/inventory/api/v1/inventory
/api/inventory/api/v1/inventory/transactions
```

**Procurement**

```text
/api/procurement/suppliers
/api/procurement/purchase_orders
/api/procurement/purchase_order_items
```

Mỗi resource hỗ trợ `GET collection`, `GET /{id}`, `POST`, `PUT /{id}` và
`DELETE /{id}`. Riêng `POST /api/v1/inventory/transactions` là nghiệp vụ
nhập/xuất kho, tự động cập nhật tồn kho và ghi lịch sử giao dịch.

Swagger UI của Inventory:

```text
http://localhost:8082/swagger-ui/index.html
```

OpenAPI của các service có thể xem tại endpoint `/v3/api-docs` tương ứng nếu service đó expose Springdoc.

## 6. Chạy backend thủ công bằng Maven

Chỉ dùng phần này khi không muốn chạy các service backend bằng Docker. Có thể vẫn dùng container `postgres` dùng chung:

```powershell
cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare"
docker compose -f infrastructure\docker-compose.yml up -d postgres
```

### 6.1. Chuẩn bị database dùng chung

Trong chế độ Maven thủ công, Identity, Inventory và Sales có thể dùng database `retailcare` trên PostgreSQL host port `5432`. Cần nạp đúng schema một lần vào database đó.

Lấy container PostgreSQL:

```powershell
$pg = docker compose -f infrastructure\docker-compose.yml ps -q postgres
```

Nạp schema Identity và Inventory:

```powershell
docker cp "docs\database\Identity & notification\identity-service-schema.sql" "${pg}:/tmp/identity-service-schema.sql"
docker exec $pg psql -v ON_ERROR_STOP=1 -U retailcare -d retailcare -f /tmp/identity-service-schema.sql

docker cp "docs\database\inventory\inventory-schema.sql" "${pg}:/tmp/inventory-schema.sql"
docker exec $pg psql -v ON_ERROR_STOP=1 -U retailcare -d retailcare -f /tmp/inventory-schema.sql
```

Khởi tạo các bảng Sales bằng initializer:

```powershell
cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare\frontend\web"
$env:PGHOST = "localhost"
$env:PGPORT = "5432"
$env:PGDATABASE = "retailcare"
$env:PGUSER = "retailcare"
$env:PGPASSWORD = "retailcare"
npm run db:init
```

Không chạy `docs\database\merge_database.sql` cùng với các schema riêng ở trên vì file đó chứa các bảng có thể trùng tên.

### 6.2. Identity Service

Mở PowerShell riêng:

```powershell
cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare\backend\identity-service"
$env:SERVER_PORT = "8081"
$env:DB_URL = "jdbc:postgresql://localhost:5432/retailcare"
$env:DB_USERNAME = "retailcare"
$env:DB_PASSWORD = "retailcare"
mvn spring-boot:run
```

### 6.3. Inventory Service

```powershell
cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare\backend\inventory-service"
$env:SERVER_PORT = "8082"
$env:DB_URL = "jdbc:postgresql://localhost:5432/retailcare"
$env:DB_USERNAME = "retailcare"
$env:DB_PASSWORD = "retailcare"
mvn spring-boot:run
```

### 6.4. Sales Service

```powershell
cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare\backend\sales-service"
$env:SERVER_PORT = "8084"
$env:DB_URL = "jdbc:postgresql://localhost:5432/retailcare"
$env:DB_USERNAME = "retailcare"
$env:DB_PASSWORD = "retailcare"
mvn spring-boot:run
```

### 6.5. API Gateway

Khởi động Gateway sau khi các service phụ thuộc đã chạy:

```powershell
cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare\backend\api-gateway"
$env:SERVER_PORT = "8083"
$env:CATALOG_SERVICE_URL = "http://localhost:8082"
$env:INVENTORY_SERVICE_URL = "http://localhost:8082"
$env:SALES_SERVICE_URL = "http://localhost:8084"
$env:IDENTITY_SERVICE_URL = "http://localhost:8081"
$env:REPAIR_SERVICE_URL = "http://localhost:20052"
mvn spring-boot:run
```

### 6.6. Service Repair

Service Repair dùng database PostgreSQL chung `retailcare` và Flyway migration riêng:

```powershell
cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare\backend\service-repair"
$env:SERVER_PORT = "20052"
$env:SPRING_DATASOURCE_URL = "jdbc:postgresql://localhost:5432/retailcare"
$env:SPRING_DATASOURCE_USERNAME = "retailcare"
$env:SPRING_DATASOURCE_PASSWORD = "retailcare"
mvn spring-boot:run
```

Không dùng port `8083` cho Service Repair khi API Gateway cũng chạy ở `8083`.

## 7. Dừng hệ thống

Dừng toàn bộ Docker stack nhưng giữ nguyên volume và dữ liệu:

```powershell
docker compose -f infrastructure\docker-compose.yml down
```

Dừng tạm thời mà không xóa container/volume:

```powershell
docker compose -f infrastructure\docker-compose.yml stop
```

Chỉ xóa volume khi chắc chắn muốn xóa toàn bộ database local:

```powershell
docker compose -f infrastructure\docker-compose.yml down -v
```

## 8. Xử lý lỗi thường gặp

- **`npm` không được nhận diện:** cài Node.js LTS, mở PowerShell mới rồi kiểm tra lại `node --version` và `npm --version`.
- **Không tìm thấy package/module:** chạy `npm install` trong `frontend\web`.
- **Cổng `5173` đang được sử dụng:** chạy `npm run dev -- --port 5174` và mở URL mới được Vite in ra.
- **Frontend mở được nhưng không có dữ liệu:** kiểm tra `api-gateway`, `inventory-service`, database và biến `VITE_API_GATEWAY_URL`.
- **Lỗi CORS:** frontend phải gọi Gateway ở `http://localhost:8083`; kiểm tra Gateway và cấu hình CORS của các service.
- **Cổng `8080` bị chiếm:** đây là cổng Nginx scaffold trong Compose. Sales không dùng `8080`; Sales dùng `8084`.
- **Database không có bảng sau khi sửa schema:** kiểm tra volume cũ. Init script chỉ chạy tự động khi volume được tạo lần đầu. Không dùng `down -v` nếu cần giữ dữ liệu; hãy migrate schema riêng.
- **Docker không khởi động:** kiểm tra Docker Desktop, sau đó chạy `docker compose -f infrastructure\docker-compose.yml ps` và xem log bằng `docker compose -f infrastructure\docker-compose.yml logs`.
- **`mvn` không được nhận diện:** cài Java 21 và Maven 3.9+, thêm Maven `bin` vào `PATH`, rồi mở PowerShell mới.

## 9. Tài khoản và dữ liệu mẫu

Identity seed được chạy tự động khi `identity-db` được tạo lần đầu. Không dùng seed mẫu trên database có dữ liệu quan trọng nếu chưa kiểm tra nội dung trước.

Catalog product, price và inventory được lưu trong database của Inventory Service. Dữ liệu trong Docker volume sẽ được giữ lại sau `docker compose down` và sẽ mất khi dùng `docker compose down -v`.
