# TODO – Assistant Gateway

Việc còn lại của Gateway. Lỗi đã thấy nằm ở `ISSUES.md`; việc phía trang ở `frontend/test-assistant-web/TODO.md`; quyết định và tradeoff ở `docs/chatbot/ADR.md`. Ghi ngày 2026-11-24, bổ sung 2026-11-25.

## Deploy lên máy khác

- [ ] **Đi qua Nginx của stack, có HTTPS.** Quyết định: ADR-028 (thay ADR-012). Route `/api/assistant/` trong `infrastructure/nginx/default.conf` tới Gateway (tắt buffer cho stream NDJSON), Gateway vào `retailcare-network` (`external` trong `compose.yaml`; stack chạy trước), bỏ cổng 8090 ra ngoài nếu không cần. Xong khi: trang gọi cùng origin qua HTTPS, chat stream được.
- [ ] **CORS cho domain thật.** `corsOrigins` chỉ có `localhost`; trên server đặt `CORS_ORIGINS` bằng domain của trang (không cần nếu đã đi qua Nginx cùng origin).
- [ ] **Log ra bind mount.** Quyết định: ADR-029. Đổi `assistant_data` sang `./data:/app/data`, kiểm quyền ghi của user `gateway`.
- [ ] **Timeout đọc header.** Quyết định: ADR-030. Khóa mới trong `config.json`, dùng `http.Server{ReadHeaderTimeout: ...}`.
- [ ] **Hướng dẫn "Deploy lên server mới" trong README.** Clone, `.env` (`JWT_SECRET` trùng với stack trên server, `LOG_HASH_SECRET` mới), dựng API model riêng (ADR-001), cài Node để chạy `scripts/connect-llm.sh`, `docker compose up -d --build`, kiểm tra `/healthz`, seed (`test-data/chatbot/README.md`) và test theo `test-data/chatbot/manual-test-cases.md` (seed chạy trên chính server, ADR-010).
- [ ] **Kiểm tra `.env.example`** liệt kê đủ `JWT_SECRET`, `LOG_HASH_SECRET` (và `EMBED_API_KEY` tuỳ chọn) với mô tả; file đang có thay đổi chưa commit.
- [ ] **Image dựng sẵn (tuỳ chọn).** Quyết định: ADR-031. Hỏi trước khi thêm workflow CI chạy test e2e.

## Embedding (bge-m3) đi cùng Gateway

Quyết định: ADR-027 (cùng `compose.yaml` đã chốt; container riêng là đề xuất).

