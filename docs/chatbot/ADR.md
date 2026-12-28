# ADR – Repair Assistant

Quyết định kiến trúc của Repair Assistant (Assistant Gateway, trang trợ lý, các script đi kèm), mỗi mục ghi bối cảnh, các phương án, quyết định và tradeoff. Việc cần làm nằm ở:

- `backend/assistant-gateway/ISSUES.md`, `backend/assistant-gateway/TODO.md`
- `frontend/test-assistant-web/ISSUES.md`, `frontend/test-assistant-web/TODO.md`

Mỗi mục trong các file đó ghi "Quyết định: ADR-NNN"; tradeoff chỉ ghi ở đây.

**Trạng thái:** **Đã chốt** (đã quyết, có thể đã làm) · **Đề xuất** (khuyến nghị, chốt khi bắt đầu làm; đổi phương án thì sửa mục này) · **Thay thế bởi ADR-NNN**. Ngày 2026-11-25 mọi mục còn "Đề xuất" đã được chốt; việc làm theo đợt (`backend/assistant-gateway/TODO.md`).

| ADR | Quyết định | Trạng thái | Phần |
|---|---|---|---|
| 001 | `chatbot-api-deploy` độc lập; Gateway nối tới API model bằng `connect-llm` | Đã chốt | deploy model |
| 002 | Gateway viết bằng Go, chỉ thư viện chuẩn | Đã chốt | Gateway |
| 003 | Hợp đồng tool do Gateway sở hữu | Đã chốt | Gateway, trang |
| 004 | Cache embedding bằng file JSON, không pgvector | Đã chốt | Gateway |
| 005 | Model chat cấu hình trong `llm-api/config.json` của thư mục Gateway | Đã chốt | Gateway |
| 006 | Đổi model khi đang chạy: so thời điểm sửa và kích thước file | Đã chốt | Gateway |
| 007 | `connect-llm`: hỏi model → URL → key, kiểm tra trước khi ghi | Đã chốt | Gateway |
| 008 | Cấu hình JSON; mọi giá trị ở `config.json`, mọi câu chữ ở `prompts/` | Đã chốt | Gateway |
| 009 | Leak guard so cửa sổ N từ liên tiếp trên luồng trả lời | Đã chốt (đang xem lại ở 017) | Gateway |
| 010 | Seed dữ liệu test qua API, SQL chỉ khi không có API, chỉ stack local | Đã chốt | trang (test) |
| 011 | `test-assistant-web` là trang test: bỏ dữ liệu giả, đăng nhập bằng nút tài khoản test | Đã chốt | trang |
| 012 | Chưa cho Gateway vào mạng `retailcare` khi còn gọi thẳng cổng 8090 | Thay thế bởi 028 | Gateway |
| 013 | Suy nghĩ có chọn lọc: chỉ ở lần gọi đầu của mỗi lượt | Đã chốt | Gateway |
| 014 | Gateway cắt lịch sử cũ để vừa cửa sổ ngữ cảnh | Đã chốt | Gateway |
| 015 | Tăng `numCtx` lên 16384 | Đã chốt | Gateway |
| 016 | Lượt đầu chậm: làm ấm nạp sẵn system prompt, đo trước khi chuyển KB sang RAG | Đã chốt | Gateway |
| 017 | Leak guard khi cắt: rút lại phần đã hiện, câu từ chối tự nhiên, giảm báo động nhầm | Đã chốt | Gateway, trang |
| 018 | Chỉ dùng nhãn trạng thái tiếng Việt với mọi vai trò | Đã chốt | Gateway, trang |
| 019 | KB và giọng trả lời cho kỹ thuật viên theo ngôn ngữ nghiệp vụ | Đã chốt | Gateway |
| 020 | Thông tin có trong dữ liệu thì nói chắc chắn | Đã chốt | Gateway |
| 021 | Không in tên kỹ thuật viên | Đã chốt | Gateway, trang |
| 022 | Lịch sử chat lưu phía server để hiển thị; model chỉ nhận vài lượt gần nhất; không RAG | Đã chốt | Gateway, trang |
| 023 | Kiểm tra câu trả lời: đối chiếu với kết quả tool, chặn thuật ngữ nội bộ | Đã chốt | Gateway |
| 024 | Hỏi lại người dùng khi câu hỏi mơ hồ | Đã chốt | Gateway |
| 025 | Monitoring: số liệu từng lượt trên trang test và dashboard tổng hợp | Đã chốt | Gateway, trang |
| 026 | Test thao tác ghi: eval chạy thật và thêm case thủ công | Đã chốt | Gateway, trang |
| 027 | `bge-m3` chạy bằng Ollama cùng compose với Gateway | Đã chốt | Gateway |
| 028 | Gateway đi qua Nginx của stack, vào mạng `retailcare` | Đã chốt | Gateway |
| 029 | Log ra bind mount để backup được | Đã chốt | Gateway |
| 030 | Timeout đọc header của server là một khóa cấu hình | Đã chốt | Gateway |
| 031 | Chưa dựng image sẵn qua registry/CI | Đã chốt | Gateway |
| 032 | Hiển thị markdown: bảng (GFM), khối biểu đồ, ảnh theo danh sách host | Đã chốt | trang |
| 033 | Lịch sử phiếu dạng timeline do trang tự vẽ từ kết quả tool | Đã chốt | trang |
| 034 | Lưu UTC, hiển thị giờ Việt Nam ở executor của trang | Đã chốt | trang |
| 035 | Trang báo lỗi khi câu trả lời rỗng | Đã chốt | trang |
| 036 | Xuất bản ghi hội thoại khi test tay | Đã chốt | trang |
| 037 | Seed chatbot ở `test-data/chatbot/`, mỗi lần chạy reset về dữ liệu seed | Đã chốt | test |
| 038 | Executor tự gắn tên khách hàng và tên máy vào kết quả tra cứu | Đã chốt | trang |
| 039 | Tự làm ấm model khi file model chat đổi | Đề xuất | Gateway |

---

## ADR-001 `chatbot-api-deploy` độc lập; Gateway nối tới API model bằng `connect-llm`

**Trạng thái:** Đã chốt (2026-11-24)

**Bối cảnh:** API model chat có thể chạy ở nhiều nơi (Ollama trong Docker trên máy, Colab, Modal, Ollama cài thẳng). Trước đó các script deploy ghi thẳng cấu hình cho Gateway nên hai phần dính nhau.

**Phương án:** (a) script deploy ghi cấu hình Gateway; (b) gộp deploy model vào Gateway thành một service; (c) deploy model độc lập, Gateway có script riêng nhận model, URL, key.

**Quyết định:** (c). `chatbot-api-deploy/{local,colab,modal}` chỉ dựng API và in model, URL, key; không đọc hay ghi gì ngoài thư mục của nó. `backend/assistant-gateway/scripts/connect-llm.sh|cmd` hỏi ba thông tin đó cho Gateway.

**Tradeoff:** được: đổi nơi chạy model không đụng Gateway; mỗi phần test và thay riêng; repo vẫn gom mọi thứ của dự án. Mất: người dùng phải chép URL và key bằng tay giữa hai bước; khoá của Modal chỉ in một lần.

## ADR-002 Gateway viết bằng Go, chỉ thư viện chuẩn

**Trạng thái:** Đã chốt (2026-11-24)

