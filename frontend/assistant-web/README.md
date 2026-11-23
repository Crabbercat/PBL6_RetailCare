# Trợ lý sửa chữa – trang riêng

Trang chatbot độc lập (`docs/chatbot/detailed-spec.md` mục 15). Không sửa file nào của `frontend/web`.

```
src/
  modules/assistant/        # module chatbot, sau này chuyển nguyên vào frontend/web
    contract/               # interface mục 3.2, chỉ có kiểu
    core/                   # LangGraph.js, executor của 9 tool + 2 tool tra cứu, kiểm tra tham số, client Gateway, controller
    mock/                   # createMockAssistant(): chạy không cần backend
    ui/                     # React, chỉ import từ contract
    index.ts                # createAssistant(), createMockAssistant(), kiểu
  app/                      # vỏ của trang riêng: đăng nhập, AssistantHost, header
```

## Chạy

```bash
npm install
npm run dev                  # http://localhost:5174
```

Cấu hình nằm trong `config.json` (`apiGatewayUrl`, `assistantUrl`, `mainWebUrl`); biến môi trường cùng tên viết `UPPER_SNAKE_CASE` (`API_GATEWAY_URL`…) ghi đè khi được đặt. Trang không có bí mật nên không dùng `.env`. Thiếu hay sai khóa thì `npm run dev` / `npm run build` dừng ngay và in khung lỗi đỏ; code không có giá trị mặc định.


- **Không cần backend:** ở màn hình đăng nhập chọn "Dữ liệu giả – Kỹ thuật viên/Khách hàng".
- **Chạy thật:** cần stack `retailcare` (API Gateway cổng 8100) để đăng nhập và gọi API Repair, cùng `backend/assistant-gateway` (cổng 8090) với model chạy bằng Ollama local (xem README của Gateway). Tài khoản thử: `TEST_ACCOUNTS.md`.

## Hành vi chính

- Định nghĩa tool (mô tả, tham số) là hợp đồng của Gateway (`backend/assistant-gateway/contract/tools.json`): Gateway tự đưa cho model, và trả cho trang này qua `GET /config`. Trang này không gửi tool nào; nó kiểm tra tham số theo hợp đồng rồi chạy executor cùng tên (`core/tools.ts`, `core/argsSchema.ts`).
- Mức tính năng lấy từ Gateway: `MVP` không có tool; `GOAL_R` chỉ tool đọc; `GOAL` thêm tool ghi. Tài khoản khách hàng chưa gắn hồ sơ khách gửi `X-Assistant-Tools: none`.
- Kỹ thuật viên có thêm 2 tool đọc để tạo yêu cầu (spec P3/P4): `search_customers` (Sales, tìm theo tên/SĐT/email) và `search_product_variants` (catalog, lọc ở client không phân biệt dấu). Nhiều kết quả thì trợ lý hỏi người dùng chọn.
- Tool ghi luôn dừng ở thẻ xác nhận; chỉ chạy khi bấm **Xác nhận**. Gõ "ok" trong chat chỉ làm thẻ hết hạn. Thẻ hết hạn sau 10 phút.
- `created_by`, `updated_by`, `customer_id` do mã nguồn điền từ phiên đăng nhập; model có gửi cũng bị bỏ.
- `Idempotency-Key` sinh lúc bấm Xác nhận, dùng lại khi thử lại do lỗi 5xx/mạng.
- Tối đa 6 lần gọi LLM mỗi lượt; LLM chờ tối đa 60 giây, API 15 giây.
- Hội thoại giữ trong `sessionStorage` (`assistant:conversation:<userId>`), xoá khi đăng xuất.

## Gắn vào frontend/web sau này

Chép `src/modules/assistant/` sang `frontend/web/src/modules/assistant/`, viết một `AssistantHost` dùng `authFetch` và phiên `retailcare.session`, rồi nạp lười bằng `import()` khi mở khung chat. Lõi và giao diện không phải sửa.

## Test

```bash
npm test        # gồm test so khớp hợp đồng tool của Gateway và executor với backend/service-repair/.../openapi-v1.yaml
npm run build
```

Bundle của module (LangGraph.js + LangChain) khoảng 1,1 MB (≈ 310 KB gzip), tách thành chunk nạp lười nên không nằm trong bundle chính.
