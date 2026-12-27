# ISSUES – trang trợ lý (test-assistant-web)

Lỗi phía trang (giao diện, executor) tìm thấy khi test tay. Lỗi phía Gateway ở `backend/assistant-gateway/ISSUES.md`; việc cải tiến ở `TODO.md`; quyết định và tradeoff ở `docs/chatbot/ADR.md`. Ghi 2026-11-25.

## 1. Bảng markdown hiện thành chữ thô

**Nguyên nhân:** `src/modules/assistant/ui/AssistantPage.tsx` dùng `react-markdown` không có plugin `remark-gfm`, nên cú pháp bảng (`| … |`) của GFM không được dịch thành bảng.

- [x] (xong 2026-11-25) Thêm `remark-gfm` và CSS cho bảng (cuộn ngang trên màn hình hẹp). Quyết định: ADR-032. Xong khi: câu trả lời có bảng hiện thành bảng; test render một bảng.

## 2. Thời gian hiển thị theo GMT+0

**Nguyên nhân:** Repair trả thời gian UTC (`created_at`, `completed_at` dạng `…Z`); executor (`src/modules/assistant/core/tools.ts`: tóm tắt yêu cầu, phiếu, lịch sử) đưa thẳng cho model, nên bot đọc ra giờ GMT+0. Lưu UTC ở DB và Gateway là đúng, không đổi.

- [x] (xong 2026-11-25) Executor đổi mọi thời gian sang giờ Việt Nam (`Asia/Ho_Chi_Minh`, `dd/MM/yyyy HH:mm`) trước khi đưa cho model; múi giờ để trong `config.json` của trang. Quyết định: ADR-034. Xong khi: test executor cho `2026-11-24T16:14:20Z` ra `24/11/2026 23:14`; cập nhật `test-data/chatbot/manual-test-cases.md` nếu có case đối chiếu giờ.

## 3. Trang im lặng khi câu trả lời rỗng

**Nguyên nhân:** khi model trả `content` rỗng (ví dụ ngữ cảnh đầy, `done_reason` = `length`; chi tiết ở `backend/assistant-gateway/ISSUES.md` #1), trang không hiện gì, người dùng tưởng bot treo.

- [x] (xong 2026-11-25) Lượt kết thúc mà không có chữ và không có lời gọi tool thì hiện thông báo theo nguyên nhân ("hội thoại quá dài, hãy bắt đầu hội thoại mới" khi `length`). Quyết định: ADR-035. Xong khi: test controller với một luồng rỗng `done_reason` = `length` hiện đúng thông báo; lượt chỉ gọi tool không bị báo nhầm.

## 4. Đoạn đã lộ vẫn nằm lại khi leak guard cắt

**Nguyên nhân:** Gateway cắt luồng và nối câu từ chối sau đoạn đã gửi; trang giữ nguyên đoạn đó (`backend/assistant-gateway/ISSUES.md` #3).

- [x] (xong 2026-11-25) Khi lượt kết thúc với `done_reason` = `guard`, thay toàn bộ bong bóng bằng câu từ chối (chunk cuối) và lưu đúng câu đó vào lịch sử. Quyết định: ADR-017. Làm cùng phía Gateway (định dạng dòng đánh dấu).

## 5. Kỹ thuật viên thấy mã trạng thái

**Nguyên nhân:** `statusLabel` (`src/modules/assistant/core/repair.ts`) trả "nhãn – MÃ" cho KTV, ví dụ "Chờ khách hàng xác nhận – WAITING_FOR_CUSTOMER_APPROVAL"; kết quả tool đưa cho model mang nhãn này.

- [x] (xong 2026-11-25) Trả nhãn tiếng Việt cho mọi vai trò, sửa test; executor không còn đưa mã trạng thái hay mã HTTP cho model. Quyết định: ADR-018. Làm cùng `prompts/v1/technician.md` (`backend/assistant-gateway/ISSUES.md` #4).
