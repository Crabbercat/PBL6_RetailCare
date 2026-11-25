---
title: Các việc trong một lần sửa chữa
audience: ALL
source: Repair Service Detailed Specification, mục 2; viết lại theo ngôn ngữ nghiệp vụ (docs/chatbot/ADR.md ADR-019)
version: 2
updated_at: 2026-11-25
status: PUBLISHED
---

## Một lần sửa chữa diễn ra thế nào

1. Khách mang máy tới cửa hàng. Kỹ thuật viên tạo **yêu cầu sửa chữa**; mỗi máy trong yêu cầu có một **phiếu sửa chữa** riêng, bắt đầu ở Đã tiếp nhận.
2. Một kỹ thuật viên nhận việc, phiếu chuyển sang Đang chẩn đoán. Từ lúc này chỉ người đó cập nhật được phiếu.
3. Kỹ thuật viên ghi chẩn đoán, loại sửa chữa và chi phí. Phiếu chuyển sang Chờ khách hàng xác nhận.
4. Khách xem chẩn đoán và chi phí rồi **đồng ý** (phiếu chuyển sang Đang sửa chữa) hoặc **từ chối** (phiếu chuyển sang Đã huỷ).
5. Sửa xong, kỹ thuật viên ghi kết quả, phiếu chuyển sang Đã sửa xong. Nếu không sửa được thì đánh dấu Không sửa được kèm lý do.
6. Khi trả máy cho khách, kỹ thuật viên chuyển phiếu sang Đã trả máy.

## Loại sửa chữa

- **Bảo hành:** lỗi thuộc diện bảo hành.
- **Sửa chữa không bảo hành:** khách trả chi phí theo báo giá.

Loại sửa chữa và chi phí do kỹ thuật viên quyết định sau khi kiểm tra máy.

## Khi nào khách phải xác nhận

Chỉ một lần: sau khi kỹ thuật viên ghi chẩn đoán và báo giá. Máy chỉ được sửa sau khi khách đồng ý. Đồng ý hay từ chối đều **không quay lại được**.

## Kỹ thuật viên làm được gì

- Tạo yêu cầu sửa chữa: chọn khách hàng, ghi mô tả vấn đề, thêm từng máy kèm tình trạng lúc nhận.
- Xem danh sách yêu cầu, từng máy và trạng thái của từng phiếu.
- Nhận việc một phiếu đang Đã tiếp nhận.
- Ghi chẩn đoán và chi phí khi phiếu đang Đang chẩn đoán.
- Đánh dấu Không sửa được (phải ghi lý do).
- Hoàn tất sửa chữa, ghi kết quả, khi phiếu đang Đang sửa chữa.
- Trả máy cho khách.
- Xem lịch sử của một phiếu: mọi lần đổi trạng thái, ai đổi, lúc nào, ghi chú.

## Khách hàng làm được gì

- Xem các yêu cầu của mình và trạng thái từng máy.
- Xem chẩn đoán, chi phí và kết quả sửa chữa.
- Đồng ý hoặc từ chối sửa khi phiếu đang Chờ khách hàng xác nhận.
