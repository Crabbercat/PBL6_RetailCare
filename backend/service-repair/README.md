# Repair Service

Hướng dẫn chạy các script trong `scripts/`. Mọi lệnh chạy từ thư mục `backend/service-repair/`.

## Chuẩn bị

- Docker (Docker Desktop hoặc Docker Engine có `docker compose`) đang chạy. Không cần cài Java hay Maven.
- Cấu hình nằm trong `config.yml` (port, thông tin database, ...). Biến cùng tên đặt trong shell sẽ ghi đè giá trị
  trong file.
- Mỗi script có 3 bản, chọn theo shell đang dùng:

  | Shell | Cách gọi |
  |---|---|
  | bash (Linux, macOS, Git Bash) | `scripts/<tên>.sh` |
  | zsh (macOS) | `scripts/<tên>.zsh` |
  | PowerShell (Windows) | `.\scripts\<tên>.ps1` |

  Nếu PowerShell chặn script, chạy: `powershell -ExecutionPolicy Bypass -File .\scripts\<tên>.ps1`.

Các ví dụ bên dưới dùng bản `.sh`.

## Tóm tắt

| Mục đích | Bật | Tắt |
|---|---|---|
| Chạy service thật | `scripts/run-service.sh` | `scripts/stop-service.sh` |
| Chạy toàn bộ test | `scripts/run-tests.sh` | tự tắt khi chạy xong |
| Chạy mock API (Microcks) | `scripts/run-mock.sh` | `scripts/stop-mock.sh` |
| Kiểm tra mock đang chạy | `scripts/test-mock.sh` | không cần |

## Chạy service

Service dùng chung PostgreSQL của stack Docker chung tại
`infrastructure/docker-compose.yml`. Chạy toàn bộ stack từ thư mục gốc của repo:

```sh
docker compose -f infrastructure/docker-compose.yml up --build -d
```

- API: `http://localhost:20052/api/repair-service/v1`
- Health: `http://localhost:20052/actuator/health`
- Swagger UI: `http://localhost:20052/swagger-ui/index.html`
- OpenAPI: `http://localhost:20052/v3/api-docs`
- Xem log: `docker compose -f infrastructure/docker-compose.yml logs -f service-repair`
- Tắt toàn bộ stack: `docker compose -f infrastructure/docker-compose.yml down`

## Chạy test

```sh
scripts/run-tests.sh
```

Script tự dựng một stack riêng (PostgreSQL tạm thời, service ở port ngẫu nhiên), lần lượt chạy:

1. Build và khởi động service
2. `mvn verify`
3. Postman `src/test/resources/postman/collection-v1.json` bằng newman

Cuối cùng in bảng tổng kết và tự xoá toàn bộ stack test, kể cả khi bị ngắt bằng Ctrl+C. Không cần bật database dùng
chung, và có thể chạy song song với `run-service`. Mã thoát khác 0 nếu có bước thất bại.

## Chạy mock API

Mock được Microcks sinh ra từ các example trong `src/main/resources/openapi/v1/openapi-v1.yaml`. Không cần database,
không cần build Java. Dùng khi bên gọi (ví dụ Orchestrator) cần API Repair Service trước khi service thật hoàn thiện.

```sh
scripts/run-mock.sh
```

- API: `http://localhost:20053/rest/Repair+Service+API/1.0.0`
  (khác base path `/api/repair-service/v1` của service thật)
- Giao diện Microcks: `http://localhost:20053`
- Sửa `openapi-v1.yaml` xong thì chạy lại `scripts/run-mock.sh` để nạp lại mock.
- Tắt: `scripts/stop-mock.sh`

Mock trả về example cố định, không lưu trạng thái. Chọn response như sau:

| Request | Response |
|---|---|
| `repair_id` / `request_id` bất kỳ | thành công (200) |
| `repair_id` = 9403, 9404, 9409, 9422, 9500 | lỗi có mã HTTP tương ứng |
| `request_id` = 1403, 1404, 1500 | lỗi có mã HTTP tương ứng |
| `POST /service-requests` với `items: []` | 422, còn lại 201 |
| `GET /service-requests?customer_id=500` | 500, còn lại 200 |

Ví dụ:

```sh
curl http://localhost:20053/rest/Repair+Service+API/1.0.0/repair-records/9001
curl http://localhost:20053/rest/Repair+Service+API/1.0.0/repair-records/9404
```

## Kiểm tra mock

```sh
scripts/test-mock.sh
```

Chạy `src/test/resources/postman/collection-v1-mock.json` (mỗi endpoint một request thành công) vào mock đang chạy.
Script không tự bật mock: nếu mock chưa chạy thì báo lỗi và nhắc chạy `scripts/run-mock.sh`.

Collection này cũng mở được trong Postman; `baseUrl` mặc định trỏ vào `http://localhost:20053`.