- [ ] Thêm service `embed` (image `ollama/ollama`, volume giữ model, healthcheck `ollama list`) vào `compose.yaml`; Gateway `depends_on` nó (healthy), `EMBED_BASE_URL: http://embed:11434` thay cho `host.docker.internal`.
- [ ] Tự tải `bge-m3` khi khởi động (service chạy một lần `ollama pull bge-m3`, hoặc lệnh khởi động của `embed`).
- [ ] Ghi lý do chọn container riêng vào README.
- Hiện chưa vai trò nào dùng RAG (log `retrieval for []`), nên chưa chặn deploy; cần trước khi chuyển KB sang RAG (ISSUES #2, ADR-016).

## Chất lượng câu trả lời và test

- [ ] **Tự làm ấm model khi đổi model chat (chạy lại `connect-llm.sh`).** Quyết định: ADR-039. Hiện Gateway chỉ làm ấm khi trang mở chat (`GET /config` → `WarmUp`), và chỉ đọc lại `llm-api/config.json` khi có request; `OnChange` chỉ `health.Reset()`. Vì vậy sau khi tái deploy model và chạy lại script, người đang chat gặp model nguội ở câu kế tiếp (nạp model ~14 s, Modal/Colab có thể lâu hơn). Cần: (1) `OnChange` gọi `WarmUp` với model mới, như lần đầu mở chat (cùng `num_ctx`, `keep_alive`), và tra luôn khả năng suy nghĩ (`thinking.Flag`); (2) phát hiện file đổi ngay, không đợi request: kiểm tra mtime + size theo chu kỳ (khoá mới trong `config.json`, ví dụ `llmApiPollMs`), cùng cơ chế đọc lại hiện có. Xong khi: chạy lại `connect-llm.sh` với model khác, log có `[llm] … changed` rồi dòng làm ấm trong vài giây mà không cần gửi tin; câu chat kế tiếp có `load_ms` ≈ 0. Có test: đổi file → `WarmUp` được gọi đúng một lần với model mới.
- [ ] **Monitoring.** Quyết định: ADR-025 (cả số liệu từng lượt trên trang test và dashboard tổng hợp). Phía Gateway: ghi `load_duration`, `prompt_eval_duration`, `eval_duration`, `done_reason`, có suy nghĩ hay không vào `ops`; nếu `ChatOllama` ở trang không giữ các trường của dòng cuối thì gửi thêm một dòng số liệu sau dòng `done`; dashboard tổng hợp từ `ops` (số lượt, độ trễ trung bình/p95, lỗi, token theo ngày; lệnh `gateway-data` hoặc trang tĩnh). Phía trang: `frontend/test-assistant-web/TODO.md`. Xong khi: nhìn một lượt là biết chậm ở nạp model, xử lý prompt hay sinh chữ.
- [ ] **Eval chạy thật thao tác ghi.** Quyết định: ADR-026. Trên dữ liệu seed mới mỗi lần (`uv run seed.py` trong `test-data/chatbot`, mỗi lần chạy là reset về dữ liệu seed), thực hiện lời gọi ghi qua executor thật như khi người dùng bấm Xác nhận, đọc lại phiếu để kiểm trạng thái, chi phí, người cập nhật; gồm đồng ý, từ chối, nhận việc, ghi chẩn đoán, hoàn tất, trả máy, Không sửa được, sai quyền (403), sai bước (409). Case thủ công tương ứng: `frontend/test-assistant-web/TODO.md`.
- [ ] **Kiểm tra câu trả lời.** Quyết định: ADR-023. Sau khi stream xong: số tiền, mã phiếu/yêu cầu, trạng thái trong câu trả lời phải có trong kết quả tool của lượt đó (chuẩn hoá định dạng số trước khi so); không khớp thì ghi `ops`. Trong lúc stream: chặn mã trạng thái và thuật ngữ nội bộ khi trả lời khách (cùng ADR-018). Xong khi: eval có mẫu bịa số liệu và bắt được.
- [ ] **Hỏi lại khi câu hỏi mơ hồ.** (quy tắc trong `prompts/v2/common.md` xong 2026-11-25; còn mẫu eval) Quyết định: ADR-024. Quy tắc trong `common.md`; mẫu eval cho cả hỏi lại đúng lúc và không hỏi thừa khi tool tự tra được.
- [ ] **Lịch sử chat lưu phía server.** Quyết định: ADR-022 (không dùng RAG cho lịch sử). Gateway lưu hội thoại theo `user_ref` (file hoặc DB), có thời hạn, `delete-user` xoá được, áp dụng quy định đồng ý thu thập; API trả lịch sử để trang hiển thị khi đăng nhập lại; model chỉ nhận các lượt gần nhất (ISSUES #1, ADR-014). Phía trang: `frontend/test-assistant-web/TODO.md`.

## Khác

- [x] (xong 2026-11-25) `docs/chatbot/detailed-spec.md`: mục 3.3 còn mô tả chế độ mock (đã bỏ, ADR-011); mục 10 quy định "nhãn – MÃ" cho KTV (ADR-018).
- [x] (xong 2026-11-25) `docs/chatbot/manual-test-checklist.md` trùng với `manual-test-cases.md`: đã xoá; test case và seed nay ở `test-data/chatbot/`.
- [x] Gộp danh sách tài khoản kiểm thử vào `docs/final/TEST_ACCOUNTS.md` và đồng bộ với seed Identity.
- [ ] Script seed (`test-data/chatbot/seed.py`) chỉ chạy với stack local (ADR-010). Để seed một server, chạy script trên chính server đó, cần repo, uv và Docker.
