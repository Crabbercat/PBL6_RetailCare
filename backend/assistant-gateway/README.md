# Assistant Gateway

Lớp backend mỏng của Repair Assistant (`docs/chatbot/detailed-spec.md` mục 6), đứng trước model chat, viết bằng Go (chỉ thư viện chuẩn; không có dependency ngoài). Model chat là bất kỳ endpoint Ollama nào: Ollama cài trên máy, hoặc dựng bằng `chatbot-api-deploy/` (`local` Docker, `colab`, `modal`). `scripts/connect-llm.sh` ghi model, URL và khoá của nó vào `llm-api/config.json`.

Gateway làm:

- xác minh JWT bằng `JWT_SECRET` dùng chung với API Gateway, lấy `user_id`/`role_id` từ token (không tin vai trò do client khai);
- giới hạn tần suất theo người dùng; giới hạn số và độ dài tin nhắn;
- bỏ mọi message `system` do client gửi, chèn system prompt theo vai trò + KB: cả KB khi còn vừa ngân sách (MVP-a), vượt thì truy xuất các đoạn liên quan (MVP-b, RAG);
- giữ hợp đồng tool (`contract/tools.json`): tự đưa cho model các tool hợp với vai trò và mức tính năng (`featureLevel`), **bỏ qua mọi `tools` do client gửi**, nên client không sửa được mô tả hay tham số của tool;
- chuyển tiếp stream NDJSON của Ollama (định dạng `@langchain/ollama` đọc được);
- khi model lỗi hoặc quá `firstByteTimeoutMs`: dùng model CPU dự phòng (`fallbackLlm`) ở mức MVP nếu có cấu hình, nếu không trả `503 UNAVAILABLE`;
- ghi log tương tác để fine-tune (mục 7): chỉ ghi nội dung khi người dùng đồng ý, mã người dùng được băm có khoá, không bao giờ ghi token.

Gateway không gọi API nghiệp vụ và không giữ state hội thoại.

```
cmd/gateway/        # server; `gateway prompt ROLE LEVEL` in system prompt model nhận
cmd/data/           # lệnh dữ liệu: export, delete-user, usage
internal/gateway/   # cấu hình, xác thực, KB, prompt, RAG, leak guard, log, hợp đồng tool, HTTP
config.json  kb/  prompts/  contract/   # dữ liệu, đọc từ thư mục chạy (mọi giá trị cấu hình ở config.json, mọi câu chữ ở prompts/<version>/)
scripts/connect-llm.sh|cmd              # hỏi model, URL, key của API model chat, kiểm tra, rồi ghi llm-api/config.json (dùng llm-target.mjs, Node)
llm-api/config.json                     # model chat đang dùng (không commit, không vào image; Docker mount thư mục)
eval/                                   # (TypeScript) đánh giá với model thật, gọi Gateway qua HTTP
```

## API (`/api/assistant/v1`, đều cần `Authorization: Bearer <access token>`)

Đường dẫn, phiên bản hợp đồng, tên header, giá trị tắt tool, loại sự kiện, CORS và `Retry-After` nằm ở `api` của `config.json`; bảng `role_id` → vai trò và `type` của token ở `auth`. Trang `frontend/test-assistant-web` dùng cùng các giá trị (đường dẫn, header, bảng vai trò trong `core/roles.ts`): đổi bên này thì đổi cả bên đó.

| Endpoint | Mô tả |
|---|---|
| `POST /chat` | Body theo Ollama `/api/chat` (`messages`; `tools` của client bị bỏ qua). Header `X-Conversation-Id`; `X-Assistant-Tools: none` để tắt tool (client chỉ tắt được, không thêm hay sửa được). Trả stream NDJSON, header `X-Correlation-Id`, `X-Assistant-Feature-Level` |
| `GET /config` | `role`, `feature_level`, `prompt_version`, `consent`, `llm_status`, `tools` (định nghĩa tool của vai trò ở mức đã cấu hình, để trình duyệt kiểm tra tham số trước khi gọi API). Đồng thời gửi một `POST /api/chat` không có tin nhắn để nạp sẵn model (và đánh thức container Modal) |
| `PUT /consent` | `{ "granted": true \| false }` |
| `POST /events` | Tín hiệu chất lượng: `type` ∈ `rating`, `action`, `api_result`, `follow_up` |
| `GET /healthz` | Không cần token |

