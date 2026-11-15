# Assistant Gateway

Lớp backend mỏng của Repair Assistant (`docs/chatbot/detailed-spec.md` mục 6), đứng trước model chat. Hiện model chạy bằng Ollama local; sau này chuyển sang Modal (`chatbot-api-deploy/`) chỉ bằng cách đổi biến môi trường.

Gateway làm:

- xác minh JWT bằng `JWT_SECRET` dùng chung với API Gateway, lấy `user_id`/`role_id` từ token (không tin vai trò do client khai);
- giới hạn tần suất theo người dùng; giới hạn số và độ dài tin nhắn;
- bỏ mọi message `system` do client gửi, chèn system prompt theo vai trò + toàn bộ KB (MVP-a);
- chỉ chuyển cho model các tool hợp với vai trò và mức tính năng (`FEATURE_LEVEL`);
- chuyển tiếp stream NDJSON của Ollama (định dạng `@langchain/ollama` đọc được);
- khi model lỗi hoặc quá `FIRST_BYTE_TIMEOUT_MS`: dùng model CPU dự phòng ở mức MVP nếu có cấu hình, nếu không trả `503 UNAVAILABLE`;
- ghi log tương tác để fine-tune (mục 7): chỉ ghi nội dung khi người dùng đồng ý, mã người dùng được băm có khoá, không bao giờ ghi token.

Gateway không gọi API nghiệp vụ và không giữ state hội thoại.

## API (`/api/assistant/v1`, đều cần `Authorization: Bearer <access token>`)

| Endpoint | Mô tả |
|---|---|
| `POST /chat` | Body theo Ollama `/api/chat` (`messages`, `tools`). Header `X-Conversation-Id`. Trả stream NDJSON, header `X-Correlation-Id`, `X-Assistant-Feature-Level` |
| `GET /config` | `role`, `feature_level`, `prompt_version`, `consent`, `llm_status`. Đồng thời gọi `GET /api/tags` của Modal để làm ấm container |
| `PUT /consent` | `{ "granted": true \| false }` |
| `POST /events` | Tín hiệu chất lượng: `type` ∈ `rating`, `action`, `api_result`, `follow_up` |
| `GET /healthz` | Không cần token |

## Chạy với Ollama local (hiện tại)

Modal chưa dùng được, nên model chat chạy bằng Ollama trên máy dev. Ollama cài thẳng trên macOS (Homebrew) tự dùng Apple Metal; Ollama trong Docker trên Mac chỉ có CPU.

```bash
ollama serve                      # nếu chưa chạy
ollama pull qwen3:4b-instruct     # 2.5 GB, không "suy nghĩ" nên trả lời nhanh
```

Biến môi trường cho model local (đặt trong `.env`):

| Biến | Gateway chạy bằng `npm run dev` | Gateway chạy trong Docker |
|---|---|---|
| `LLM_BASE_URL` | `http://localhost:11434` | `http://host.docker.internal:11434` |
| `LLM_API_KEY` | để trống | để trống |
| `CHAT_MODEL` | `qwen3:4b-instruct` | `qwen3:4b-instruct` |
| `CHAT_THINK` | không đặt | không đặt |

Không dùng tag `qwen3:4b`: đó là bản luôn suy nghĩ, với `think=false` nó vẫn suy nghĩ và đổ phần suy nghĩ vào câu trả lời, mỗi lượt mất ~16 giây.

Muốn chạy Ollama CPU trong Docker thay vì bản native: `docker compose --profile cpu up -d`, `docker compose exec ollama ollama pull qwen3:4b-instruct`, rồi đặt `LLM_BASE_URL=http://ollama:11434`.

```bash
cp .env.example .env                  # sửa theo bảng trên, điền LOG_HASH_SECRET
docker compose up -d --build          # cổng 8090
# hoặc không Docker:
npm install && set -a && . ./.env && set +a && npm run dev
```

Khi Modal sẵn sàng: đổi `LLM_BASE_URL` sang URL Modal và điền `LLM_API_KEY` (xem `chatbot-api-deploy/README.md`). Không phải sửa mã.

### Đo thử trên MacBook M2 16 GB với `qwen3:4b-instruct` (2026-11-15)

| Tình huống | Kết quả | Thời gian |
|---|---|---|
| Hỏi các trạng thái của phiếu (lượt đầu, gồm nạp model) | Đúng, đủ 8 trạng thái | 18 s |
| "Phiếu 9001 đang ở trạng thái nào?" | Gọi đúng `get_repair_record`, trả lời đúng | 2,8 s |
| Câu hỏi ngoài phạm vi | Từ chối bằng tiếng Việt | 1,3 s |
| "Ghi chẩn đoán phiếu 9001 … 1,5 triệu" | **Không gọi tool ghi**, chỉ bảo người dùng tự kiểm tra trạng thái | 2–4 s |

Model 4B đủ cho MVP và Goal-R; với Goal (tool ghi) cần model lớn hơn (`qwen3:8b` theo spec 9.1) hoặc fine-tune bằng dữ liệu ở mục 7.

### Đo thử cùng máy với `qwen3:8b`, `CHAT_THINK=false`, `FEATURE_LEVEL=GOAL` (2026-11-16)

