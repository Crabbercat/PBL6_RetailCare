# Repair Service

Hướng dẫn chạy Repair Service và test. Các lệnh `scripts/...` chạy từ thư mục `backend/service-repair/`.

## Chuẩn bị

- Docker (Docker Desktop hoặc Docker Engine có `docker compose`) đang chạy. Không cần cài Java hay Maven.
- Biến môi trường theo cùng cách với các service khác: compose dùng `${BIẾN:-mặc định}`. Không đặt gì thì
  dùng giá trị mặc định; muốn đổi thì đặt biến trong shell hoặc trong `infrastructure/.env`:

  | Biến | Mặc định | Ý nghĩa |
  |---|---|---|
  | `REPAIR_SERVICE_PORT` | `8085` | Port trên máy và trong container của service thật |
  | `REPAIR_DB_NAME` / `REPAIR_DB_USER` / `REPAIR_DB_PASSWORD` | `retailcare` | Database dùng chung, phải khớp với `postgres` của `infrastructure` |

- Mỗi script có 2 bản, chọn theo hệ điều hành:

  | Shell | Cách gọi |
  |---|---|
  | bash hoặc zsh (macOS, Linux, Git Bash) | `scripts/<tên>.sh` |
  | PowerShell (Windows) | `.\scripts\<tên>.ps1` |

  Nếu PowerShell chặn script, chạy: `powershell -ExecutionPolicy Bypass -File .\scripts\<tên>.ps1`.

Các ví dụ bên dưới dùng bản `.sh`.

## Tóm tắt

| Mục đích | Bật | Tắt | Port |
|---|---|---|---|
| Chạy service thật | `docker compose -f infrastructure/docker-compose.yml up --build -d` | `docker compose -f infrastructure/docker-compose.yml down` | 8085 |
| Chạy toàn bộ test | `scripts/run-tests.sh` | tự tắt khi chạy xong | không mở port |
| Xóa dữ liệu Repair trong database dùng chung | `scripts/reset-db.sh` | | |

## Chạy service

Service được khai báo trực tiếp trong stack chung `infrastructure/docker-compose.yml` (service `service-repair`),
giống các service khác. Stack chung cung cấp PostgreSQL `postgres` (database `retailcare`), và service chỉ khởi động
sau khi `postgres` sẵn sàng. Chạy từ thư mục gốc của repo:

```sh
# Toàn bộ stack
docker compose -f infrastructure/docker-compose.yml up --build -d

# Hoặc chỉ Repair Service (tự bật kèm postgres)
docker compose -f infrastructure/docker-compose.yml up --build -d service-repair
```

- API: `http://localhost:8085/api/repair-service/v1`. Mọi request cần header `X-RetailCare-User-Id` và
  `X-RetailCare-Role-Id` (API Gateway tự chèn sau khi xác minh token); gọi thẳng service thì tự thêm, ví dụ
  `curl -H 'X-RetailCare-User-Id: 7' -H 'X-RetailCare-Role-Id: 3' .../service-requests`. Thiếu header thì 401.
  Vì service tin hai header này, cổng của service không được mở ra ngoài mạng nội bộ.
- Quyền của Customer được kiểm tra với Sales (`GET /api/customers/{id}` của `sales-service`, đặt bằng
  `SALES_SERVICE_URL`, mặc định `http://sales-service:8084` trong mạng `retailcare`). Sales không chạy thì request
  của Customer trả 500, không bao giờ được cho qua.
- Health: `http://localhost:8085/actuator/health`
- Swagger UI (hiển thị chính contract `openapi-v1.yaml`): `http://localhost:8085/swagger-ui/index.html`
- Contract: `http://localhost:8085/v1/openapi-v1.yaml`; tài liệu springdoc sinh từ code: `http://localhost:8085/v3/api-docs`
- Xem log: `docker compose -f infrastructure/docker-compose.yml logs -f service-repair`
- Build lại sau khi sửa code: chạy lại lệnh `up --build -d service-repair`
- Tắt riêng service: `docker compose -f infrastructure/docker-compose.yml stop service-repair`
- Tắt toàn bộ stack: `docker compose -f infrastructure/docker-compose.yml down`

## Reset database

Xóa toàn bộ bảng của Repair Service (kể cả lịch sử Flyway `repair_service_flyway_history`) trong database dùng chung
`retailcare`, để lần khởi động sau Flyway tạo lại schema từ đầu. Bảng của các service khác không bị đụng tới.

```sh
# postgres của infrastructure phải đang chạy
docker compose -f infrastructure/docker-compose.yml up -d postgres

backend/service-repair/scripts/reset-db.sh          # hỏi xác nhận trước khi xóa; thêm --yes để bỏ qua (-Yes với .ps1)

# Khởi động lại service, Flyway tạo lại các bảng
docker compose -f infrastructure/docker-compose.yml up -d service-repair
```

Script dừng `service-repair` trước khi xóa và dùng `REPAIR_DB_NAME` / `REPAIR_DB_USER` nếu có đặt.

## Chạy test

```sh
scripts/run-tests.sh
```

Script dựng stack riêng từ `compose.test.yaml` (project `service-repair-test`), lần lượt chạy:

1. Lint contract `openapi-v1.yaml` bằng Redocly (lỗi thì bước này thất bại, cảnh báo chỉ in ra)
2. Build và khởi động service trên PostgreSQL tạm `repair-test-db` (dữ liệu nằm trong RAM)
3. `mvn verify`: unit test (`*Test`, không cần database) rồi integration test (`*IT`, chạy toàn bộ ứng dụng trên
   `repair-test-db`: ghi nhiều bảng, khóa dòng, rollback, idempotency khi gửi đồng thời, đối chiếu mọi request và
   response với contract)
4. API test: Postman `src/test/resources/postman/collection-v1.json` bằng newman, gọi service ở bước 2

Cuối cùng in bảng tổng kết và tự xoá toàn bộ stack test, kể cả khi bị ngắt bằng Ctrl+C. Stack test không mở port
nào ra máy và không dùng database chung, nên chạy song song được với stack `infrastructure`. Mã thoát khác 0 nếu có
bước thất bại.