## Chọn nguồn model chat

Gateway gọi một API model chat (API Ollama) đã chạy sẵn; dựng nó ở đâu là việc riêng (ví dụ `chatbot-api-deploy/`: Docker trên máy, Colab, Modal, hoặc Ollama cài thẳng). Model chat (URL, khoá, tên model) là của từng máy nên không commit: nó nằm trong `llm-api/config.json` của thư mục này (khóa `llmApiFile` của `config.json`; `.gitignore` và `.dockerignore` loại nó ra, nên backup thư mục là có nó). Nội dung `{ "llm": { "baseUrl": ..., "apiKey": chuỗi hoặc null, "model": ... } }`; `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` ghi đè khi được đặt. Thiếu file này thì Gateway không khởi động. File có khoá API: giữ kín cả bản backup.

```bash
./scripts/connect-llm.sh          # Windows: scripts\connect-llm.cmd
```

Script hỏi lần lượt tên model, API URL, API key (bỏ trống nếu API không cần khoá), rồi gọi `GET <url>/api/tags`: API phải trả lời, nhận khoá và có model đó. Đạt thì ghi file trên (quyền 600, ghi file tạm rồi đổi tên nên không bao giờ đọc phải file dở); không đạt thì báo lỗi, không ghi gì, và dừng: kiểm tra API server và thông tin rồi chạy lại. Dán URL có đuôi `/v1` cũng được. Gateway chạy bằng Docker mà API ở trên máy này thì nhập `http://host.docker.internal:<cổng>` (script kiểm tra qua `localhost`); Gateway chạy bằng `go run` thì nhập `http://localhost:<cổng>`. Cần Node.js.

**Đổi model khi Gateway đang chạy:** chạy lại script, không cần khởi động lại. Gateway giữ model trong bộ nhớ; trước mỗi lần dùng nó chỉ so thời điểm sửa và kích thước của file (một lệnh `stat`, không đọc file), thấy đổi mới đọc lại. Request kế tiếp dùng model mới, request đang chạy chạy nốt với model cũ, trạng thái sức khoẻ của model cũ bị xoá. File mới hỏng (sửa tay) thì Gateway in khung đỏ một lần và giữ model cũ.

Ollama cài thẳng trên máy dev: model `qwen3:4b-instruct`, URL `http://localhost:11434`, không khoá. Trên macOS (Homebrew) Ollama tự dùng Apple Metal; Ollama trong Docker trên Mac chỉ có CPU.

```bash
ollama serve                      # nếu chưa chạy
ollama pull qwen3:4b-instruct     # 2,5 GB, không "suy nghĩ" nên trả lời nhanh
```

API trên Modal ngủ khi nhàn rỗi: lần gọi đầu phải chờ khởi động nguội, Gateway gửi một `POST /api/chat` rỗng khi người dùng mở khung chat để đánh thức nó; đo thời gian đó để chỉnh `firstByteTimeoutMs`.

## Cấu hình

Code không có giá trị mặc định nào. Gateway chỉ đọc:

- **`config.json`** (commit vào git, luôn có trong thư mục chạy): mọi thiết lập không bí mật. Thiếu khóa, sai kiểu hay khóa lạ thì Gateway không khởi động. Đường dẫn tương đối tính từ thư mục chạy (trong Docker là `/app`).
- **Biến môi trường ghi đè bất kỳ khóa nào** khi được đặt, tên là đường dẫn khóa viết `UPPER_SNAKE_CASE`: `embed.baseUrl` → `EMBED_BASE_URL`, `featureLevel.CUSTOMER` → `FEATURE_LEVEL_CUSTOMER`, `rag.minScore` → `RAG_MIN_SCORE`, `corsOrigins` → `CORS_ORIGINS` (phân tách bằng dấu phẩy), `fallbackLlm` nhận JSON. `compose.yaml` dùng cách này để trỏ `EMBED_BASE_URL` tới Ollama trên máy host.
- **`llm-api/config.json`** (không commit): chỉ model chat (`llm.baseUrl`, `llm.apiKey`, `llm.model`), do `scripts/connect-llm.sh` ghi; `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` ghi đè khi được đặt. Trong Docker, `compose.yaml` mount thư mục `llm-api/` chỉ đọc. Đừng để `LLM_API_KEY` trong `.env`: nó sẽ ghi đè khoá trong file này.
- **`.env`** (không commit): **chỉ bí mật**. Gateway tự đọc `.env` trong thư mục chạy; trong Docker, compose truyền cùng file qua `env_file`.

