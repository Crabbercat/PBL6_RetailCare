# Hướng dẫn chạy RetailCare

Hướng dẫn này dành cho Windows PowerShell. Frontend web có thể chạy độc lập; để các màn hình lấy dữ liệu thật, cần chạy thêm những backend mà màn hình đó sử dụng.

## 1. Yêu cầu

- Node.js 20 trở lên và npm 10 trở lên
- Java 21 và Maven 3.9 trở lên nếu chạy backend
- Docker Desktop nếu cần PostgreSQL qua Docker Compose

Kiểm tra Node.js và npm:

```powershell
node --version
npm --version
```

## 2. Chạy giao diện web

Mở PowerShell tại thư mục gốc dự án:

```powershell
cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare"
cd frontend\web
npm install
```

Nếu chưa có file `.env`, tạo từ mẫu:

```powershell
Copy-Item .env.example .env
```

Sau đó chạy máy chủ phát triển:

```powershell
npm run dev
```

Mở địa chỉ được Vite in ra trong terminal (thường là `http://localhost:5173`). Giữ terminal mở trong lúc sử dụng. Nhấn `Ctrl+C` để dừng.

Kiểm tra TypeScript và bản build production:

```powershell
npm run build
```

## 3. Kết nối backend khi phát triển

Frontend hiện gọi thẳng từ trình duyệt đến backend; chưa sử dụng API Gateway hay proxy của Vite. Mặc định:

- Sales: `http://localhost:8080`
- Inventory: `http://localhost:8082`

Đặt origin backend trong `frontend\web\.env` nếu chúng chạy ở host/cổng khác:

```dotenv
VITE_SALES_API_URL=http://localhost:8080
VITE_INVENTORY_API_URL=http://localhost:8082
```

Sau khi thay đổi `.env`, khởi động lại `npm run dev`. Backend cho phép CORS từ origin localhost để thử nghiệm local. Nếu backend chưa chạy, giao diện vẫn có thể mở nhưng các chức năng cần API sẽ không tải được dữ liệu thật.

## 4. Chuẩn bị công cụ backend

Cài Java 21 và Apache Maven 3.9 trở lên. Kiểm tra trong PowerShell:

```powershell
java --version
mvn --version
```

Nếu `mvn` chưa được nhận diện và máy có `winget`, cài Maven bằng:

```powershell
winget install --id Apache.Maven -e
```

Mở PowerShell mới rồi kiểm tra lại `mvn --version`. Nếu không dùng `winget`, cài Apache Maven và thêm thư mục `bin` của Maven vào `PATH`. Repository hiện không có Maven Wrapper (`mvnw`).

## 5. PostgreSQL và schema trong Docker

Các file trong `docs\database` là **schema SQL** (các bảng), không phải các database PostgreSQL riêng. Dùng một database `retailcare` do Compose tạo sẵn, rồi nạp các schema dịch vụ vào database đó. Đây cũng là database mặc định của Identity và Service Repair.

Khởi động riêng PostgreSQL (không khởi động Nginx vì cổng `8080` sẽ xung đột với Sales):

```powershell
cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare"
docker compose -f infrastructure\docker-compose.yml up -d
docker compose -f infrastructure\docker-compose.yml ps
$pg = docker compose -f infrastructure\docker-compose.yml ps -q
```

Compose tạo database `retailcare`, user `retailcare`, mật khẩu phát triển local `retailcare`, và publish PostgreSQL trên cổng `5432`. Nạp schema Identity và Inventory từ các file hiện hành:

```powershell
docker cp "docs\database\Identity & notification\identity-service-schema.sql" "${pg}:/tmp/identity-service-schema.sql"
docker exec $pg psql -v ON_ERROR_STOP=1 -U retailcare -d retailcare -f /tmp/identity-service-schema.sql

docker cp "docs\database\inventory\inventoryschema.sql" "${pg}:/tmp/inventoryschema.sql"
docker exec $pg psql -v ON_ERROR_STOP=1 -U retailcare -d retailcare -f /tmp/inventoryschema.sql
```

Tạo schema Sales bằng initializer của dự án (cần đã chạy `npm install` trong `frontend\web`):

```powershell
cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare\frontend\web"
$env:PGHOST = "localhost"
$env:PGPORT = "5432"
$env:PGDATABASE = "retailcare"
$env:PGUSER = "retailcare"
$env:PGPASSWORD = "retailcare"
npm run db:init
```

`sales-schema.sql` có thể nạp trong cùng database vì nó tạo các bảng Sales riêng. Initializer xác minh và tạo bảng còn thiếu, không xóa dữ liệu hiện có. Schema Identity và Inventory dùng `CREATE TABLE` thông thường; chỉ nạp một lần vào database mới, không chạy lại trên các bảng đã tồn tại.

`docs\database\merge_database.sql` là schema tổng hợp cũ, có nhiều bảng trùng tên với các schema dịch vụ. **Không chạy file này cùng với các schema Identity, Inventory, Sales ở trên.** File `identity-service-seed.sql` là dữ liệu mẫu tùy chọn, chứa thông tin/hash minh họa; không nạp nếu chưa xác nhận môi trường và dữ liệu mẫu phù hợp.

