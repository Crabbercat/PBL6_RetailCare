# chatbot-api-deploy

Dựng một API model chat (Ollama) để ứng dụng khác gọi tới. Có ba cách độc lập, chọn **một**. Mỗi cách chỉ dùng file trong thư mục của nó, không đọc hay ghi gì bên ngoài. Xong, nó cho ba thông tin để kết nối client: **model**, **API URL**, **API key** (hoặc không có khoá).

| Thư mục | Cần | Model chạy ở | Khoá |
|---|---|---|---|
| `local/` | Docker | Ollama trong Docker trên máy này (macOS: chỉ CPU) | không |
| `colab/` | Tài khoản Google, trình duyệt | GPU T4 miễn phí của Colab, qua tunnel Cloudflare | notebook tạo |
| `modal/` | Python 3, `pip install modal`, rồi `modal setup` | GPU của Modal | script tạo |

API là API Ollama (`GET /api/tags`, `POST /api/chat`…). Kiểm tra nhanh: `curl -H "Authorization: Bearer <key>" <url>/api/tags`.

## local

```bash
./local/setup.sh        # Windows: local\setup.cmd
```

Chạy `compose.yaml` (Ollama, cổng 11434), tải `model` trong `local/config.json` (biến môi trường `MODEL` ghi đè), rồi in model, URL `http://localhost:11434` (từ container khác trên máy này: `http://host.docker.internal:11434`) và báo không có khoá. Nếu Ollama cài thẳng trên máy đang chiếm 11434 thì tắt nó, hoặc đổi cổng bên trái trong `compose.yaml`. Trên macOS, Ollama cài thẳng (dùng Apple Metal) nhanh hơn Docker; khi đó không cần thư mục này.

## colab

Không có script: làm theo [`colab/README.md`](colab/README.md) (mở notebook, chọn model, Run all, chép Base URL và API key). URL đổi mỗi lần chạy notebook và chết khi runtime dừng.

## modal

```bash
./modal/setup.sh        # Windows: modal\setup.cmd
```

Tạo khoá mới vào secret `repair-assistant-llm-key` của Modal, chạy `modal deploy app.py` (lần đầu build image và tải model vào image, mất vài phút), rồi in model và khoá. URL là dòng `https://<workspace>--repair-assistant-llm-ollamaserver-web.modal.run` trong output của deploy. **Khoá chỉ in một lần**; chạy lại script là có khoá mới, khoá cũ hết hiệu lực.

`modal/config.json`: `model`, `gpu`, `scaledownWindowMinutes`; biến môi trường `MODEL`, `GPU`, `SCALEDOWN_WINDOW_MINUTES` ghi đè. Cấu hình đọc lúc deploy rồi ghi vào image. Code không có giá trị mặc định: thiếu hay sai khóa thì `modal deploy` dừng với khung lỗi đỏ, trước khi gửi gì lên Modal.

`app.py` chạy Ollama trên GPU, phía trước là một proxy nhỏ:

- chỉ nhận `Authorization: Bearer <khoá>` và không chuyển khoá xuống Ollama;
- chỉ mở `POST /api/chat`, `GET /api/tags`, `GET /api/version`, `POST /api/show`, `POST /api/embed`. Lộ khoá cũng không pull/xoá model được.

Container tự tắt sau `scaledownWindowMinutes` nhàn rỗi, tối đa 1 container; request đầu sau khi nhàn rỗi phải chờ khởi động nguội. Trước khi dùng thật: xem tín dụng miễn phí và giá GPU của Modal, đặt giới hạn chi tiêu.