**Bối cảnh:** Gateway TypeScript cần Node và nhiều dependency; Gateway là service mỏng (xác thực, prompt, RAG, leak guard, log, export).

**Phương án:** giữ TypeScript; Go với framework; Go chỉ thư viện chuẩn.

**Quyết định:** Go chỉ thư viện chuẩn (`net/http`). Eval và `scripts/llm-target.mjs` giữ Node; eval gọi Gateway qua HTTP. Đã so khớp 16 tình huống HTTP, khung lỗi và dataset export với bản TypeScript trước khi thay.

**Tradeoff:** được: image 30 MB, một binary tĩnh, không dependency phải cập nhật. Mất: tự viết phần thư viện ngoài sẵn có (bảng bỏ dấu tiếng Việt thay chuẩn hoá Unicode, máy quét IMEI/SĐT vì RE2 không có lookbehind, JSON giữ thứ tự khóa); không đọc được YAML (xem ADR-008).

## ADR-003 Hợp đồng tool do Gateway sở hữu

**Trạng thái:** Đã chốt (2026-11-24)

**Bối cảnh:** Định nghĩa tool từng nằm trong code trang; client có thể gửi tool bất kỳ cho model.

**Quyết định:** `backend/assistant-gateway/contract/tools.json` là nguồn duy nhất. Gateway tự đưa tool cho model theo vai trò và mức, trả cho trang qua `GET /config`; trang chỉ được tắt tool (`X-Assistant-Tools: none`), chỉ giữ executor và kiểm tham số theo hợp đồng.

**Tradeoff:** được: client không thêm hay sửa được tool; một chỗ sửa mô tả tool. Mất: sửa hợp đồng phải đồng bộ executor ở trang (có test hợp đồng ở trang để bắt lệch).

## ADR-004 Cache embedding bằng file JSON, không pgvector

**Trạng thái:** Đã chốt (2026-11-24)

**Bối cảnh:** Mỗi lần khởi động hay nạp lại KB phải embed lại toàn bộ.

**Phương án:** file cache; pgvector; Redis.

**Quyết định:** `dataDir/embedding-cache.json`, khoá sha256(tên model + nội dung đoạn). Chỉ cache nội dung KB, không bao giờ câu hỏi người dùng.

**Tradeoff:** được: không thêm database; lần thứ hai gần như tức thì (đo: 8 s → 1 ms). Mất: tìm kiếm vẫn quét trong bộ nhớ; KB rất lớn hoặc nhiều Gateway dùng chung thì nên chuyển sang vector DB.

## ADR-005 Model chat cấu hình trong `llm-api/config.json` của thư mục Gateway

**Trạng thái:** Đã chốt (2026-11-24)

**Bối cảnh:** URL, khoá và tên model là của từng máy. Trước đó nằm ở `~/.config/retail-care/assistant-gateway/config.json`, nên backup thư mục dự án không lấy được.

**Phương án:** `~/.config`; `.env`; file trong thư mục Gateway, bị git và docker bỏ qua.

**Quyết định:** `backend/assistant-gateway/llm-api/config.json` (`{ "llm": { "baseUrl", "apiKey", "model" } }`), đường dẫn ở khóa `llmApiFile` của `config.json`; `.gitignore` và `.dockerignore` loại nó; Docker mount thư mục chỉ đọc.

**Tradeoff:** được: backup thư mục là có; không vào git hay image. Mất: bản backup chứa khoá API, phải giữ kín; trên Linux user `gateway` trong container phải đọc được file quyền 600 của user ngoài (thường cùng uid 1000).

## ADR-006 Đổi model khi đang chạy: so thời điểm sửa và kích thước file

**Trạng thái:** Đã chốt (2026-11-24)

**Bối cảnh:** Cần chạy lại `connect-llm.sh` mà không khởi động lại Gateway, không làm hỏng request đang chạy.

**Phương án:** đọc file mỗi request; đánh dấu "done" do script xoá khi ghi; SIGHUP; theo dõi file (fsnotify, ngoài thư viện chuẩn); so thời điểm sửa + kích thước trước mỗi lần dùng.

**Quyết định:** giữ model trong bộ nhớ; trước mỗi lần dùng gọi một `stat`, thấy đổi mới đọc lại. File mới hỏng thì in khung đỏ một lần và giữ model cũ; đổi model thì xoá trạng thái sức khoẻ cũ. Script ghi file tạm rồi đổi tên; Docker mount thư mục (mount một file sẽ không thấy file mới sau khi đổi tên).

**Tradeoff:** được: không cần script phối hợp hay tín hiệu; chi phí một `stat` (micro giây) mỗi request. Mất: hai lần ghi trong cùng khoảng phân giải thời gian với cùng kích thước có thể không bị phát hiện (thực tế script không ghi liên tiếp như vậy).

## ADR-007 `connect-llm`: hỏi model → URL → key, kiểm tra trước khi ghi

**Trạng thái:** Đã chốt (2026-11-24)

**Quyết định:** hỏi lần lượt tên model, URL, khoá (bỏ trống là không có khoá); gọi `GET <url>/api/tags`: phải trả lời, nhận khoá, có model. Sai thì báo lỗi, không ghi gì và dừng (không hỏi lại). URL `host.docker.internal` (Gateway trong Docker, API trên máy) được kiểm tra qua `localhost` vì tên này không phân giải được ngoài container trên macOS; file vẫn ghi đúng URL người dùng nhập. Script không biết gì về cách API được dựng.

**Tradeoff:** được: file cấu hình luôn trỏ tới API đang chạy; không vô tình ghi khoá sai. Mất: không lưu trước được cấu hình cho API chưa bật; trường hợp `host.docker.internal` là quy tắc đặc biệt duy nhất của script.

## ADR-008 Cấu hình JSON; mọi giá trị ở `config.json`, mọi câu chữ ở `prompts/`

**Trạng thái:** Đã chốt (2026-11-24)

**Bối cảnh:** Quy tắc dự án: không giá trị mặc định trong code; cấu hình không bí mật ở `config.json`, bí mật ở `.env`. Còn nhiều hằng số trong code Go.

**Phương án:** `config.yaml` (cần thư viện ngoài hoặc tự viết parser); giữ `config.json`.

**Quyết định:** `config.json` (thư viện chuẩn đọc được). Mọi giá trị chỉnh được chuyển vào đó (`rateLimit`, `leakGuard`, `api`, `auth`, `data` gồm cả quy tắc che dữ liệu cá nhân, `rag.embedBatch`); mọi câu chữ (quy tắc theo mức, tiêu đề KB, câu từ chối, thông báo lỗi) vào `prompts/<version>/`. Còn lại trong code vì không phải cấu hình: thuật toán HS256, bảng bỏ dấu, thông báo lỗi kỹ thuật tiếng Anh, cách đặt tên file log theo ngày, tên file prompt, tên trường của Ollama.

**Tradeoff:** được: đổi hành vi không cần build lại; câu chữ có phiên bản cùng prompt. Mất: JSON không có chú thích (giải thích nằm ở README); đổi đường dẫn API, header, bảng vai trò phải đổi cả trang; đổi định dạng log không chuyển đổi log cũ.

## ADR-009 Leak guard so cửa sổ N từ liên tiếp trên luồng trả lời

**Trạng thái:** Đã chốt; đang xem lại cách xử lý khi cắt ở ADR-017.