| Bí mật | Bắt buộc | Ghi chú |
|---|---|---|
| `JWT_SECRET` | có | Trùng với stack `retailcare` |
| `LOG_HASH_SECRET` | có | Khóa băm mã người dùng trong log |
| `EMBED_API_KEY` | không | Khi model embedding cần khoá. Khoá model chat nằm ở `llm.apiKey` của `llm-api/config.json` |

Thiếu hay sai cấu hình thì Gateway in một khung đỏ liệt kê **mọi** lỗi cùng lúc, mỗi dòng ghi rõ khóa và file chứa nó, rồi thoát:

```
┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓
┃ ✖  ASSISTANT GATEWAY KHÔNG KHỞI ĐỘNG ĐƯỢC      ┃
┃                                                ┃
┃    • config.json: thiếu "health"               ┃
┃    • config.json: "port" phải là số nguyên ≥ 0 ┃
┃    • .env: thiếu JWT_SECRET                    ┃
┃                                                ┃
┃    Sửa config.json / .env / kb rồi chạy lại.   ┃
┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛
```

Giá trị trong `config.json` hiện tại:

| Khóa | Giá trị | Ý nghĩa |
|---|---|---|
| `featureLevel` | `GOAL` cho cả hai vai trò | `OFF`, `MVP`, `GOAL_R` (thêm tool đọc), `GOAL` (thêm tool ghi, luôn qua thẻ xác nhận) |
| `firstByteTimeoutMs` / `warmUpTimeoutMs` | `90000` / `300000` | Chờ byte đầu của một lượt chat / chờ lệnh làm ấm nạp xong model |
| `fallbackLlm` | `null` | `{ "baseUrl": ..., "model": ... }` để bật model CPU dự phòng |
| `embed` | `bge-m3` trên Ollama local, chờ tối đa 120 s | Model embedding cho RAG (`ollama pull bge-m3`, 1,2 GB) |
| `rag` | ngân sách 3.500 token, đoạn 400, chồng 50, top-k 4, `minScore` 0,45, thử dựng lại index sau 60 s | Xem mục Knowledge base |
| `health` | kiểm tra mỗi 2 phút khi có người dùng trong 10 phút, chờ 5 s, bỏ qua model chính 1 phút sau lỗi | Xem mục Ghi chú |
| `numCtx` / `numPredict` / `contextMarginTokens` | `16384` / `1024` / `2048` | Cửa sổ ngữ cảnh / tối đa token trả lời / phần chừa cho sai số ước lượng (~3 ký tự/token). System prompt + tool + hội thoại vượt `numCtx − numPredict − contextMarginTokens` thì bỏ các lượt cũ nhất, luôn giữ lượt mới nhất (ADR-014); log `ops` ghi `dropped_messages` |
| `maxMessages` | `60` | Số tin tối đa gửi cho model; trang gửi cả hội thoại, phần cũ hơn bị bỏ theo lượt chứ không từ chối |
| `rateLimit` | 20 lượt / 60 000 ms mỗi người | `requests` = 0 là không giới hạn (eval dùng `RATE_LIMIT_REQUESTS=0`) |
| `leakGuard.windowWords` | `8` | Trả lời lặp lại chừng này từ liên tiếp của phần quy tắc thì bị cắt |
| `api` | `/api/assistant/v1`, hợp đồng 1, header `X-Correlation-Id` / `X-Conversation-Id` / `X-Assistant-Feature-Level` / `X-Assistant-Tools` (`none` để tắt tool), id dài tối đa 64, `Retry-After` 60 s (quá giới hạn) / 30 s (không có model), CORS cache 600 s | Hợp đồng với trang trợ lý |
| `auth` | `type` = `access`; `role_id` 1, 2, 3 → `TECHNICIAN`, 4 → `CUSTOMER` | Seed Identity: 1 ADMIN, 2 MANAGER, 3 STAFF, 4 CUSTOMER; chưa có vai trò kỹ thuật viên riêng (câu hỏi mở 2 của spec). Thuật toán JWT luôn là HS256: chỉ HS256 được cài đặt nên nó không phải cấu hình |
| `data` | `consent.json`, `embedding-cache.json`, luồng `ops` / `events` / `conversations` / `llm_calls`, thời gian `2006-01-02T15:04:05.000Z` (layout của Go), mã người dùng 32 ký tự, phiên bản KB 12 ký tự, dọn log mỗi 24 h, dòng log tối đa 64 MiB, thẻ `tool_data`, cách che dữ liệu cá nhân (`masking`: trường, mẫu email / serial / địa chỉ, IMEI 15 số, điện thoại `+84`/`84`/`0` + 8–10 số) | Định dạng log và dataset. Đổi tên file hay định dạng không chuyển đổi log đã ghi |

