# Trợ lý sửa chữa – trang riêng

Trang chatbot độc lập (`docs/chatbot/detailed-spec.md` mục 15). Không sửa file nào của `frontend/web`.

```
src/
  modules/assistant/        # module chatbot, sau này chuyển nguyên vào frontend/web
    contract/               # interface mục 3.2, chỉ có kiểu
    core/                   # LangGraph.js, executor của 9 tool + 2 tool tra cứu, kiểm tra tham số, client Gateway, controller
    ui/                     # React, chỉ import từ contract
    index.ts                # createAssistant(), kiểu
  app/                      # vỏ của trang test: chọn tài khoản test, AssistantHost, header
test-data/                  # seed-data.json (tài khoản và kịch bản test), seed.mjs (seed vào stack local)
```

## Chạy

```bash
npm install
npm run dev                  # http://localhost:5174
```

Cấu hình nằm trong `config.json` (`apiGatewayUrl`, `assistantUrl`, `mainWebUrl`, `testAccountsFile`); biến môi trường cùng tên viết `UPPER_SNAKE_CASE` (`API_GATEWAY_URL`…) ghi đè khi được đặt. Thiếu hay sai khóa thì `npm run dev` / `npm run build` dừng ngay và in khung lỗi đỏ; code không có giá trị mặc định.

Đây là trang test nên **không có form đăng nhập và không có chế độ dữ liệu giả**: màn đầu là các nút tài khoản test, bấm là đăng nhập thật qua Identity. Danh sách tài khoản (tên, mật khẩu) đọc từ file mà `testAccountsFile` trỏ tới (`test-data/seed-data.json`), nên chỉ nằm một chỗ. Mật khẩu test được đưa vào bundle của trang: chỉ dùng trang này với stack local.

Cần stack `retailcare` (API Gateway cổng 8100) và `backend/assistant-gateway` (cổng 8090) đã trỏ tới một API model chat (xem README của Gateway). Rồi seed tài khoản và dữ liệu test:

```bash
node test-data/seed.mjs          # tạo cái còn thiếu, dùng lại cái đã có; in bảng mã và lưu test-data/seed-ids.json
node test-data/seed.mjs --new    # thêm một bộ kịch bản mới (test làm phiếu đổi trạng thái)
```

Script đi qua API Gateway cho mọi thứ có API: đăng ký tài khoản, khách hàng (Sales), catalog, yêu cầu sửa chữa và mọi lần đổi trạng thái phiếu (KTV nhận việc, ghi chẩn đoán, khách quyết định, hoàn tất), nên dữ liệu qua kiểm tra nghiệp vụ như thật. Chỉ hai việc không có API thì ghi bằng SQL qua `docker compose exec`: role STAFF của kỹ thuật viên (Identity) và gắn khách Sales với tài khoản. Script từ chối chạy nếu `stack.apiGatewayUrl` không phải localhost. Test case dùng dữ liệu này: `docs/chatbot/manual-test-cases.md`.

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
npm test        # vitest (gồm so khớp hợp đồng tool của Gateway và executor với openapi-v1.yaml của Repair) và node --test test-data/ (script seed)
npm run build
```

Bundle của module (LangGraph.js + LangChain) khoảng 1,1 MB (≈ 310 KB gzip), tách thành chunk nạp lười nên không nằm trong bundle chính.