Dừng PostgreSQL khi không dùng:

```powershell
docker compose -f infrastructure\docker-compose.yml stop postgres
```

> Volume Docker giữ lại dữ liệu sau khi dừng container. Không xóa volume nếu cần giữ database.

## 6. Chạy Sales và Inventory cho giao diện web

Mỗi service chạy trong một terminal PowerShell riêng và để terminal mở. Các lệnh bên dưới kết nối đến database Compose `retailcare`.

### Sales (cổng 8080)

```powershell
cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare\backend\sales-service"
$env:DB_URL = "jdbc:postgresql://localhost:5432/retailcare"
$env:DB_USERNAME = "retailcare"
$env:DB_PASSWORD = "retailcare"
mvn spring-boot:run
```

Sales đặt `ddl-auto=validate`, nên phải chạy `npm run db:init` ở mục 5 trước khi khởi động service.

### Inventory (cổng 8082)

Đặt datasource từ biến môi trường để ghi đè cấu hình mặc định (hiện mặc định trỏ đến database `Inventory` và user `postgres`):

```powershell
cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare\backend\inventory-service"
$env:SPRING_DATASOURCE_URL = "jdbc:postgresql://localhost:5432/retailcare"
$env:SPRING_DATASOURCE_USERNAME = "retailcare"
$env:SPRING_DATASOURCE_PASSWORD = "retailcare"
mvn spring-boot:run
```

Inventory dùng `ddl-auto: none`; phải nạp `docs\database\inventory\inventoryschema.sql` vào database `retailcare` theo mục 5 trước khi sử dụng API.

### Chạy web cùng backend

Khi Sales và Inventory đã chạy, khởi động frontend theo mục 2. Trình duyệt gọi trực tiếp Sales `localhost:8080` và Inventory `localhost:8082`. Nếu dùng host/cổng khác, cập nhật `VITE_SALES_API_URL` và `VITE_INVENTORY_API_URL` trong `.env`, rồi khởi động lại Vite.

## 7. Các backend còn lại

Các service là ứng dụng Spring Boot riêng, không phải một Maven multi-module ở thư mục gốc. Chạy từng service trong terminal riêng sau khi cấu hình database:

- **Identity:** cổng mặc định `8081`; đặt datasource tới database Compose `retailcare` và user/password `retailcare`:

  ```powershell
  cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare\backend\identity-service"
  $env:DB_URL = "jdbc:postgresql://localhost:5432/retailcare"
  $env:DB_USERNAME = "retailcare"
  $env:DB_PASSWORD = "retailcare"
  mvn spring-boot:run
  ```

  Identity dùng `ddl-auto: validate`; nạp `identity-service-schema.sql` theo mục 5 trước khi khởi chạy.
- **Service Repair:** cần PostgreSQL `retailcare`; đặt cổng cố định để dễ truy cập vì cấu hình hiện tại chọn cổng ngẫu nhiên:

  ```powershell
  cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare\backend\service-repair"
  $env:SERVER_PORT = "8083"
  mvn spring-boot:run
  ```

  Cấu hình datasource mặc định ở `src\main\resources\application.yml`. Flyway chạy migration khi service khởi động; không chạy trên database dùng chung có dữ liệu quan trọng nếu chưa sao lưu.
- **API Gateway:** hiện chưa được frontend sử dụng. Chỉ chạy khi cần thử riêng scaffold gateway; đặt cổng cố định:

  ```powershell
  cd "E:\SV\NAM4-KY1\5. PBL6\PBL6_RetailCare\backend\api-gateway"
  $env:SERVER_PORT = "8084"
  mvn spring-boot:run
  ```

Để dừng mỗi service, nhấn `Ctrl+C` trong terminal tương ứng.

## 8. Xử lý lỗi thường gặp

- **`npm` không được nhận diện:** cài Node.js LTS, đóng/mở lại terminal, rồi chạy lại `node --version` và `npm --version`.
- **Không tìm thấy package/module:** chạy `npm install` bên trong `frontend\web`.
- **Cổng 5173 đang được sử dụng:** chạy `npm run dev -- --port 5174` và mở URL Vite hiển thị.
- **Trang mở được nhưng không có dữ liệu hoặc báo CORS:** xác nhận backend đang chạy, địa chỉ trong `.env` đúng; hai backend cần được build/chạy lại để nhận cấu hình CORS cho phát triển.
- **`mvn` không được nhận diện:** cài Apache Maven, thêm thư mục `bin` vào `PATH`, rồi mở terminal mới. Java 21 có thể được kiểm tra bằng `java --version`.
- **Backend không kết nối được database:** xác nhận PostgreSQL đang chạy (`docker compose ps`), database đúng tên/case, cổng và credentials khớp cấu hình service.
- **Cổng 8080 đã được dùng:** Nginx trong Compose cũng chiếm cổng `8080`. Chỉ chạy `docker compose up -d postgres` như hướng dẫn, hoặc dừng Nginx trước khi chạy Sales.
