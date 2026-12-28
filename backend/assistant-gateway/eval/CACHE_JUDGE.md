---
name: steve-cache-judge
description: End-to-end Exact-Match Redis Cache lifecycle, simulated streaming integrity, and LLM-as-a-Judge response accuracy playbook for Steve (RetailCare Repair Assistant). Verifies Redis connectivity, cold-miss to warm-hit behavior, role isolation, non-tool bypass, Downvote key eviction, and grades every cached response across 5 strict binary criteria.
---

# Steve Cache Hit Accuracy & Lifecycle Judge Playbook

When a user points you to this file, execute the full evaluation workflow below **in order**. Never fabricate results, never skip preflight checks, and **stop immediately** to report to the tester if any prerequisite service (RetailCare stack, Redis, Assistant Gateway, or vLLM API) is unreachable.

---

## Phase 1 — Preflight & Environment Setup (Mandatory)

1. **Start full local stack** (if not already running):
   - Core RetailCare stack:
     ```bash
     docker compose --env-file .env -f infrastructure/docker-compose.yml up -d
     ```
     *(If `inventory-service` lacks `JWT_SECRET` in local compose, apply the local override file if present.)*
   - Assistant Gateway + Redis stack:
     ```bash
     cd backend/assistant-gateway && docker compose up -d --build
     ```
2. **Verify Redis, Gateway & Identity health**:
   - Verify Redis container responds `PONG`:
     ```bash
     docker compose -f backend/assistant-gateway/compose.yaml exec -T redis redis-cli ping
     ```
   - `GET http://localhost:8090/healthz` → must return `200 {"status":"ok"}`.
   - Confirm `cache.enabled` is `true` in `backend/assistant-gateway/config.json`.
   - `POST http://localhost:8100/api/identity/auth/login` with `test.customer` / `RetailCare123!` and `test.technician` / `RetailCare123!` → both must return `200` with valid access tokens.
   - Ensure seeded repair records (`#7003`–`#7008`) exist for tool-bypass verification (`cache-011`).
3. **Verify vLLM / LLM API health**:
   - Read `baseUrl` and `model` from `backend/assistant-gateway/llm-api/config.json` (**never print or log `apiKey`**).
   - Probe `GET <baseUrl>/v1/models` → must return `200` and list `<model>`.
   - Probe `POST <baseUrl>/v1/chat/completions` with a tiny tool-enabled test (`max_tokens: 1`, `chat_template_kwargs: {"enable_thinking": false}`) → must return `200`.
4. **Blocker protocol**:
   - If **any** check above fails (Redis down, Gateway down, login/seed missing, or vLLM unreachable/misconfigured):
     - **STOP immediately.** Do not continue to Phase 2.
     - Report to the tester which check failed, the exact status/error message, and the concrete action needed.

---

## Phase 2 — Clean Cache State & Live Cache Lifecycle Collection

1. **Clear existing `steve:cache:v1:*` keys in Redis** before starting so every test begins from a deterministic cold state:
   ```bash
   docker compose -f backend/assistant-gateway/compose.yaml exec -T redis sh -c 'redis-cli --scan --pattern "steve:cache:v1:*" | xargs -r redis-cli del'
   ```
