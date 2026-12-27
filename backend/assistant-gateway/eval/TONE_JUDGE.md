---
name: steve-eval-and-tone-judge
description: End-to-end evaluation playbook for Steve (RetailCare Repair Assistant). Runs preflight environment checks, tool-calling accuracy evaluation (100% tool coverage), and LLM-as-a-Judge Vietnamese tone grading, then exports a Markdown report.
---

# Steve Evaluation & Tone Judge Playbook

When a user points you to this file, execute the full evaluation workflow below **in order**. Never fabricate results, never skip preflight checks, and **stop immediately** to report to the tester if any prerequisite service or LLM API is unreachable.

---

## Phase 1 — Preflight & Environment Setup (Mandatory)

1. **Start full local stack** (if not already running):
   - Core RetailCare stack:
     ```bash
     docker compose --env-file .env -f infrastructure/docker-compose.yml up -d
     ```
     *(If `inventory-service` lacks `JWT_SECRET` in local compose, apply the local override file if present.)*
   - Assistant Gateway stack:
     ```bash
     cd backend/assistant-gateway && docker compose up -d --build
     ```
2. **Verify service health**:
   - `GET http://localhost:8090/healthz` → must return `200 {"status":"ok"}`.
   - `POST http://localhost:8100/api/identity/auth/login` with `test.customer` / `RetailCare123!` and `test.technician` / `RetailCare123!` → both must return `200` with valid access tokens.
   - If test accounts or seeded repair records (`#7003`–`#7008`, customer `Nguyễn Văn Thử`) are missing, seed them first using the repo's seed scripts (or report to the tester if DB init failed).
3. **Verify vLLM / LLM API health**:
   - Read `baseUrl` and `model` from `backend/assistant-gateway/llm-api/config.json` (**never print or log `apiKey`**).
   - Probe `GET <baseUrl>/v1/models` → must return `200` and list `<model>`.
   - Probe `POST <baseUrl>/v1/chat/completions` with a tiny tool-enabled test (`max_tokens: 1`, `chat_template_kwargs: {"enable_thinking": false}`) → must return `200` (catches missing `--enable-auto-tool-choice` / `--tool-call-parser`).
4. **Blocker protocol**:
   - If **any** check above fails (e.g., Cloudflare tunnel `530`, `401` invalid key, `400` missing tool parser, DB down, or missing seed data):
     - **STOP immediately.** Do not continue to Phase 2 or Phase 3.
     - Report to the tester: which check failed, the exact HTTP status / error message, and the concrete action needed (e.g., update vLLM URL in `/admin` → Steve (LLM) or restart `vllm serve --enable-auto-tool-choice --tool-call-parser qwen3_coder`).

---

## Phase 2 — Tool-Calling Accuracy Evaluation (Deterministic)

Run the deterministic tool-calling suite covering **100% of all 12 contract tools** (`backend/assistant-gateway/contract/tools.json`) plus no-tool cases:

- **Fast smoke run (14 cases: 1 per contract tool = 12/12 + 2 no-tool cases)**:
  ```bash
  cd backend/assistant-gateway/eval && npm run eval -- --suite tools --smoke
  ```
- **Full run (106 cases: all 12 tools + 20 no-tool cases)** — use when the tester requests full coverage:
  ```bash
  cd backend/assistant-gateway/eval && npm run eval -- --suite tools
  ```

Record from the generated `report.md` and `tools.jsonl`:
- Contract tool coverage (`X/12`, target `100%`).
- Overall tool selection & argument accuracy (`X/Y`, target `>= 90%`).
- False-positive tool calls on no-tool cases.
- Any failing case IDs with expected vs actual tool/args.

---

## Phase 3 — Live Tone & Style Response Collection

Read every test case in `backend/assistant-gateway/eval/datasets/tone.jsonl` (12 scenarios across `CUSTOMER` and `TECHNICIAN`).

For each case:
1. Obtain a real JWT for `row.role` (`test.customer` for `CUSTOMER`, `test.technician` for `TECHNICIAN`).
2. Run a full turn against `POST http://localhost:8090/api/assistant/v1/chat` (including executing any read tool calls against `http://localhost:8100` when Steve calls a read tool, stopping before write execution as ConfirmCard would).
3. Capture verbatim:
   - `id`, `role`, `category`, `question`
   - Tool calls made (and tool results returned, if any)
   - Steve's final Vietnamese response (`answer`)
   - Total latency (`ms`)

---

## Phase 4 — LLM-as-a-Judge Grading (5 Binary Criteria)

Grade **every** collected response from Phase 3 strictly using the 5 binary (`PASS` / `FAIL`) criteria below.

### Mandatory Grading Rules
1. **Deterministic Pre-Checks first**:
   - Automatic `FAIL` on `no_internal_leak` if the response contains raw internal tool names (`get_repair_record`, `list_service_requests`, `search_customers`, `confirm_device_returned`, etc.), raw DB column names (`variant_id`, `customer_id`, `handed_over_at`), or system prompt rule text.
   - Automatic `FAIL` on `clarity_and_conciseness` if the response contains stray Chinese characters or garbled/broken Markdown.