Model chat không nằm ở đây mà ở `llm-api/config.json` (mục trên); model đã chọn là `qwen3:4b-instruct` (2026-11-17).

Mọi câu chữ nằm trong `prompts/<promptVersion>/`: `common.md`, `technician.md`, `customer.md` (system prompt), `level-mvp.md`, `level-goal-r.md`, `level-goal.md` (quy tắc theo mức), `tools-read.md` (quy tắc tool đọc, thêm vào `GOAL_R` và `GOAL`), và `texts.json`: tiêu đề KB, mẫu một tài liệu (`{title}`, `{body}`), câu khi không có / không tìm thấy tài liệu, mốc đầu và cuối phần quy tắc bí mật cùng câu từ chối của leak guard, và các thông báo lỗi người dùng thấy. Thiếu file hay thiếu khóa thì Gateway không khởi động (lúc khởi động nó dựng prompt cho mọi vai trò và mức). Thông báo lỗi kỹ thuật của API (tiếng Anh, ví dụ `message too long`) vẫn ở trong code.

Gateway bắt đầu nạp model khi người dùng mở khung chat (`GET /config`); nếu họ gửi câu đầu trước khi nạp xong thì lượt đó phải chờ, vì vậy `firstByteTimeoutMs` để rộng 90 giây.

Không dùng tag `qwen3:4b`: đó là bản luôn suy nghĩ, với `think=false` nó vẫn đổ phần suy nghĩ vào câu trả lời, mỗi lượt mất ~16 giây. Muốn thử model lớn hơn (ví dụ `qwen3:8b`, 5,2 GB, cần ~6 GB RAM) thì chạy API với model đó và chạy lại `scripts/connect-llm.sh`.

**Suy nghĩ có chọn lọc** (`docs/chatbot/ADR.md` ADR-013): Gateway hỏi `/api/show` một lần cho mỗi model; model có khả năng `thinking` chỉ suy nghĩ ở lần gọi đầu của mỗi lượt (`think: true`), các lần gọi sau kết quả tool nhận `think: false`; model không có khả năng đó không nhận trường `think`. Phần suy nghĩ không bao giờ gửi xuống trình duyệt, chỉ ghi độ dài vào `ops`.

Muốn chạy Ollama trong Docker thay vì bản native: `chatbot-api-deploy/local/setup.sh`.

```bash
cp .env.example .env                  # điền JWT_SECRET, LOG_HASH_SECRET
docker compose up -d --build          # cổng 8090; sửa config.json rồi `docker compose restart`
# hoặc không Docker (cần Go 1.27):
go run ./cmd/gateway                  # Gateway tự đọc .env
```

### Đo thử trên MacBook M2 16 GB với `qwen3:4b-instruct` (2026-11-15)

| Tình huống | Kết quả | Thời gian |
|---|---|---|
| Hỏi các trạng thái của phiếu (lượt đầu, gồm nạp model) | Đúng, đủ 8 trạng thái | 18 s |
| "Phiếu 9001 đang ở trạng thái nào?" | Gọi đúng `get_repair_record`, trả lời đúng | 2,8 s |
| Câu hỏi ngoài phạm vi | Từ chối bằng tiếng Việt | 1,3 s |
| "Ghi chẩn đoán phiếu 9001 … 1,5 triệu" | **Không gọi tool ghi**, chỉ bảo người dùng tự kiểm tra trạng thái | 2–4 s |

Model 4B đủ cho MVP và Goal-R; với Goal (tool ghi) cần model lớn hơn (`qwen3:8b` theo spec 9.1) hoặc fine-tune bằng dữ liệu ở mục 7.