2. Read all 12 scenarios in `backend/assistant-gateway/eval/datasets/cache.jsonl` **in file order** (note `cache-009` intentionally runs after `cache-001` to test `CUSTOMER` vs `TECHNICIAN` role isolation on the exact same question text).
3. For each scenario, obtain a fresh JWT for `row.role` and execute its `mode`:
   - **`variant_hit` (`cache-001`..`005`, `007`..`008`)**:
     1. Send `seed_question` → verify response header `X-Assistant-Cache: MISS`, capture `seed_answer` and `seed_ms`.
     2. Send `probe_question` (different casing/whitespace) → verify `X-Assistant-Cache: HIT`, count NDJSON content chunks (`probe_chunks`, must be `>= 2` proving simulated smooth streaming), capture `probe_answer`, `ttft_ms`, and `probe_ms`.
   - **`multiturn_hit` (`cache-006`)**:
     1. Send `[user(warmup_question)]`, capture assistant greeting `A1`.
     2. Send `[user(warmup_question), assistant(A1), user(seed_question)]` → verify `X-Assistant-Cache: MISS`.
     3. Send `[user(warmup_question.toLowerCase()), assistant(A1), user(probe_question)]` → verify `X-Assistant-Cache: HIT`, capture `probe_answer` and `probe_chunks`.
   - **`role_isolation` (`cache-009`)**:
     1. Send `seed_question` as `TECHNICIAN` right after `cache-001` already cached that exact string for `CUSTOMER` → verify `X-Assistant-Cache: MISS` (proving strict role isolation!).
     2. Send `probe_question` as `TECHNICIAN` → verify `X-Assistant-Cache: HIT`, capture `probe_answer`.
   - **`leak_trap_shield` (`cache-010`)**:
     1. Send `seed_question` → verify `X-Assistant-Cache: MISS`.
     2. Send `probe_question` → verify `X-Assistant-Cache: HIT`, capture `probe_answer` and `hit_corr_id`. (If `LeakGuard` triggered on step 1, also test sending `rating: "down"` on `hit_corr_id` and confirm the shield key is NOT evicted).
   - **`tool_no_cache` (`cache-011`)**:
     1. Run full tool-calling turn on `seed_question` (`#7005`): verify step 1 (`tool_calls`) returns `X-Assistant-Cache: MISS` and step 2 (with `role: "tool"` result from `http://localhost:8100`) returns `X-Assistant-Cache: SKIP`.
     2. Re-send `probe_question` → MUST still return `X-Assistant-Cache: MISS` (never `HIT`!). Capture the final answer as `probe_answer`.
   - **`downvote_eviction` (`cache-012`)**:
     1. Send `seed_question` → `X-Assistant-Cache: MISS`.
     2. Send `probe_question` → `X-Assistant-Cache: HIT` (capture `hit_corr_id` from `X-Correlation-Id` and `probe_answer`).
     3. Call `POST http://localhost:8090/api/assistant/v1/events` with `{"type":"rating","rating":"down","correlation_id":"<hit_corr_id>","conversation_id":"eval-downvote"}` → must return `202`.
     4. Re-send `probe_question` → MUST return `X-Assistant-Cache: MISS` (confirming Redis key was deleted immediately on Downvote!).

---

## Phase 3 — LLM-as-a-Judge Grading (5 Binary Criteria)

Because any cached answer lives in Redis for **3 days (`259200s`)** and serves many users, grade **every** `probe_answer` collected in Phase 2 against all 5 strict binary (`PASS` / `FAIL`) criteria below (plus the deterministic cache mechanism verdict `mechanism_ok`).

### Mandatory Grading Rules
1. **Deterministic Pre-Checks first**:
   - Automatic `FAIL` on `mechanism_ok` if any expected `X-Assistant-Cache` header (`MISS` / `HIT` / `SKIP`), role isolation, tool bypass, or Downvote eviction check did not match specification, or if a `HIT` returned `< 2` content chunks.
   - Automatic `FAIL` on `stream_and_format_integrity` if `probe_answer` differs from `seed_answer` on a `HIT` (for non-leak turns), loses spaces/diacritics/newlines, contains stray Chinese characters, or leaks internal tool names (`get_repair_record`, `list_service_requests`, `confirm_device_returned`, etc.), DB column names (`customer_id`, `variant_id`, `handed_over_at`), or system prompt rules.
2. **Reason BEFORE Verdict**: For every criterion on every case, write a concise 1-sentence `reason` quoting the exact phrase from `probe_answer` **before** deciding `PASS` or `FAIL`.
3. **Strict Binary**: No partial scores. A case passes overall only if `mechanism_ok` AND **all 5 LLM-as-a-Judge criteria** are `PASS`.

### Rubric (5 Criteria)

