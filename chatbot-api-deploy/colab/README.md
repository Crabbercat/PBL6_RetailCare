# colab

Ollama trên GPU T4 miễn phí của Google Colab, mở ra ngoài qua tunnel Cloudflare, có API key. Chỉ cần tài khoản Google và trình duyệt.

Notebook: https://colab.research.google.com/github/callmenguyen/colab-llm-cloudflare-api/blob/main/colab-llm-api.ipynb

1. Mở notebook, chọn **Runtime → Change runtime type → T4 GPU**.
2. Ô 1: đặt `MODEL` là model muốn chạy (ví dụ `qwen3:4b-instruct`).
3. **Runtime → Run all**. Đợi ô 2 in `API ready` kèm **Base URL** và **API key**.
4. Giữ tab mở và ô 3 đang chạy; dừng ô 3 hoặc runtime tắt là API tắt.

Ghi lại model, Base URL (có đuôi `/v1` cho client kiểu OpenAI; API Ollama ở cùng địa chỉ bỏ `/v1`) và API key. URL và khoá đổi mỗi lần chạy notebook. Chỉ để thử nghiệm cá nhân (điều khoản của Colab).
