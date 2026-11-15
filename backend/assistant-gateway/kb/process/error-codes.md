---
title: Thông báo lỗi khi thao tác
audience: ALL
source: Repair Service Detailed Specification, mục 5.4; openapi-v1.yaml
version: 1
updated_at: 2026-11-15
status: PUBLISHED
---

| Mã HTTP | Mã lỗi | Ý nghĩa | Cách xử lý |
|---|---|---|---|
| 401 | INVALID_TOKEN | Phiên đăng nhập không hợp lệ hoặc đã hết hạn | Đăng nhập lại |
| 403 | FORBIDDEN | Không có quyền với phiếu/yêu cầu này: không phải kỹ thuật viên được giao phiếu, hoặc không phải chủ yêu cầu | Kiểm tra lại mã phiếu; nhờ kỹ thuật viên được giao hoặc quản lý xử lý |
| 404 | NOT_FOUND | Không tìm thấy yêu cầu hoặc phiếu sửa chữa | Kiểm tra lại mã |
| 409 | INVALID_TRANSITION | Trạng thái hiện tại không cho phép bước này, ví dụ ghi chẩn đoán khi phiếu chưa ở Đang chẩn đoán, hoặc trả máy khi phiếu mới Đã tiếp nhận | Xem trạng thái hiện tại của phiếu và làm đúng bước kế tiếp theo bảng trạng thái |
| 422 | VALIDATION_ERROR | Dữ liệu không hợp lệ: thiếu trường bắt buộc, chi phí âm, thiếu lý do khi chuyển sang Không sửa được, yêu cầu không có thiết bị nào | Sửa trường được báo lỗi rồi gửi lại |
| 422 | IDEMPOTENCY_KEY_MISMATCH | Lỗi phía ứng dụng khi gửi lại một thao tác với nội dung khác | Thực hiện lại thao tác |
| 500 | INTERNAL_ERROR | Lỗi hệ thống, thao tác không được ghi | Thử lại sau; nếu vẫn lỗi thì báo cửa hàng |