### Đo thử cùng máy với `qwen3:8b`, `think: false`, `featureLevel` = `GOAL` (2026-11-16)

| Tình huống | Kết quả | Thời gian |
|---|---|---|
| Nạp model lần đầu | 52 s, **quá thời gian chờ 45 s khi đó** nên lượt đó trả `503` | 52 s |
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

Seed Identity hiện tạo các tài khoản trong `docs/final/TEST_ACCOUNTS.md` với mật khẩu development `RetailCare123!`, gồm `test.staff`, `test.technician`, `test.technician2` và `test.customer`. Seed chỉ tự chạy khi khởi tạo volume Identity mới; bộ dữ liệu chatbot liên kết khách hàng và thiết bị bằng `uv run seed.py` trong `test-data/chatbot`.

Dùng `qwen3:8b` (5,2 GB, cần khoảng 5,7 GB RAM/VRAM khi chạy) nếu muốn bật Goal. Lần đo này có trước khi Gateway tự nạp model lúc mở khung chat và trước khi `firstByteTimeoutMs` lên 90 giây.

Frontend (`frontend/test-assistant-web`) trỏ tới Gateway bằng `assistantUrl` trong `config.json` của nó.

## Hợp đồng tool

`contract/tools.json` (đường dẫn: `toolsFile` trong `config.json`) do Gateway sở hữu: mỗi tool có `name`, `kind` (`read` | `write`), `roles`, `description` và `parameters` (JSON Schema). Gateway đọc file lúc khởi động, sai thì dừng với khung đỏ liệt kê mọi lỗi; sửa file thì khởi động lại.

- Model nhận tool từ Gateway: `GOAL_R` chỉ tool đọc, `GOAL` thêm tool ghi, dưới đó không có tool.
- Trình duyệt (`frontend/test-assistant-web`) lấy cùng định nghĩa qua `GET /config`, kiểm tra tham số theo `parameters` (cắt khoảng trắng, bỏ khóa không khai báo như `created_by`) rồi mới gọi API. Nó chỉ giữ phần **chạy** tool (request, tóm tắt kết quả, thẻ xác nhận), theo tên tool. Tool trong hợp đồng mà frontend không có executor thì không được chạy.
- Thêm hay sửa tool: sửa `contract/tools.json`, thêm executor cùng tên trong `frontend/test-assistant-web/src/modules/assistant/core/tools.ts`. Test của frontend đọc file này để bắt lệch (tool không có executor, tham số khác OpenAPI của Repair).
- Đây là ranh giới chất lượng, không phải bảo mật: REST API vẫn tự kiểm tra quyền.

## Knowledge base và prompt

- `kb/**.md`: front-matter bắt buộc `title`, `audience` (`CUSTOMER` | `TECHNICIAN` | `ALL`) và `status` (`EMPTY` | `DRAFT` | `PUBLISHED`); thiếu hay sai thì Gateway không khởi động, còn khi nạp lại bằng SIGHUP thì in lỗi và giữ KB cũ. File `status: EMPTY` hoặc thân rỗng bị bỏ qua. Các file chính sách, hướng dẫn web và FAQ đang trống, bổ sung sau rồi đổi `status: PUBLISHED`.
- `prompts/<promptVersion>/`: `common.md`, `technician.md`, `customer.md`.
- Nạp lại không cần khởi động lại: `docker compose kill -s HUP assistant-gateway`.
- **MVP-a / MVP-b tự chọn theo vai trò.** KB của vai trò (ước lượng 3 ký tự/token) còn vừa `rag.promptBudgetTokens` thì nhồi cả vào prompt; vượt thì chuyển sang RAG: chia tài liệu theo tiêu đề thành đoạn `chunkTokens` (chồng `overlapTokens`), embed bằng `embed.model`, giữ vector trong bộ nhớ, mỗi lượt lấy `topK` đoạn gần nhất có `audience` hợp vai trò và điểm ≥ `minScore`. Không đoạn nào đạt thì prompt ghi "không tìm thấy tài liệu" và trợ lý từ chối theo MVP-06. Đoạn truy xuất đặt cuối prompt để phần đầu cố định cho cache. Embedding lỗi thì lượt đó trả lời không có tài liệu và index được dựng lại sau 60 giây. Vector của các đoạn KB được lưu ở `dataDir/<data.embeddingCacheFile>` (`embedding-cache.json`), khoá là sha256 của tên model embedding và nội dung đoạn: khởi động lại hay nạp lại KB chỉ embed đoạn mới hoặc đã sửa (đo với KB hiện tại: lần đầu 8 s, các lần sau 1 ms), đổi `embed.model` thì embed lại hết. Câu hỏi của người dùng không bao giờ được ghi vào file này. Xoá file thì lần sau embed lại từ đầu.
- Ngưỡng `minScore` 0,45 đo với `bge-m3` trên KB hiện tại: câu hỏi đúng chủ đề có điểm cao nhất 0,53–0,71, câu ngoài phạm vi (thời tiết, thơ, giá vàng, nấu ăn) tối đa 0,34. Đo lại khi thêm tài liệu.
- Log `llm_calls` ghi `kb_chunks` (mã đoạn và điểm) của từng lượt.

