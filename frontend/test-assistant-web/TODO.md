# TODO – trang trợ lý (test-assistant-web)

Cải tiến phía trang. Lỗi đã thấy ở `ISSUES.md`; việc phía Gateway ở `backend/assistant-gateway/TODO.md`; quyết định và tradeoff ở `docs/chatbot/ADR.md`. Ghi 2026-11-25.

Phần giao diện làm trong `src/modules/assistant/ui` để dùng chung cho trang test và `frontend/web` sau này; phần chỉ dành cho người test (số liệu, xuất bản ghi) làm trong `src/app`.

## Hiển thị

- [x] (xong 2026-11-25) **Biểu đồ, ảnh, danh sách đẹp hơn.** (biểu đồ bằng SVG tự viết, xem ADR-032) Quyết định: ADR-032. Khối ` ```chart ` theo một lược đồ cố định (system prompt mô tả lược đồ, trang kiểm lược đồ, sai thì hiện dạng code), thư viện biểu đồ nạp lười; ảnh chỉ từ host trong `config.json` (ví dụ host chứa `image_url` của sản phẩm); bỏ HTML thô; kiểu dáng cho danh sách và thông tin dạng "nhãn: giá trị" (ưu tiên thấp). Bảng: `ISSUES.md` #1. Xong khi: test render bảng, biểu đồ hợp lệ, biểu đồ sai lược đồ, ảnh host lạ (bị chặn).
- [x] (xong 2026-11-25) **Lịch sử phiếu dạng timeline (roadmap).** Quyết định: ADR-033. Executor của `get_repair_history` đưa dữ liệu cho trang vẽ timeline (nhãn trạng thái, giờ Việt Nam theo ADR-034, người đổi theo ADR-021, ghi chú); model chỉ viết một câu tóm tắt. Cân nhắc làm tương tự cho danh sách yêu cầu. Xong khi: hỏi lịch sử một phiếu hiện timeline đúng thứ tự và đúng số mốc với dữ liệu seed.

- [x] (xong 2026-11-25) **Tên khách hàng và tên máy thay cho mã.** Quyết định: ADR-038. Executor của `get_service_request` / `list_service_requests` tra họ tên khách (Sales, chỉ với kỹ thuật viên) và tên biến thể (catalog), đưa `customer_name`, `device` cho model; trang hiện các lần tra tên thành bước con dưới tool. Không lấy tên kỹ thuật viên (ADR-021).

## Lịch sử chat

- [ ] **Hiển thị lịch sử lưu phía server.** Quyết định: ADR-022. Khi đăng nhập, lấy lịch sử từ Gateway và hiện lại; vẫn gửi cho model chỉ các lượt gần nhất. Phụ thuộc phía Gateway (`backend/assistant-gateway/TODO.md`).

## Dành cho test

- [x] (xong 2026-11-25) **Số liệu từng lượt trên trang test (monitoring).** `ChatOllama` giữ dòng cuối trong `response_metadata`, không cần dòng riêng từ Gateway. Quyết định: ADR-025. Dưới mỗi câu trả lời: model, thời gian tới chữ đầu, tổng thời gian, thời gian nạp model / xử lý prompt / sinh chữ, token, có suy nghĩ không, `done_reason`, correlation id. Kiểm tra `ChatOllama` có giữ các trường của dòng cuối trong `response_metadata` không; nếu không, đọc dòng số liệu Gateway gửi thêm. Chỉ bật ở trang test. Dashboard tổng hợp: phía Gateway.
- [x] (xong 2026-11-25) **Xuất bản ghi hội thoại khi test tay.** (một file Markdown, dữ liệu gốc ở khối JSON cuối file) Quyết định: ADR-036. Nút "Tải bản ghi hội thoại" xuất JSON và Markdown: câu hỏi, câu trả lời, lời gọi tool và kết quả, thẻ xác nhận và thao tác của người test, correlation id, số liệu từng lượt, ô ghi số case của `test-data/chatbot/manual-test-cases.md`.
- [ ] **Thêm case thao tác ghi vào `test-data/chatbot/manual-test-cases.md`.** Quyết định: ADR-026. Mỗi bước chuyển (nhận việc, ghi chẩn đoán, đồng ý, từ chối, hoàn tất, Không sửa được kèm lý do, trả máy từ Đã sửa xong / Đã huỷ / Không sửa được) và nhánh lỗi (sai quyền 403, sai bước 409, thiếu lý do, sửa tham số trên thẻ), mỗi case ghi trạng thái phiếu trước và sau để đối chiếu. Thêm kịch bản tương ứng vào `test-data/chatbot/seed-data.json` nếu cần (ví dụ phiếu Đã huỷ, Không sửa được). Eval chạy thật thao tác ghi: phía Gateway.
