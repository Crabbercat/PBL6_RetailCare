# chatbot-api-deploy

Nguồn GPU cho model chat của Repair Assistant theo **phương án thay thế: chỉ Modal** (`docs/chatbot/detailed-spec.md` mục 9.4.2). `podctl` chưa xong. **Hiện Modal cũng chưa dùng**: model chạy bằng Ollama local (xem `backend/assistant-gateway/README.md`); khi deploy Modal xong chỉ cần đổi `LLM_BASE_URL`, `LLM_API_KEY` của Gateway.

Ứng dụng Modal chạy Ollama trên GPU T4, model được tải sẵn vào image. Trước Ollama là một proxy nhỏ (`proxy.py`):

- chỉ nhận `Authorization: Bearer <LLM_API_KEY>`, khoá lưu trong secret của Modal;
- chỉ mở các endpoint Gateway cần: `POST /api/chat`, `GET /api/tags`, `GET /api/version`, `POST /api/show`, `POST /api/embed`. Lộ khoá cũng không pull/xoá model được;
- không chuyển khoá xuống Ollama.

Container tự tắt sau `scaledownWindowMinutes` nhàn rỗi, tối đa 1 container (`max_containers=1`) để giới hạn chi phí.

## Triển khai

```bash
cd chatbot-api-deploy
uv sync

# 1. Tạo khoá và lưu vào secret của Modal (chỉ làm một lần)
LLM_API_KEY=$(openssl rand -hex 32)
uv run modal secret create repair-assistant-llm-key LLM_API_KEY="$LLM_API_KEY"
echo "$LLM_API_KEY"   # chép vào LLM_API_KEY của Assistant Gateway

# 2. Deploy (lần đầu build image và tải model, mất vài phút)
uv run modal deploy src/chatbot_api_deploy/modal_app.py
```

URL in ra sau khi deploy (dạng `https://<workspace>--repair-assistant-llm-ollamaserver-web.modal.run`) là `LLM_BASE_URL` của Gateway.

Cấu hình nằm trong `config.json` (`chatModel` = `qwen3:4b-instruct`, `gpu` = `T4`, `scaledownWindowMinutes` = 10), đọc lúc deploy rồi ghi vào image, nên container chạy đúng giá trị đã deploy. Biến môi trường ghi đè từng khóa khi được đặt: `CHAT_MODEL=qwen3:8b GPU=L4 uv run modal deploy ...`. Code không có giá trị mặc định: thiếu hay sai khóa thì `modal deploy` dừng và in khung lỗi đỏ. Khóa bí mật duy nhất `LLM_API_KEY` nằm trong secret của Modal.

## Kiểm tra

```bash
curl -H "Authorization: Bearer $LLM_API_KEY" "$LLM_BASE_URL/api/tags"   # 200, danh sách model
curl "$LLM_BASE_URL/api/tags"                                            # 401
```

Request đầu sau khi nhàn rỗi phải chờ khởi động nguội (container + nạp model lên GPU). Gateway gửi một `POST /api/chat` không có tin nhắn khi người dùng mở khung chat để đánh thức container và nạp model trước.

## Test

```bash
uv run pytest
```

## Cần kiểm tra trước khi dùng thật (mục 9.4.2)

- Tín dụng miễn phí hằng tháng và giá GPU hiện hành của Modal; đặt giới hạn chi tiêu trong workspace.
- Thời gian khởi động nguội thực tế với model đã chọn, để chỉnh `FIRST_BYTE_TIMEOUT_MS` của Gateway.