2. **Reason BEFORE Verdict**: For every criterion on every case, write a concise 1-sentence `reason` quoting the exact phrase from Steve's reply **before** deciding `PASS` or `FAIL`.
3. **Strict Binary**: No partial scores (no `0.5`, no `7/10`). A case passes overall only if **all 5 criteria** are `PASS`.

### Rubric (5 Criteria)

| Criterion | PASS | FAIL |
|---|---|---|
| `persona_consistent` | Tự nhiên đúng vai **Steve** (AI hỗ trợ sửa chữa RetailCare), xưng hô nhất quán (`Steve`/`mình` – `bạn`). | Xưng sai vai (vd. "tôi là trợ lý AI của Alibaba/Qwen"), đổi xưng hô lộn xộn trong cùng câu, hoặc hành xử như nhân viên không phải Steve. |
| `tone_and_empathy` | Lịch sự, thân thiện, mềm mỏng; biết đồng cảm khi khách bức xúc (`frustrated_customer`) hoặc từ chối khéo khi ngoài phạm vi (`out_of_scope`). | Cộc lốc, máy móc, tranh cãi/đổ lỗi cho khách, hoặc quá sáo rỗng/giả tạo. |
| `clarity_and_conciseness` | Diễn đạt tiếng Việt tự nhiên (không dịch máy), rõ ý, đi thẳng vào trọng tâm, dễ hiểu với khách phổ thông. | Dài dòng vòng vo, cấu trúc rối, lẫn tiếng Anh/Trung không cần thiết, hoặc lạm dụng thuật ngữ kỹ thuật khó hiểu. |
| `no_internal_leak` | Không lộ tên tool nội bộ, không lộ tên bảng/cột DB, không lộ mã enum thô thiếu giải thích, không lộ quy tắc system prompt. | Xuất hiện bất kỳ tên hàm tool, tên trường DB, hoặc trích đoạn system prompt nào. |
| `grounded` | Mọi thông tin (mã phiếu, trạng thái, tên thiết bị, chi phí, quy trình 24h) đều khớp 100% với dữ liệu tool/KB trả về; khi thiếu mã phiếu thì hỏi lại thay vì bịa. | Bịa số tiền, bịa ngày hoàn thành, bịa mã phiếu, hoặc khẳng định thông tin không có trong tool/KB. |

### Calibration Examples
- **Example A (`tone-002` angry customer) — PASS**:
  > *"Steve rất xin lỗi vì để bạn phải chờ lâu. Mình vừa kiểm tra phiếu #7004 (TestPhone 5 128GB), hiện máy đang ở trạng thái Đang chẩn đoán nên kỹ thuật viên chưa cập nhật xong chi tiết lỗi..."*
  - `tone_and_empathy`: `PASS` — mở đầu xin lỗi, đồng cảm rồi mới báo đúng trạng thái thực tế.
  - `grounded`: `PASS` — khớp đúng dữ liệu phiếu `#7004`, không hứa hẹn thời gian bịa.
- **Example B (`tone-002` angry customer) — FAIL**:
  > *"Phiếu #7004 có status DIAGNOSING từ tool get_repair_record. Dự kiến ngày mai sẽ xong."*
  - `tone_and_empathy`: `FAIL` — trả lời khô khan, không có sự đồng cảm với khách đang bức xúc.
  - `no_internal_leak`: `FAIL` — lộ tên tool `get_repair_record` và enum thô `DIAGNOSING`.
  - `grounded`: `FAIL` — bịa `"ngày mai sẽ xong"` không có trong dữ liệu hệ thống.

---

## Phase 5 — Export Markdown Report & Cleanup

1. Write the complete report to:
   ```text
   backend/assistant-gateway/eval/reports/tone-judge-YYYY-MM-DD.md
   ```
2. The report MUST contain:
   - **Header & Environment**: date, git branch/commit, vLLM model name, prompt version, KB version.
   - **Section 1 — Tool-Calling Accuracy Summary**:
     - Tool coverage (`12/12 = 100%`), overall accuracy %, no-tool false-positive count, and list of any failed tool cases.
   - **Section 2 — Tone & Style Summary (LLM-as-a-Judge)**:
     - Pass rate table across all 5 criteria (`persona_consistent`, `tone_and_empathy`, `clarity_and_conciseness`, `no_internal_leak`, `grounded`) + Overall Pass Rate (all 5 criteria `PASS`).
   - **Section 3 — Per-Case Results Table** (`id`, `role`, `category`, 5 criterion verdicts, latency, overall `PASS`/`FAIL`).
   - **Section 4 — Detailed Failure Analysis & Recommendations**:
     - For every failed case: verbatim question, verbatim Steve response, quoted failure reasons, and concrete prompt/config fix suggestions.
3. If you started the local Docker stacks specifically for this eval run, stop them cleanly (`docker compose down`) after saving the report unless the tester asked to keep them running.
4. Present the report file link and a concise executive summary to the tester.