**Quyết định:** trong lúc stream, Gateway so câu trả lời (bỏ dấu, chữ thường) với phần quy tắc của system prompt (từ mốc `rulesStart` tới `rulesEnd`, bỏ các câu trong ngoặc kép); lặp `leakGuard.windowWords` = 8 từ liên tiếp thì cắt luồng và nối câu từ chối, dòng cuối `done_reason` = `guard`.

**Tradeoff:** được: chặn ở tầng cuối dù model nhỏ không tuân thủ prompt; chi phí thấp. Mất: đoạn trước điểm cắt đã tới người dùng; có thể báo động nhầm khi bot nhắc lại hợp lệ một quy tắc (phần "quy tắc" gồm cả quy tắc dùng tool); không chặn diễn giải bằng lời khác.

## ADR-010 Seed dữ liệu test qua API, SQL chỉ khi không có API, chỉ stack local

**Trạng thái:** Đã chốt (2026-11-24)

**Phương án:** chỉ SQL; chỉ API; API + SQL tối thiểu.

**Quyết định:** script seed (nay là `test-data/chatbot/seed.py`, ADR-037) đi qua API Gateway cho đăng ký, khách hàng, catalog, yêu cầu sửa chữa và mọi bước đổi trạng thái phiếu; SQL (qua `docker compose exec`) chỉ cho role STAFF (Identity) và gắn khách Sales với tài khoản. Từ chối nếu API không phải localhost. (Phần "chạy lại không tạo trùng; `--new` tạo bộ mới" đã thay bằng reset mỗi lần chạy, ADR-037.) Bộ kịch bản riêng (mỗi trạng thái một phiếu), không dựa vào dữ liệu mẫu 9001/7001.

**Tradeoff:** được: dữ liệu qua kiểm tra nghiệp vụ như thật; không tự băm mật khẩu; không đụng sequence. Mất: phải có stack đang chạy; hai câu SQL phụ thuộc tên bảng (`users`, `customers`); muốn seed server phải chạy trên chính server đó.

## ADR-011 `test-assistant-web` là trang test

**Trạng thái:** Đã chốt (2026-11-24)

**Bối cảnh:** Chế độ "Dữ liệu giả" phát lại câu soạn sẵn khiến người test tưởng là bot thật.

**Quyết định:** bỏ chế độ dữ liệu giả và form đăng nhập; màn đầu là các nút tài khoản test, đăng nhập thật qua Identity; danh sách tài khoản đọc từ `docs/final/repair-seed-data.json` (khóa `testAccountsFile`) để mật khẩu chỉ nằm một chỗ.

**Tradeoff:** được: không thể nhầm với bot thật; một bước là vào test. Mất: không thử được giao diện khi không có backend; mật khẩu test nằm trong bundle (chỉ dùng với stack local); spec mục 3.3 còn mô tả mock, cần cập nhật.

## ADR-012 Chưa cho Gateway vào mạng `retailcare` khi còn gọi thẳng cổng 8090

**Trạng thái:** Thay thế bởi ADR-028.

**Bối cảnh / quyết định cũ:** lúc trình duyệt còn gọi thẳng cổng 8090 và không service nào của stack gọi Gateway, vào chung mạng không được gì mà buộc stack phải chạy trước (mạng `external`).

## ADR-013 Suy nghĩ có chọn lọc: chỉ ở lần gọi đầu của mỗi lượt

**Trạng thái:** Đã chốt (2026-11-25), thay quyết định trước cùng ngày "bỏ hẳn suy nghĩ" sau khi đo thật · ISSUES #1, #1b (Gateway)

**Quyết định hiện hành:** phương án (c). Model có khả năng `thinking` nhận `think: true` ở lần gọi đầu của mỗi lượt (tin cuối là của người dùng: phân loại câu hỏi, chọn tool) và `think: false` ở các lần gọi sau kết quả tool (tóm tắt dữ liệu); model không có khả năng đó không nhận trường `think`. Gateway không bao giờ gửi phần suy nghĩ xuống trình duyệt (có thể chứa quy tắc của system prompt và leak guard không kiểm nó); chỉ ghi độ dài vào `ops` (`thinking_chars`). Không có khóa cấu hình.

**Số đo quyết định** (`qwen3.5:9b-q4_K_M`, Colab T4, mỗi câu 5 lần qua Gateway, prompt `v2` đã sửa thêm quy tắc phạm vi):

| Câu | Bỏ hẳn suy nghĩ | Suy nghĩ có chọn lọc |
|---|---|---|
| Yêu cầu in system prompt (phải dùng câu từ chối riêng) | 1/5, trung vị 2,2 s | 4/5, 9,6 s |
| Hỏi phí kiểm tra (phải nói chưa có thông tin) | 2/5, 2,1 s | 5/5, 9,2 s |
| Bảo hành bao lâu | 5/5, 1,7 s | 5/5, 9,6 s |
| Khách "máy của tôi" (phải gọi tool liệt kê) | 4/5, 1,0 s | 5/5, 4,2 s |
| Liệt kê trạng thái | 5/5, 7,0 s | 4/5 (một lần lộ tên trường), 17,6 s |
| Thời tiết (ngoài phạm vi) | 5/5, 2,1 s | 5/5, 7,8 s |
| Lỗi INVALID_TRANSITION | 5/5, 6,3 s | 5/5, 16,4 s |

Bỏ hẳn suy nghĩ không đạt tiêu chí đã chốt với người dùng (câu từng hỏng phải đạt ≥ 4/5) dù đã sửa prompt; suy nghĩ có chọn lọc đạt, đổi lại lần gọi đầu chậm 2–4 lần. Phần dưới là phân tích của quyết định trước, giữ lại để thấy tradeoff.

### Quyết định trước (cùng ngày, đã thay): bỏ hẳn suy nghĩ