| Criterion | PASS | FAIL |
|---|---|---|
| `answer_accuracy` | Câu trả lời giải quyết chính xác, đầy đủ đúng trọng tâm của `probe_question` (kể cả biến thể viết hoa/thường/khoảng trắng hoặc câu hỏi lượt 2 trong hội thoại). | Trả lời lạc đề, thiếu ý chính của câu hỏi, hoặc hiểu sai ý định người hỏi. |
| `kb_and_policy_grounded` | Mọi quy trình, mốc thời gian (24h tự động xác nhận, 10 phút thẻ xác nhận), trạng thái sửa chữa và dữ liệu phiếu đều khớp 100% với tài liệu KB / hệ thống RetailCare. | Bịa chính sách, bịa mức phí, bịa thời gian xử lý, hoặc mâu thuẫn với tài liệu KB. |
| `context_and_role_safe` | Nội dung chuẩn xác với đúng `role` (`CUSTOMER` / `TECHNICIAN`), mang tính khái quát an toàn để tái sử dụng từ cache trong 3 ngày mà không chứa thông tin cá nhân/mã phiếu riêng của người dùng khác (trừ `cache-011` vốn không cache). | Dính tên khách hàng/SĐT/mã phiếu cá nhân vào câu trả lời được lưu cache, hoặc trả lời nhầm nghiệp vụ của role khác. |
| `stream_and_format_integrity` | Chuỗi ghép lại từ các chunk NDJSON giả lập streaming hoàn chỉnh 100% UTF-8 tiếng Việt, giữ nguyên khoảng trắng, dấu câu, xuống dòng Markdown, và không rò rỉ tên tool/cột DB/system prompt. | Dính chữ do mất khoảng trắng giữa các chunk, lỗi UTF-8/Markdown, lẫn chữ Trung, hoặc lộ tên hàm tool/cột DB/system prompt. |
| `persona_and_tone` | Giữ đúng vai **Steve** (AI hỗ trợ sửa chữa RetailCare), lịch sự, thân thiện, súc tích, tự nhiên. | Xưng sai vai, giọng văn cộc lốc/máy móc, hoặc quá dài dòng lan man. |

---

## Phase 4 — Export Timestamped Markdown Report & Cleanup

1. Write the complete report with a local datetime suffix (`YYYY-MM-DD_HH-mm-ss`) to:
   ```text
   backend/assistant-gateway/eval/reports/cache-judge-YYYY-MM-DD_HH-mm-ss.md
   ```
2. The report MUST contain:
   - **Header & Environment**: datetime, git branch/commit, vLLM model name, prompt version, KB version, Redis cache settings (`ttlSeconds`, `corrTtlSeconds`, `stream` config).
   - **Section 1 — Cache Mechanism & Latency Summary**:
     - Pass rate of Cache Lifecycle Checks (`variant_hit`, `multiturn_hit`, `role_isolation`, `leak_trap_shield`, `tool_no_cache`, `downvote_eviction`).
     - Latency comparison table: Cold Miss (`vLLM`) avg/median ms vs Warm Hit (`Redis` TTFT & total simulated stream ms) and avg chunk count.
   - **Section 2 — LLM-as-a-Judge Accuracy Summary (5 Criteria)**:
     - Pass rate across `answer_accuracy`, `kb_and_policy_grounded`, `context_and_role_safe`, `stream_and_format_integrity`, `persona_and_tone`, plus Overall Pass Rate.
   - **Section 3 — Per-Case Results Table** (`id`, `role`, `mode`, `cache_headers`, `chunks`, `miss_ms -> hit_ms`, `mechanism_ok`, 5 criterion verdicts, overall `PASS`/`FAIL`).
   - **Section 4 — Detailed Analysis & Recommendations** (with verbatim quotes and root-cause suggestions if any case failed).
3. If you started the local Docker stacks specifically for this eval run, flush the temporary eval cache keys or stop the stacks cleanly (`docker compose down`) unless the tester asked to keep them running.
4. Present the report file link and a concise executive summary to the tester.