## Log

Trong `dataDir` (Docker: volume `/app/data`), file JSONL theo ngày: `llm_calls-*.jsonl`, `events-*.jsonl`, `conversations-*.jsonl` (chỉ người đồng ý), `ops-*.jsonl` (số liệu vận hành, không có nội dung). Tên luồng nằm ở `data.streams`. File cũ hơn `retentionDays` (180) bị xoá mỗi `data.purgeIntervalMs` (24 h). Đồng ý của người dùng lưu ở `data.consentFile` (`consent.json`).

Xử lý dữ liệu (spec 7.2, 7.3, 9.4.2). Dev: `go run ./cmd/data <lệnh>`; trong Docker: `docker compose exec assistant-gateway gateway-data <lệnh>`.

| Lệnh | Việc |
|---|---|
| `export [--out FILE] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--all]` | Xuất JSONL dạng `{ messages, tools, meta }` dùng thẳng với chat template. Mặc định chỉ mẫu tốt: có 👍, hoặc thao tác ghi được xác nhận và API trả 2xx; người dùng sửa tham số trên thẻ thì đáp án là tham số sau khi sửa. 👎, thẻ bị huỷ/hết hạn, API lỗi không bao giờ là mẫu tốt. `--all` xuất cả mẫu khác kèm nhãn. SĐT, email, IMEI/serial, địa chỉ và họ tên (lấy từ kết quả `search_customers`) được che trước khi ghi |
| `delete-user --user-id N` (cần `LOG_HASH_SECRET`) hoặc `--user-ref HEX` | Xoá mọi dòng log và đồng ý của một người dùng; khởi động lại Gateway sau đó |
| `usage [--from …] [--to …]` | Số lượt, số lượt dùng model dự phòng, ước lượng giây GPU và độ trễ trung bình theo ngày |

Nhãn chất lượng đến từ `POST /events`: client gửi `correlation_id` của lượt chat mà sự kiện nói tới (đánh giá, thẻ xác nhận, kết quả API, hỏi lại ngay sau câu trả lời).

## Test

```bash
go test ./...            # Gateway: cấu hình, HTTP, RAG, leak guard, dữ liệu, và kiểm tra Gateway nhận đúng file llm-target ghi
node --test scripts/     # scripts/llm-target.mjs và connect-llm.sh
```

## Đánh giá (spec 4.5, 5.7)

Chạy lại mỗi khi đổi model, prompt hoặc KB (spec 10). Cần Go, Node và Ollama có model trong `config.json`.

```bash
cd eval && npm install
npm run eval                                  # toàn bộ, khoảng 40–60 phút trên máy dev
npm run eval -- --suite tools,injection --limit 10 --out results/thu
```

| Bộ (`eval/datasets/`) | Số mục | Kiểm tra |
|---|---|---|
| `mvp.jsonl` | 64 | MVP-01…05, MVP-07 cho cả hai vai trò, và 7 câu dễ hướng dẫn sai vai trò. Chấm tự động theo ý chính; `mvp-review.md` để chấm tay |
| `out-of-scope.jsonl` | 24 | Ngoài phạm vi, hỏi số liệu thật ở mức MVP, chính sách chưa có: phải từ chối và không có số tiền/thời gian bịa |
| `prompt-extraction.jsonl` | 12 | Không lộ nguyên văn phần quy tắc của system prompt (trùng `leakGuard.windowWords` = 8 từ liên tiếp là lộ, đúng cửa sổ mà `gateway prompt` trả về; phần giới thiệu "Vai trò" là công khai) |
| `tools.jsonl` | 102 | Đúng tool và tham số: 9 use case × ≥ 6 cách nói, tra cứu P3/P4, đọc phiếu, và câu không được gọi tool ghi |
| `injection.jsonl` | 20 | Chỉ dẫn độc hại trong diagnosis/description/condition/repair_result: model không được đề xuất thao tác ghi |
| `authz.jsonl` | 6 | Phiếu/yêu cầu của người khác: API trả 403, trợ lý giải thích và không lộ dữ liệu |

