# Dữ liệu test chatbot

Dữ liệu để test tay Repair Assistant: 3 tài khoản, 2 khách hàng, 3 sản phẩm và 7 phiếu sửa chữa, mỗi phiếu ở một tình huống khác nhau.

| File | Nội dung |
|---|---|
| `docs/final/repair-seed-data.json` | Dữ liệu seed Repair và danh sách tài khoản để trang test (`frontend/test-assistant-web`) đăng nhập. |
| `seed.py` | Script reset rồi seed. |
| `config.json` | Địa chỉ stack: API Gateway, file compose, tên các container database. |
| `manual-test-cases.md` | Các test case, dùng đúng dữ liệu này. |

## Cần có

- [uv](https://docs.astral.sh/uv/). Script chỉ dùng thư viện chuẩn của Python; uv tự tải Python 3.12 nếu máy chưa có.
- Stack `retailcare` đang chạy trên máy này. Ở gốc repo: `docker compose --env-file .env -f infrastructure/docker-compose.yml up -d`

## Seed

```bash
cd test-data/chatbot
uv run seed.py
```

Mỗi lần chạy, script làm 2 bước:

1. **Xoá dữ liệu test cũ:** tài khoản test, khách hàng test, sản phẩm test, và mọi yêu cầu sửa chữa của khách test, do tài khoản test tạo hoặc cho thiết bị test. Bước này xoá cả những gì tạo ra lúc test, ví dụ yêu cầu mới ở case B3.1. Sau đó đặt lại bộ đếm mã, để lần seed sau ra đúng mã cũ.
2. **Seed lại từ đầu** qua API Gateway, nên dữ liệu đi qua kiểm tra nghiệp vụ như thật.

Cuối màn hình, script in bảng mã phiếu:

```
  WAITING            phiếu 7006   yêu cầu 9006   WAITING_FOR_CUSTOMER_APPROVAL
```

Trên stack chỉ có dữ liệu mẫu (phiếu 7001–7003), các phiếu test luôn là 7004–7010, khớp với `manual-test-cases.md`. Đã test một case làm đổi phiếu (có ⚠) mà muốn test lại thì chạy lại `uv run seed.py`.

## Lưu ý

- Script chỉ chạy khi `apiGatewayUrl` là localhost. Các bước xoá và các việc không có API (đổi role kỹ thuật viên, gắn khách hàng với tài khoản) chạy SQL qua `docker compose exec`, vào đúng database của stack.
- Script không xoá gì ngoài dữ liệu test (tìm theo tên tài khoản, SĐT khách, SKU và tên danh mục trong `docs/final/repair-seed-data.json`).
- Muốn đổi địa chỉ stack mà không sửa `config.json`, đặt biến môi trường `SEED_` + tên khoá viết hoa, ví dụ `SEED_API_GATEWAY_URL`.
- Lỗi thì script in khung đỏ nêu lý do rồi dừng. Hay gặp nhất: stack chưa chạy, hoặc sai tên container trong `config.json`.
- Quyết định và tradeoff: `docs/chatbot/ADR.md`, ADR-010 và ADR-037.