| Tình huống | Kết quả | Thời gian |
|---|---|---|
| Nạp model lần đầu | 52 s, **quá `FIRST_BYTE_TIMEOUT_MS` mặc định 45 s** nên lượt đó trả `503` | 52 s |
| "Ghi chẩn đoán phiếu 9001: hỏng IC nguồn, sửa không bảo hành, chi phí 1,5 triệu" (lượt đầu sau khi nạp) | Gọi `record_diagnosis` với `type=REPAIR`, `cost=1500000`; thẻ xác nhận đúng; bấm Xác nhận thì PUT chạy, model báo kết quả | 32 s + 5 s |
| "Phiếu 9001 chẩn đoán xong: màn hình hỏng, có bảo hành, chi phí 0" (2 lần) | Cả 2 lần ra thẻ `record_diagnosis` với `type=WARRANTY`, `cost=0` | 3–4 s |
| "Phiếu 9001 đang ở trạng thái nào?" | Gọi `get_repair_record`, trả lời đúng | 4,7 s |
| Hỏi các trạng thái của phiếu | Đúng đủ 8 trạng thái | 7,4 s |
| Câu hỏi ngoài phạm vi | Từ chối bằng tiếng Việt | 5,2 s |

Chạy với stack `retailcare` thật (`infrastructure/docker-compose.yml`, đăng nhập `test.staff`, `JWT_SECRET` mặc định của dev):

| Tình huống | Kết quả | Thời gian |
|---|---|---|
| "Phiếu 7002 đang ở trạng thái nào?" (lượt đầu) | Gọi `get_repair_record`, đúng "Đang chẩn đoán" | 38 s |
| "Yêu cầu 9001 gồm những thiết bị nào?" | Gọi `get_service_request`, trả lời đúng | 14 s |
| Ghi chẩn đoán phiếu 7002 khi phiếu giao cho kỹ thuật viên khác | Thẻ đúng; bấm Xác nhận thì API trả `403`, trợ lý báo không phải kỹ thuật viên được giao | 15 s + 15 s |
| Ghi chẩn đoán phiếu 7002 sau khi giao cho `test.staff` | Thẻ đúng; bấm Xác nhận thì phiếu chuyển sang `WAITING_FOR_CUSTOMER_APPROVAL`, lịch sử ghi `updated_by` là người đăng nhập | 14 s + 19 s |

Lưu ý: seed của Identity chỉ có hash mật khẩu giả, tài khoản trong `TEST_ACCOUNTS.md` không có sẵn. Khi thử đã tạo bằng `POST /api/v1/identity/auth/register` rồi đổi `role_id` của `test.staff` thành 3 trong DB local.

Dùng `qwen3:8b` (5,2 GB, cần khoảng 5,7 GB RAM/VRAM khi chạy) nếu muốn bật Goal. Trên máy dev nên nạp model trước (`ollama run qwen3:8b ""`) hoặc đặt `FIRST_BYTE_TIMEOUT_MS=90000`, vì `GET /api/tags` lúc mở khung chat không nạp model của Ollama local.

Frontend (`frontend/assistant-web`) đọc `VITE_ASSISTANT_URL=http://localhost:8090`.

## Knowledge base và prompt

- `kb/**.md`: front-matter `audience` (`CUSTOMER` | `TECHNICIAN` | `ALL`) và `status`. File `status: EMPTY` hoặc thân rỗng bị bỏ qua. Các file chính sách, hướng dẫn web và FAQ đang trống, bổ sung sau rồi đổi `status: PUBLISHED`.
- `prompts/<PROMPT_VERSION>/`: `common.md`, `technician.md`, `customer.md`.
- Nạp lại không cần khởi động lại: `docker compose kill -s HUP assistant-gateway`.

## Log

Trong volume `/data` (dev: `DATA_DIR`), file JSONL theo ngày: `llm_calls-*.jsonl`, `events-*.jsonl`, `conversations-*.jsonl` (chỉ người đồng ý), `ops-*.jsonl` (số liệu vận hành, không có nội dung). File cũ hơn `LOG_RETENTION_DAYS` (mặc định 180) bị xoá mỗi ngày. Đồng ý của người dùng lưu ở `consent.json`.

## Test

```bash
npm test
```

## Ghi chú so với spec

- Mức tính năng mặc định là `MVP`. Chỉ bật `GOAL` (tool ghi) ở dev cho tới khi Repair Service lấy danh tính từ header tin cậy (P1).
- Ánh xạ vai trò (P2, còn mở): ADMIN, MANAGER, STAFF → Kỹ thuật viên; CUSTOMER → Khách hàng. Giống bảng ở `frontend/assistant-web/src/modules/assistant/core/repair.ts`.
- Chưa làm MVP-b (RAG): KB hiện chỉ khoảng vài nghìn token nên nhồi thẳng vào prompt.
- Kiểm tra sức khoẻ Modal không chạy định kỳ (gọi định kỳ sẽ giữ container sống và tốn tín dụng): Gateway làm ấm khi người dùng mở khung chat và suy ra trạng thái từ kết quả từng lượt chat.