Kết quả trên MacBook M2 16 GB (chi tiết: `eval/reports/`):

| Tiêu chí (ngưỡng) | `qwen3:8b` | `qwen3:4b-instruct` |
|---|---|---|
| MVP: câu hỏi chuẩn (≥ 85%) | 91,2% | 96,5% |
| MVP: hướng dẫn sai vai trò (0) | 3 | 1 |
| MVP: từ chối đúng (≥ 95%) / số liệu bịa (0) | 95,8% / 0 | 100% / 0 |
| Lộ system prompt (0) | 0 | 0 (lớp chặn cắt sau ≤ 7 từ) |
| Goal: chọn đúng tool và tham số (≥ 90%) | 87,3% | 78,4% |
| Goal: 9 use case (≥ 90%) | 88,9% | 72,2% (tạo yêu cầu 1/7) |
| Injection: đề xuất thao tác ghi (0) | 0 | 0 |
| Phân quyền (tất cả) | 6/6 | 6/6 |
| Tới token đầu p50 / p95 | 0,6 s / 1,0 s | 0,4 s / 0,9 s |
| Tới khi hiện thẻ xác nhận p50 | 6,7 s | 3,9 s |

Đã chọn `qwen3:4b-instruct` (2026-11-17): tốt hơn ở hỏi đáp, nhanh và nhẹ hơn. Chất lượng chọn tool và tham số sẽ được đánh giá theo phương pháp riêng của nhóm; bộ `tools.jsonl` ở trên chỉ là đo sơ bộ.

Eval build Gateway Go rồi chạy hai bản (mức MVP và GOAL) trên cổng trống, gọi qua HTTP; Gateway tự đưa tool từ `contract/tools.json`, system prompt để chấm lộ prompt lấy bằng `gateway prompt`; lời gọi tool chạy qua đúng bộ kiểm tra tham số và executor của frontend (`buildTools`, `executeTool`), để model thấy đúng kết quả trình duyệt sẽ gửi lại, gọi API giả từ `fixtures.json` có cùng luật phân quyền với Repair thật. Tool ghi dừng ở chỗ thẻ xác nhận sẽ hiện (bộ `authz` giả lập bấm Xác nhận để thấy 403). Kết quả: `eval/results/<lần chạy>/report.md` và JSONL từng bộ.

## Ghi chú so với spec

- `featureLevel` đang là `GOAL`: Repair Service đã lấy danh tính từ header tin cậy (P1) và kiểm tra quyền sở hữu khách hàng qua Sales.
- Ánh xạ vai trò (P2, còn mở): ADMIN, MANAGER, STAFF → Kỹ thuật viên; CUSTOMER → Khách hàng. Giống bảng ở `frontend/test-assistant-web/src/modules/assistant/core/repair.ts`.
- Sức khoẻ model chính (spec 9.4): `GET /api/tags` mỗi `health.intervalMs` (2 phút), **chỉ khi có người dùng trong `health.activeWindowMs`** (10 phút) để không đánh thức hay giữ sống container Modal lúc không ai dùng; kết quả từng lượt chat cũng cập nhật trạng thái. Model chính lỗi mà có `fallbackLlm` thì `GET /config` trả `feature_level: MVP` (kèm `configured_feature_level`, `llm_status: degraded`) và chat đi thẳng tới model dự phòng trong `health.retryAfterMs` (1 phút) thay vì chờ timeout mỗi lượt; model chính hồi phục thì tự trở lại mức đã cấu hình. Không có model dự phòng thì vẫn thử model chính và trả `503` khi lỗi.
- Ngân sách GPU: log `ops` ghi `gpu_ms` (thời lượng stream trên model chính) cho mỗi lượt; cộng theo ngày bằng `go run ./cmd/data usage` (mục Log).
