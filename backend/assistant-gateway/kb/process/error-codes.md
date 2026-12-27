---
title: Khi thao tác không thực hiện được
audience: ALL
source: Repair Service Detailed Specification, mục 5.4; viết lại theo ngôn ngữ nghiệp vụ (docs/chatbot/ADR.md ADR-019)
version: 2
updated_at: 2026-11-25
status: PUBLISHED
---

Màn hình có thể kèm một tên lỗi (trong ngoặc ở cột đầu). Khi trả lời, giải thích theo công việc, không cần nhắc tên lỗi.

| Khi thấy | Nghĩa là | Cần làm |
|---|---|---|
| Phiên đăng nhập hết hạn (INVALID_TOKEN) | Đã đăng nhập quá lâu hoặc phiên không còn hợp lệ | Đăng nhập lại |
| Không có quyền (FORBIDDEN) | Bạn không phải kỹ thuật viên đang giữ phiếu này, hoặc yêu cầu không phải của bạn | Kiểm tra lại mã phiếu; nhờ kỹ thuật viên đang giữ phiếu hoặc quản lý xử lý |
| Không tìm thấy (NOT_FOUND) | Không có yêu cầu hay phiếu nào với mã đó | Kiểm tra lại mã |
| Trạng thái hiện tại không cho phép (INVALID_TRANSITION) | Phiếu chưa ở đúng bước, ví dụ ghi chẩn đoán khi phiếu chưa Đang chẩn đoán, hoặc trả máy khi phiếu mới Đã tiếp nhận | Xem phiếu đang ở trạng thái nào rồi làm bước tiếp theo theo bảng trạng thái |
| Thông tin chưa hợp lệ (VALIDATION_ERROR) | Thiếu thông tin bắt buộc, chi phí âm, chưa ghi lý do khi chọn Không sửa được, hoặc yêu cầu chưa có máy nào | Sửa ô được báo rồi gửi lại |
| Thao tác gửi lại không khớp (IDEMPOTENCY_KEY_MISMATCH) | Lỗi của ứng dụng khi gửi lại một thao tác | Làm lại thao tác |
| Lỗi hệ thống (INTERNAL_ERROR) | Có lỗi phía hệ thống, thao tác chưa được ghi | Thử lại sau; vẫn lỗi thì báo cửa hàng |