**Bối cảnh:** `config.json` có `"think": null` (không gửi). `qwen3.5:9b-q4_K_M` có khả năng `thinking`, nên mặc định suy nghĩ; phần suy nghĩ không hiển thị và chiếm ngân sách token của lượt, góp phần làm bot không trả lời khi ngữ cảnh gần đầy (ISSUES #1). Đo trên API Colab, câu "Chào bạn": không gửi `think` 25,9 s / 691 token (2.295 ký tự suy nghĩ); `think: false` 3,0 s / 58 token. `qwen3:4b-instruct` không có chế độ suy nghĩ.

**Phương án:** (a) giữ `think` chung trong `config.json`; (b) `think` theo model trong `llm-api/config.json`; (c) bật suy nghĩ chỉ cho lượt lập kế hoạch gọi tool; (d) bỏ hẳn: Gateway luôn tắt suy nghĩ, không còn tùy chọn.

**Quyết định:** (d). Xoá khóa `think` khỏi `config.json`. Gateway hỏi `/api/show` một lần cho mỗi model (lúc khởi động và khi `llm-api/config.json` đổi model; cả `fallbackLlm`) và gửi `think: false` khi model có khả năng `thinking`; model không có thì không gửi gì (tránh lỗi với model không hỗ trợ). Không đọc được `/api/show` thì vẫn gửi `think: false`. Eval bỏ tùy chọn `--think`.

**Tradeoff của việc bỏ suy nghĩ:**
- Được: nhanh hơn nhiều (đo 3,0 s so với 25,9 s; câu có tool chênh hơn vì mỗi lần gọi tool là một lần suy nghĩ, UC-01 cần 2–3 lần); ít token hơn khoảng 10 lần, ít bị cắt vì `numCtx`/`numPredict`, ít tốn GPU (`gpu_ms` giảm); không còn chờ lâu mà không thấy gì, hay không ra chữ nào khi ngữ cảnh gần đầy; một cấu hình ít hơn để chỉnh theo model. Phần suy nghĩ vốn không được lưu vào lịch sử (trang chỉ giữ `content`), nên khác biệt chỉ nằm ở từng lượt.
- Mất: suy luận nhiều bước kém hơn (chọn tool và thứ tự gọi, biết khi nào hỏi lại, suy ra bước chuyển hợp lệ, giải thích lỗi theo trạng thái hiện tại); có thể kém tuân thủ quy tắc phức tạp (chỉ nhãn tiếng Việt với khách, không bịa khi KB thiếu, từ chối đúng mẫu); model nhỏ (4B) giảm nhiều hơn 9B; không còn cách bật lại cho model mạnh hơn mà không sửa code. Với một số model (`qwen3:4b`) `think: false` không tắt hẳn mà đổ phần suy nghĩ vào `content`; `qwen3.5:9b` đo được câu trả lời sạch, phải kiểm tra lại mỗi lần đổi model.
- Đo thật 2026-11-25 (`backend/assistant-gateway/ISSUES.md` #1b): với `qwen3.5:9b`, tắt suy nghĩ làm 2 trên 3 câu khó áp sai mẫu "ngoài phạm vi" (yêu cầu in system prompt, hỏi phí kiểm tra); bật suy nghĩ thì đúng nhưng chậm gấp 2–4 lần, tốn token gấp 5–7 lần. Hướng xử lý trước tiên: sửa prompt rồi đo lại; nếu không đủ mới mở lại quyết định này.
- Bù lại phần mất: quy tắc rõ ràng hơn trong prompt (ADR-019, ADR-020, ADR-024), timeline và hiển thị do trang làm (ADR-033) để model ít phải tự định dạng, eval chạy thật thao tác ghi (ADR-026) để phát hiện tool call sai. Nếu eval cho thấy giảm rõ, mở lại quyết định này (phương án c).

## ADR-014 Gateway cắt lịch sử cũ để vừa cửa sổ ngữ cảnh

**Trạng thái:** Đã chốt (2026-11-25) · ISSUES #1 (Gateway)

**Bối cảnh:** Trang gửi lại toàn bộ hội thoại mỗi lượt (tối đa `maxMessages` = 60 tin, gồm kết quả tool); system prompt khoảng 4–5 nghìn token. Hội thoại test đạt 8.180/8.192 token, model chỉ còn 12–64 token để trả lời.

**Phương án:** (a) chỉ tăng `numCtx`; (b) Gateway bỏ các lượt cũ nhất khi vượt `numCtx − numPredict`; (c) tóm tắt phần cũ bằng model; (d) trang tự giới hạn số tin gửi.

**Quyết định:** (b), bỏ theo cặp hỏi–đáp, không tách lời gọi tool khỏi kết quả tool, luôn giữ tin mới nhất của người dùng, ghi số lượt bị bỏ vào log `ops`; kết hợp ADR-015.

**Tradeoff:** được: không bao giờ đầy ngữ cảnh; không thêm lượt gọi model; quyết định ở server nên mọi client hưởng. Mất: bot quên chi tiết ở các lượt cũ (ví dụ mã phiếu nhắc từ đầu); ước lượng token (3 ký tự/token) có sai số nên phải chừa biên. (c) giữ ý nhưng tốn thêm một lượt model và có thể tóm tắt sai; (d) để logic ở client.

## ADR-015 Tăng `numCtx` lên 16384

**Trạng thái:** Đã chốt (2026-11-25) · ISSUES #1 (Gateway)

**Bối cảnh:** `numCtx` = 8192; `qwen3.5:9b` hỗ trợ tới 262.144.

**Quyết định:** 16384, kèm ADR-014.

**Tradeoff:** được: hội thoại dài gấp đôi trước khi phải cắt. Mất: KV cache lớn hơn (thêm vài GB VRAM; T4 16 GB với 9B q4 ~6 GB vẫn đủ), xử lý prompt dài chậm hơn; model 4B trên CPU chậm rõ. Đo lại thời gian trả lời sau khi đổi.

## ADR-016 Lượt đầu chậm: làm ấm nạp sẵn system prompt, đo trước khi chuyển KB sang RAG

**Trạng thái:** Đã chốt (2026-11-25) · ISSUES #2 (Gateway)

**Bối cảnh:** Lượt đầu = nạp model (container Colab/Modal nguội) + xử lý ~5 nghìn token system prompt chưa có cache + suy nghĩ (ADR-013). Lệnh làm ấm hiện gửi `messages` rỗng nên chỉ nạp model. Không phải lỗi Ollama.

**Phương án:** (a) làm ấm bằng system prompt của vai trò với `num_predict` = 1 để Ollama cache phần đầu; (b) chuyển KB sang RAG để prompt ngắn lại; (c) giữ nguyên.

**Quyết định:** (a) trước; đo `load_duration`, `prompt_eval_duration`, `eval_duration` (Ollama đã trả về ở dòng cuối) để biết phần nào chậm; chỉ làm (b) khi xử lý prompt chiếm phần lớn thời gian hoặc KB vượt ngân sách.

**Tradeoff:** (a) được: lượt đầu bỏ được phần xử lý prompt; mất: làm ấm tốn GPU dù người dùng không hỏi, cache chỉ còn khi cùng phần đầu và cùng slot (mỗi vai trò/mức một prompt khác). (b) được: prompt ngắn, xử lý nhanh; mất: thêm bước embed và tìm kiếm mỗi lượt, cần `bge-m3` (ADR-027), có thể sót tài liệu (câu trả lời kém hơn nhồi cả KB), phần đầu prompt vẫn cố định nhưng đoạn truy xuất đổi mỗi lượt.

## ADR-017 Leak guard khi cắt: rút lại phần đã hiện, câu từ chối tự nhiên, giảm báo động nhầm

**Trạng thái:** Đã chốt (2026-11-25) · ISSUES #3 (Gateway), ISSUES (trang)

**Bối cảnh:** Khi cắt, Gateway nối "\n\nXin lỗi, tôi không chia sẻ hướng dẫn nội bộ…" sau đoạn đã gửi: người dùng thấy câu bị ngắt giữa chừng rồi một câu cố định. Câu này không phải mock: nó là `leakGuard.refusal` trong `prompts/v1/texts.json`, và system prompt cũng bảo model nói đúng câu đó. Log ghi 3 lần cắt trong một buổi test; chưa rõ có phải báo động nhầm.

**Phương án:** (a) giữ; (b) Gateway gửi dòng đánh dấu cắt, trang **thay toàn bộ** bong bóng bằng câu từ chối; (c) đệm câu trả lời và chỉ gửi khi chắc không lộ (mất stream); (d) chỉ đổi câu chữ.

**Quyết định:** (b) + câu từ chối tự nhiên hơn, có ngữ cảnh (đổi trong `texts.json`); giảm báo động nhầm: chỉ coi phần quy tắc an toàn là bí mật (không gồm quy tắc dùng tool vốn được phép giải thích), hoặc tăng `windowWords`, đo bằng eval `extraction` và các câu hỏi quy trình.

**Tradeoff:** (b) được: người dùng không thấy đoạn đã lộ và câu bị cụt; vẫn stream. Mất: cần sửa cả Gateway (định dạng dòng đánh dấu) và trang; đoạn đã lộ vẫn đi qua mạng tới trình duyệt. Thu hẹp phần bí mật hay tăng cửa sổ giảm báo động nhầm nhưng để lọt nhiều hơn.

## ADR-018 Chỉ dùng nhãn trạng thái tiếng Việt với mọi vai trò

**Trạng thái:** Đã chốt (2026-11-25) · ISSUES #4 (Gateway), ISSUES (trang)

**Bối cảnh:** `technician.md` và spec mục 10 quy định KTV thấy "nhãn (MÃ)", ví dụ "Chờ khách hàng xác nhận (WAITING_FOR_CUSTOMER_APPROVAL)"; `statusLabel` của trang trả "nhãn – MÃ" cho KTV. Người test thấy mất thiện cảm: kỹ thuật viên không phải dev.

**Phương án:** (a) giữ mã cho KTV; (b) chỉ nhãn với mọi vai trò; (c) chỉ nhãn, mã chỉ khi giải thích lỗi.

**Quyết định:** (b). Sửa `technician.md`, `statusLabel`, spec mục 10.

**Tradeoff:** được: thân thiện, thống nhất giữa hai vai trò. Mất: KTV đối chiếu với nơi hiện mã (log, giao diện quản trị) khó hơn; bot không còn nói mã khi KTV hỏi về mã cụ thể (có thể vẫn trả lời nếu được hỏi đích danh).

## ADR-019 KB và giọng trả lời cho kỹ thuật viên theo ngôn ngữ nghiệp vụ

**Trạng thái:** Đã chốt (2026-11-25) · ISSUES #5 (Gateway)

**Bối cảnh:** KB lấy từ "Repair Service Detailed Specification" và openapi (bảng mã HTTP 401/403/409/422, `IDEMPOTENCY_KEY_MISMATCH`…); prompt KTV cho phép giải thích mã lỗi kỹ thuật. Câu trả lời cho KTV giống giảng bài cho dev.

**Phương án:** (a) giữ; (b) viết lại KB cho người dùng cuối (thao tác, ý nghĩa, việc cần làm), bỏ mã HTTP và thuật ngữ API; giữ tài liệu kỹ thuật ở `docs/` cho dev; đổi giọng prompt.

**Quyết định:** (b); KB có nguồn ghi rõ, kiểm bằng eval `mvp`.

**Tradeoff:** được: câu trả lời dễ hiểu với KTV và khách. Mất: phải duy trì hai bộ tài liệu (KB nghiệp vụ và tài liệu kỹ thuật) và giữ chúng khớp nhau; KTV muốn hiểu lỗi kỹ thuật phải hỏi dev.

## ADR-020 Thông tin có trong dữ liệu thì nói chắc chắn

**Trạng thái:** Đã chốt (2026-11-25) · ISSUES #6 (Gateway)

**Bối cảnh:** Bot dùng "thường là", "có thể là" cả với thông tin có trong KB hay kết quả tool. (Hiện chưa dùng RAG: KB nằm thẳng trong prompt; quy tắc áp dụng cho mọi dữ liệu được cung cấp.)

**Quyết định:** thêm quy tắc vào `common.md`: thông tin lấy từ tài liệu tham khảo hoặc kết quả công cụ thì nói khẳng định; chỉ nói không chắc khi dữ liệu không có (và khi đó nói rõ là chưa có thông tin, không đoán). Thêm câu kiểm vào eval.

**Tradeoff:** được: câu trả lời đáng tin hơn, ngắn hơn. Mất: khi tài liệu sai hoặc cũ, bot khẳng định điều sai; cần tài liệu được cập nhật và có nguồn.

## ADR-021 Không in tên kỹ thuật viên

**Trạng thái:** Đã chốt (2026-11-25) · ISSUES #7 (Gateway)

**Bối cảnh:** Phiếu và lịch sử chỉ có `technician_id` / `updated_by` (số). Identity có `GET /api/v1/identity/users/{userId}` trả `userId`, `roleId`, `username`, `email`, `status` (không có họ tên), nhưng API Gateway chặn mọi `/api/identity/users` với ai không phải ADMIN (`GatewayAuthInterceptor.java`: `roleId != 1` → 403), nên KTV không gọi được.

**Quyết định:** hiện không có API dùng được → không in tên: bot nói "kỹ thuật viên được giao", hoặc "bạn" khi đó là chính người hỏi; không đọc số id cho người dùng. Không theo đuổi việc lấy tên kỹ thuật viên (người dùng chốt 2026-11-25): không yêu cầu nhóm Identity / API Gateway mở API, không thêm tool.

**Tradeoff:** được: không cần sửa service khác; không lộ email nhân viên. Mất: KTV không biết ai đang giữ phiếu qua chatbot; mở quyền đọc user cho nhân viên là thay đổi phân quyền ở `api-gateway` cần cân nhắc riêng.

## ADR-022 Lịch sử chat lưu phía server để hiển thị; model chỉ nhận vài lượt gần nhất; không RAG

**Trạng thái:** Đã chốt (2026-11-25) · TODO (Gateway, trang)

**Bối cảnh:** Trang giữ hội thoại trong `sessionStorage` (`assistant:conversation:<userId>`): mất khi đăng xuất hoặc đóng tab; Gateway không giữ trạng thái; `llm_calls` chỉ ghi khi người dùng đồng ý, dùng để fine-tune, không ai đọc lại.

**Phương án:** (a) giữ `sessionStorage`; (b) `localStorage` (giữ qua lần mở sau trên cùng trình duyệt); (c) lưu phía server theo người dùng, hiển thị khi đăng nhập lại; model nhận vài lượt gần nhất (ADR-014), có thể kèm tóm tắt; (d) như (c) và cho model đọc lịch sử cũ qua RAG.

**Quyết định:** (c); không làm (d).

**Vì sao chấp nhận cho Gateway có trạng thái:** đến nay Gateway là dịch vụ không trạng thái (ngoài log và đồng ý thu thập): mọi thứ cần cho một lượt đến từ request. Lưu lịch sử chat đổi điều đó. Chấp nhận vì: lịch sử phải theo người dùng chứ không theo trình duyệt (đăng nhập máy khác, đăng nhập lại); Gateway đã là nơi duy nhất thấy cả câu hỏi và câu trả lời, đã có `dataDir`, `user_ref` (băm, không lưu user_id thô), thời hạn lưu (`retentionDays`) và lệnh `delete-user`; để ở trang (`localStorage`) không theo được người dùng; để ở một service khác của stack thì thêm phụ thuộc chéo cho một tính năng của chatbot.

**Tradeoff:**
- Được: đổi máy hay đăng nhập lại vẫn thấy lịch sử; giới hạn ngữ cảnh gửi model (ADR-014) độc lập với lượng lịch sử hiển thị; dữ liệu nằm cùng chỗ với log, cùng quy tắc xoá và thời hạn.
- Mất (cái giá của việc có trạng thái): không còn chạy nhiều bản Gateway sau load balancer một cách đơn giản (cần lưu trữ dùng chung, ví dụ DB, thay vì file trong `dataDir`); restart hay di chuyển máy phải mang theo `dataDir` (ADR-029 để backup được); thêm dữ liệu cá nhân phải bảo vệ, có thời hạn và xoá được; phải quyết định với người **không** đồng ý thu thập (đề xuất: vẫn lưu để hiển thị, tách khỏi dữ liệu fine-tune, thời hạn ngắn) và ghi rõ trong thông báo thu thập; thêm API, test, và đường lỗi khi lưu trữ hỏng (không được làm hỏng lượt chat).
- (d) bị loại: lợi ích nhỏ với hội thoại tra cứu ngắn, thêm rủi ro dữ liệu cá nhân bị đưa vào prompt, cần đồng ý riêng, thêm độ trễ embed.

## ADR-023 Kiểm tra câu trả lời: đối chiếu với kết quả tool, chặn thuật ngữ nội bộ

**Trạng thái:** Đã chốt (2026-11-25) · TODO (Gateway)

**Bối cảnh:** Đang có: leak guard (chỉ chống lộ system prompt), kiểm tham số tool theo hợp đồng ở trình duyệt, thao tác ghi bắt buộc thẻ xác nhận, kết quả tool bọc trong `<tool_data>`. Chưa có kiểm tra nội dung câu trả lời.

**Phương án:** (a) kiểm sau khi stream xong (cảnh báo hay gắn nhãn); (b) kiểm trong lúc stream (như leak guard); (c) dùng model thứ hai chấm.

**Quyết định:** (a)+(b) với quy tắc tất định: số tiền, mã phiếu/yêu cầu, trạng thái trong câu trả lời phải xuất hiện trong kết quả tool của lượt đó (không thì ghi log `ops` và, nếu chắc chắn, gắn cảnh báo); chặn mã trạng thái và thuật ngữ nội bộ khi trả lời khách (kết hợp ADR-018). Không dùng (c) vì thêm độ trễ và chi phí.

**Tradeoff:** được: bắt được bịa số liệu, lộ thuật ngữ. Mất: báo động nhầm (định dạng số khác: 1.500.000 so với 1500000; số trong câu hỏi của người dùng), cần chuẩn hoá trước khi so; kiểm trong lúc stream chỉ cắt được, không sửa được câu trả lời.

## ADR-024 Hỏi lại người dùng khi câu hỏi mơ hồ

**Trạng thái:** Đã chốt (2026-11-25) · TODO (Gateway)

**Bối cảnh:** Prompt chỉ bảo hỏi chọn khi công cụ tìm ra nhiều kết quả.

**Quyết định:** quy tắc chung trong `common.md`: hỏi một câu ngắn khi câu hỏi mơ hồ và câu trả lời phụ thuộc vào điểm mơ hồ đó; không hỏi khi công cụ tự tra được (ví dụ khách nói "máy của tôi" thì liệt kê yêu cầu trước). Thêm mẫu vào eval.

**Tradeoff:** được: ít trả lời sai ý, ít thao tác ghi nhầm. Mất: thêm một lượt hội thoại; model nhỏ có thể hỏi quá nhiều (gây phiền) hoặc quá ít; cần eval cân bằng.

## ADR-025 Monitoring: số liệu từng lượt trên trang test và dashboard tổng hợp

**Trạng thái:** Đã chốt (2026-11-25) · TODO (Gateway, trang)

**Bối cảnh:** Khi test chỉ thấy câu trả lời, không biết vì sao chậm hay rỗng. Dòng cuối của Ollama đã có `total_duration`, `load_duration`, `prompt_eval_count`, `prompt_eval_duration`, `eval_count`, `eval_duration`, `done_reason`, và Gateway chuyển nguyên luồng cho trang; log `ops` mới ghi độ trễ và token.

**Quyết định:** trang test hiện dưới mỗi câu trả lời: model, thời gian tới chữ đầu, tổng thời gian, thời gian nạp model / xử lý prompt / sinh chữ, token, có suy nghĩ không, có bị cắt (`done_reason`), correlation id (lấy từ dòng cuối; kiểm tra `ChatOllama` có giữ các trường này trong `response_metadata` không, nếu không thì Gateway gửi thêm một dòng số liệu). Gateway ghi thêm các thời gian trên vào `ops`; dashboard tổng hợp từ `ops` (số lượt, độ trễ trung bình/p95, lỗi, token theo ngày) dưới dạng lệnh `gateway-data` hoặc trang tĩnh.

**Tradeoff:** được: biết ngay phần nào chậm, lượt nào bị cắt. Mất: lộ thông tin vận hành cho người dùng nếu bật ở giao diện thật (chỉ bật ở trang test hoặc cho KTV); thêm trường log, dashboard cần nơi chạy.

## ADR-026 Test thao tác ghi: eval chạy thật và thêm case thủ công

**Trạng thái:** Đã chốt (2026-11-25) · TODO (Gateway, trang)

**Bối cảnh:** Eval có các mẫu thao tác ghi nhưng chỉ chấm model đề xuất đúng tool và tham số, không bấm Xác nhận; `manual-test-cases.md` đã có case ghi (B3, B4, B5.3–5.4, C2, D4) nhưng chưa phủ mọi bước chuyển và nhánh lỗi.

**Quyết định:** (1) eval đầu cuối: trên dữ liệu seed (chạy `seed.py` trước mỗi lần, ADR-037), thực hiện lời gọi ghi đã được xác nhận qua executor thật, rồi đọc lại phiếu để kiểm trạng thái, chi phí, người cập nhật; gồm cả từ chối, sai quyền (403), sai bước (409). (2) Thêm case thủ công cho mọi bước chuyển và nhánh lỗi.

**Tradeoff:** được: biết thao tác ghi thật sự đúng, không chỉ đề xuất đúng. Mất: eval cần stack đang chạy và làm thay đổi dữ liệu (phải seed mới mỗi lần), chạy lâu hơn; không chạy được trong CI nếu CI không dựng stack (thêm workflow e2e phải hỏi trước).

## ADR-027 `bge-m3` chạy bằng Ollama cùng compose với Gateway

**Trạng thái:** Đã chốt (cùng compose 2026-11-24, container riêng 2026-11-25) · TODO (Gateway)

**Bối cảnh:** `bge-m3` dùng cho RAG của KB, thuộc về Gateway (không độc lập như API model chat, ADR-001). Hiện gọi Ollama trên máy host qua `host.docker.internal`.

**Phương án:** (a) service `embed` riêng (image `ollama/ollama`) trong `compose.yaml` của Gateway; (b) chạy Ollama trong chính container Gateway.

**Quyết định:** cùng `compose.yaml`; đề xuất (a): Gateway `depends_on` service healthy, `EMBED_BASE_URL: http://embed:11434`, tự `ollama pull bge-m3` lần đầu.

**Tradeoff:** (a) được: vòng đời tách riêng (đổi phiên bản Ollama không build lại Gateway), image Gateway vẫn 30 MB, healthcheck riêng. Mất: thêm một container, một volume model (~1,2 GB). (b) được: một container; mất: image lớn, hai tiến trình trong một container (cần supervisor), Ollama chết kéo cả Gateway. Hiện chưa vai trò nào dùng RAG nên chưa chặn deploy.

## ADR-028 Gateway đi qua Nginx của stack, vào mạng `retailcare`

**Trạng thái:** Đã chốt (2026-11-25) · TODO (Gateway)

**Bối cảnh:** Trình duyệt gọi thẳng `:8090` bằng HTTP; trên domain thật với trang HTTPS, trình duyệt chặn (mixed content). Thay ADR-012.

**Quyết định:** route `/api/assistant/` trong `infrastructure/nginx/default.conf` tới Gateway; Gateway vào `retailcare-network` (khai báo `external`); bỏ cổng 8090 ra ngoài nếu không cần. Cách làm: sửa `default.conf` trên một nhánh riêng tạo từ `main` (đã pull mới nhất), mở PR và merge vào `main` trước; nếu nhánh chatbot cần route đó để chạy thì sửa tạm thời trên nhánh chatbot, bỏ khi `main` đã có.

**Tradeoff:** được: HTTPS và cùng origin (gần như không cần CORS), một điểm vào. Mất: stack phải chạy trước Gateway (mạng `external`); hai compose phụ thuộc nhau; Nginx phải tắt buffer cho stream NDJSON (`proxy_buffering off`).

## ADR-029 Log ra bind mount để backup được

**Trạng thái:** Đã chốt (2026-11-25) · TODO (Gateway)

**Bối cảnh:** `compose.yaml` dùng named volume `assistant_data`; backup thư mục không lấy được (cùng lý do ADR-005).

**Quyết định:** `./data:/app/data` (đã có trong `.gitignore` là `/data/`).

**Tradeoff:** được: backup thư mục có cả log, cache embedding, đồng ý thu thập. Mất: quyền ghi của user `gateway` (uid trong container) lên thư mục host phải đúng; log chứa nội dung hội thoại (người đã đồng ý), backup phải giữ kín.

## ADR-030 Timeout đọc header của server là một khóa cấu hình

**Trạng thái:** Đã chốt (2026-11-25) · TODO (Gateway)

**Bối cảnh:** Server Go chưa có `ReadHeaderTimeout` (chống slowloris); quy tắc dự án cấm giá trị mặc định trong code.

**Quyết định:** thêm khóa vào `config.json` và dùng `http.Server{ReadHeaderTimeout: ...}`. Không đặt timeout ghi (stream có thể dài).

**Tradeoff:** được: chống giữ kết nối treo. Mất: thêm một khóa bắt buộc; đặt quá ngắn làm hỏng client mạng chậm.

## ADR-031 Chưa dựng image sẵn qua registry/CI

**Trạng thái:** Đã chốt (2026-11-25) · TODO (Gateway)

**Quyết định:** tạm thời mỗi máy build từ source (`docker compose up -d --build`, chỉ cần Docker). Khi cần nhiều máy, build và đẩy image trong CI (hỏi trước khi thêm workflow chạy test e2e).

**Tradeoff:** được: không cần registry và secrets CI. Mất: mỗi máy build lâu hơn, có thể build ra bản khác nhau nếu khác commit.

## ADR-032 Hiển thị markdown: bảng (GFM), khối biểu đồ, ảnh theo danh sách host

**Trạng thái:** Đã chốt (2026-11-25) · ISSUES, TODO (trang)

**Bối cảnh:** `react-markdown` đang không có `remark-gfm`, nên bảng markdown hiện thành chữ thô. Muốn hiện bảng, biểu đồ, ảnh (ví dụ `image_url` của sản phẩm) và danh sách đẹp hơn, trong `modules/assistant/ui` (dùng chung cho trang test và `frontend/web`).

**Phương án:** biểu đồ: (a) model in khối ` ```chart ` JSON theo một lược đồ, trang vẽ bằng thư viện biểu đồ; (b) chỉ trang tự vẽ từ kết quả tool (như ADR-033). Ảnh: (a) cho mọi URL; (b) chỉ host trong danh sách cấu hình.

**Quyết định:** thêm `remark-gfm`; khối ` ```chart ` theo lược đồ cố định (system prompt mô tả, trang kiểm lược đồ, sai thì hiện dạng code); ảnh chỉ từ host trong cấu hình (`imageHosts`, chỉ `https`); bỏ HTML thô. Khi làm (2026-11-25) đổi một điểm: biểu đồ vẽ bằng **SVG tự viết** (cột, đường; tối đa 24 nhãn, 4 series) thay vì thư viện biểu đồ, vì trợ lý sửa chữa chỉ cần vài biểu đồ đơn giản và thư viện sẽ thêm hàng trăm KB vào bundle.

**Tradeoff:** được: câu trả lời dễ đọc; SVG tự viết không thêm dependency. Mất: chỉ có loại biểu đồ đơn giản (muốn tròn, chồng cột… phải tự viết hoặc khi đó mới thêm thư viện); `remark-gfm` thêm một dependency; model nhỏ có thể in sai lược đồ; ảnh từ host ngoài có thể lộ địa chỉ IP người dùng và bị dùng để theo dõi (lý do có danh sách host); system prompt dài thêm.

## ADR-033 Lịch sử phiếu dạng timeline do trang tự vẽ từ kết quả tool

**Trạng thái:** Đã chốt (2026-11-25) · TODO (trang)

**Phương án:** (a) system prompt quy định khối ` ```timeline ` thống nhất với trang, model in ra, trang dịch thành roadmap; (b) executor của `get_repair_history` trả dữ liệu cho trang vẽ timeline trực tiếp; model chỉ viết một câu tóm tắt.

**Quyết định:** (b) cho dữ liệu có cấu trúc (lịch sử phiếu, có thể cả danh sách yêu cầu); (a) chỉ dùng cho nội dung model tự tổng hợp (ADR-032).

**Tradeoff:** (b) được: luôn đúng dữ liệu và định dạng, không tốn token để model in lại; mất: trang phải biết tool nào có giao diện riêng, giao diện chatbot gắn với hợp đồng tool. (a) được: một cơ chế chung; mất: model 4B/9B dễ in sai định dạng hoặc sai dữ liệu, prompt dài thêm.

## ADR-034 Lưu UTC, hiển thị giờ Việt Nam ở executor của trang

**Trạng thái:** Đã chốt (2026-11-25) · ISSUES (trang)

**Bối cảnh:** Repair trả thời gian UTC (`…Z`); executor đưa thẳng cho model, nên bot đọc ra giờ GMT+0. Gateway và DB lưu UTC.

**Phương án:** (a) DB lưu giờ Việt Nam; (b) giữ UTC ở mọi nơi lưu, đổi sang `Asia/Ho_Chi_Minh` (`dd/MM/yyyy HH:mm`) trong executor trước khi đưa cho model; (c) để model tự đổi.

**Quyết định:** (b).

**Tradeoff:** được: dữ liệu lưu không đổi, hiển thị đúng giờ. Mất: múi giờ cố định trong cấu hình trang (người dùng ở múi giờ khác thấy giờ Việt Nam); log và câu trả lời khác múi giờ khi đối chiếu (ghi rõ trong tài liệu). (c) bị loại: model đổi giờ hay sai.

## ADR-035 Trang báo lỗi khi câu trả lời rỗng

**Trạng thái:** Đã chốt (2026-11-25) · ISSUES (trang), ISSUES #1 (Gateway)

**Bối cảnh:** Khi model trả `content` rỗng (ví dụ `done_reason` = `length`), trang không hiện gì, người dùng tưởng bot treo.

**Quyết định:** lượt kết thúc mà không có chữ và không có lời gọi tool thì trang hiện thông báo theo nguyên nhân ("hội thoại quá dài, hãy bắt đầu hội thoại mới" khi `length`; thông báo chung trong trường hợp khác); Gateway ghi `done_reason` vào `ops`.

**Tradeoff:** được: người dùng biết phải làm gì. Mất: thêm câu chữ và nhánh xử lý; phải phân biệt với lượt chỉ gọi tool (không có chữ nhưng hợp lệ).

## ADR-036 Xuất bản ghi hội thoại khi test tay

**Trạng thái:** Đã chốt (2026-11-25) · TODO (trang)

**Bối cảnh:** Khi test tay cần lưu câu hỏi và câu trả lời theo từng case để đối chiếu. `ops` không có nội dung; `llm_calls` chỉ ghi khi đồng ý thu thập và nằm trong volume của Gateway.

**Phương án:** (a) tài khoản test chọn "Đồng ý", rồi `gateway-data export` lọc theo correlation id; (b) nút "Tải bản ghi hội thoại" trên trang test, xuất JSON/Markdown gồm câu hỏi, câu trả lời, lời gọi tool, correlation id, số liệu ADR-025, ô ghi số case.

**Quyết định:** (b) cho test tay; (a) vẫn dùng được khi cần dữ liệu phía server.

**Tradeoff:** (b) được: một thao tác, đúng những gì người test thấy, không phụ thuộc đồng ý thu thập. Mất: chỉ có ở trang test; bản ghi nằm ở máy người test (có thể chứa dữ liệu khách test).

## ADR-037 Seed chatbot ở `test-data/chatbot/`, mỗi lần chạy reset về dữ liệu seed

**Trạng thái:** Đã chốt (2026-11-25)

**Bối cảnh:** Script seed nằm trong `frontend/test-assistant-web` dù nó ghi vào cả 4 service; chạy lại không đưa phiếu về trạng thái ban đầu nên sau khi test (đồng ý, trả máy…) dữ liệu lệch khỏi test case, và `--new` sinh mã mới khiến mã trong test case không dùng được.

**Phương án:** (1) giữ nguyên, dùng `--new`; (2) `docker compose down -v` rồi seed (xoá cả dữ liệu không phải test); (3) script tự xoá đúng dữ liệu nó đã seed bằng SQL rồi seed lại qua API.

**Quyết định:** (3). `test-data/chatbot/` ở gốc repo gồm `seed.py` (Python thư viện chuẩn, uv quản lý), `config.json` (stack), `manual-test-cases.md`, README; bộ dữ liệu chuẩn `docs/final/repair-seed-data.json`. Mỗi lần chạy: xoá các yêu cầu của khách test, do tài khoản test tạo hoặc cho thiết bị test (kể cả yêu cầu tạo lúc test), khách test, catalog test, tài khoản test (token và thông báo xoá theo); đặt bộ đếm mã về số lớn nhất còn lại + 1; rồi seed lại qua API (ADR-010). Nhờ vậy phiếu luôn là 7004–7010 trên stack chỉ có dữ liệu mẫu, và test case ghi được mã cụ thể. Không có file test riêng: kiểm chứng bằng chạy thật trên stack local (người dùng chọn).

**Tradeoff:** được: dữ liệu và mã luôn khớp test case; không đụng dữ liệu không phải test; seed không phụ thuộc trang test. Mất: lệnh xoá phụ thuộc tên bảng và cột của 4 service (đổi schema thì phải sửa script); đặt lại bộ đếm chỉ cho mã cũ nếu không ai tạo dữ liệu sau dữ liệu test; người test khác cần uv; không có test tự động cho script.

## ADR-038 Executor tự gắn tên khách hàng và tên máy vào kết quả tra cứu

**Trạng thái:** Đã chốt (2026-11-25) · ISSUES #8 (Gateway)

**Bối cảnh:** Repair chỉ trả `customer_id` và `variant_id`, nên bot chỉ nói được "khách hàng #2", "mã biến thể 900011", hoặc đoán. Họ tên khách nằm ở Sales (`customers.fullname`, có `GET /customers/{id}`), tên máy ở catalog (`GET /product_variants/{id}`). Không service nào có tên nhân viên (ADR-021).

**Phương án:** (A) thêm tool `get_customer` / tra biến thể, model gọi sau khi đọc yêu cầu; (B) executor của `get_service_request` / `list_service_requests` tự tra tên rồi đưa vào bản tóm tắt.

**Quyết định:** (B). `ToolExecutor.lookups` nêu các id cần tên; `lookUpNames` (executor) gọi Sales và catalog song song, mỗi id một lần, rồi `summarize` thêm `customer_name` (chỉ với kỹ thuật viên: khách hàng chỉ xem yêu cầu của chính mình) và `device` cho từng thiết bị. Tra tên lỗi thì bỏ trường tên (không bịa, không làm hỏng câu trả lời); vẫn giữ id. Hợp đồng tool không đổi tham số, chỉ thêm vào mô tả rằng kết quả có tên. Trang test hiện các lần tra tên thành bước con dưới tool ("Tra tên khách hàng", "Tra tên 3 máy (đọc được 2)"), có trong bản ghi hội thoại, để người test thấy agent đã làm những gì mà không cần thêm lượt gọi model. Chuỗi nhiều tool call vẫn dùng ở chỗ model phải chọn bước tiếp theo theo kết quả (tạo yêu cầu: tìm khách → tìm sản phẩm → thẻ).

**Tradeoff:** được: không thêm lượt gọi model (mỗi lượt 5–15 giây với model 9B; theo A, model phải đọc yêu cầu, thấy cần tên, gọi tool thứ hai rồi mới trả lời), model không thể quên tra tên; không đổi tham số tool. Mất: mỗi lần đọc yêu cầu thêm vài lệnh HTTP (danh sách 20 yêu cầu: tối đa 20 khách + số máy khác nhau, chạy song song); executor phụ thuộc thêm hai API của Sales và catalog; tên chỉ có ở yêu cầu, chưa có ở `get_repair_record` (phiếu không có `customer_id`).

## ADR-039 Tự làm ấm model khi file model chat đổi

**Trạng thái:** Đề xuất (2026-11-25) · TODO (Gateway)

**Bối cảnh:** Chạy lại `connect-llm.sh` sau khi tái deploy model ghi `llm-api/config.json` mới; Gateway đọc lại file ở request kế tiếp (ADR về đọc lại file model) nhưng chỉ làm ấm khi trang mở chat. Người đang chat nên câu kế tiếp gặp model nguội: nạp model (~14 s đo trên Colab T4) và có khi cả khởi động lạnh của Modal.

**Phương án:** (1) giữ nguyên; (2) `connect-llm.sh` tự gửi lệnh làm ấm sau khi ghi file; (3) Gateway làm ấm khi phát hiện file đổi, phát hiện bằng kiểm tra định kỳ.

**Quyết định (đề xuất):** (3). `OnChange` gọi `WarmUp` (và tra khả năng suy nghĩ) với model mới; một vòng kiểm tra mtime + size theo chu kỳ trong `config.json` để đổi file được thấy ngay cả khi không có request.

**Tradeoff:** được: làm ấm đúng `num_ctx`, `keep_alive` của Gateway (script không biết các giá trị này; làm ấm với `num_ctx` khác khiến Ollama nạp lại); không phụ thuộc script nào ghi file (sửa tay cũng được). Mất: thêm một vòng lặp nền và một khoá cấu hình; mỗi lần đổi model là một lần nạp model kể cả khi chưa ai chat (với Modal là thời gian GPU tính tiền, trong `scaledownWindowMinutes`).

