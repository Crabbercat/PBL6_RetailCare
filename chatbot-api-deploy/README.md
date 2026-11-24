# chatbot-api-deploy

Nguồn model chat cho Repair Assistant. Có ba module độc lập, chọn **một**. Mỗi module có `setup.sh` (macOS/Linux) và `setup.cmd` (Windows). Script dựng nguồn model, hỏi URL/khoá nếu cần, kiểm tra URL trả lời và có đúng model, rồi ghi cho Assistant Gateway:

```
~/.config/retail-care/assistant-gateway/config.json      (ngoài repo, quyền 600)
{ "llm": { "baseUrl": "https://…", "apiKey": "…" } }     (apiKey: null khi nguồn không cần khoá)
```

Gateway đọc file đó, dù chạy bằng `go run ./cmd/gateway` hay Docker (`compose.yaml` mount thư mục này). Nguồn model chạy trong container nào cũng không cần lộ biến môi trường: Gateway chỉ cần URL và khoá. Ghi xong thì khởi động lại Gateway. Các thiết lập khác của Gateway vẫn ở `backend/assistant-gateway/config.json`, bí mật `JWT_SECRET`/`LOG_HASH_SECRET` vẫn ở `backend/assistant-gateway/.env`.

Model luôn là `llm.model` trong `config.json` của Gateway (hiện `qwen3:4b-instruct`); muốn đổi model thì sửa ở đó rồi chạy lại setup.

Cần có Node.js (`node`) để ghi file cấu hình. Việc ghi do `backend/assistant-gateway/scripts/llm-target.mjs` làm.

| Module | Cần thêm | Model chạy ở | Khoá |
|---|---|---|---|
| `local/` | Docker | Ollama trong Docker trên máy này (macOS: chỉ CPU) | không |
| `colab/` | Tài khoản Google, trình duyệt | GPU T4 miễn phí của Colab, qua tunnel Cloudflare | notebook tạo |
| `modal/` | `pip install modal`, rồi `modal setup` | GPU của Modal (`config.json`: `gpu`, `scaledownWindowMinutes`) | script tạo |

## local

```bash
./local/setup.sh        # Windows: local\setup.cmd
```

Chạy `compose.yaml` (Ollama, cổng 11434), tải model của Gateway, rồi hỏi Gateway có chạy bằng Docker không: có thì ghi `http://host.docker.internal:11434`, không thì `http://localhost:11434`. Nếu Ollama cài thẳng trên máy đang chiếm 11434 thì tắt nó, hoặc đổi cổng bên trái trong `compose.yaml`. Trên macOS, Ollama cài thẳng (dùng Apple Metal) nhanh hơn Docker; khi đó không cần module này.

## colab

```bash
./colab/setup.sh        # Windows: colab\setup.cmd
```

Mở [notebook](https://colab.research.google.com/github/callmenguyen/colab-llm-cloudflare-api/blob/main/colab-llm-api.ipynb) (`notebookUrl` trong `colab/config.json`) và in các bước: chọn T4 GPU, đặt `MODEL` ở ô 1 đúng model của Gateway, Run all. Ô 2 in Base URL và API key; dán vào script (dán cả đuôi `/v1` cũng được). URL đổi mỗi lần chạy notebook và chết khi runtime dừng, nên mỗi lần chạy notebook phải chạy lại script. Giữ tab mở, ô 3 đang chạy. Chỉ để thử nghiệm cá nhân (điều khoản của Colab).

## modal

```bash
./modal/setup.sh        # Windows: modal\setup.cmd
```

Tạo khoá mới vào secret `repair-assistant-llm-key` của Modal, chạy `modal deploy app.py` (lần đầu build image và tải model vào image, mất vài phút), rồi hỏi URL `https://<workspace>--repair-assistant-llm-ollamaserver-web.modal.run` in ra lúc deploy. Mỗi lần chạy lại thì khoá đổi, Gateway được ghi khoá mới.

`app.py` chạy Ollama trên GPU, phía trước là một proxy nhỏ:

- chỉ nhận `Authorization: Bearer <LLM_API_KEY>` và không chuyển khoá xuống Ollama;
- chỉ mở các endpoint Gateway cần: `POST /api/chat`, `GET /api/tags`, `GET /api/version`, `POST /api/show`, `POST /api/embed`. Lộ khoá cũng không pull/xoá model được.

Container tự tắt sau `scaledownWindowMinutes` nhàn rỗi, tối đa 1 container. Cấu hình đọc lúc deploy rồi ghi vào image; biến môi trường `GPU`, `SCALEDOWN_WINDOW_MINUTES` ghi đè `config.json`. Code không có giá trị mặc định: thiếu hay sai khóa (hoặc deploy không qua script nên thiếu `LLM_MODEL`) thì `modal deploy` dừng với khung lỗi đỏ, trước khi gửi gì lên Modal.

Request đầu sau khi nhàn rỗi phải chờ khởi động nguội; Gateway gửi một `POST /api/chat` rỗng khi người dùng mở khung chat để đánh thức container. Trước khi dùng thật (spec 9.4.2): xem tín dụng miễn phí và giá GPU của Modal, đặt giới hạn chi tiêu, đo thời gian khởi động nguội để chỉnh `firstByteTimeoutMs` của Gateway.

## Embedding

Script chỉ đổi model chat. Embedding cho RAG (`embed` trong `config.json` của Gateway, `bge-m3`) vẫn gọi Ollama trên máy này ở cổng 11434: `ollama pull bge-m3`, hoặc với `local/`: `docker compose -f local/compose.yaml exec ollama ollama pull bge-m3`.
