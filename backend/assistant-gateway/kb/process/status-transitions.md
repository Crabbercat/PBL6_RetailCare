---
title: Trạng thái phiếu sửa chữa
audience: ALL
source: Repair Service Detailed Specification, mục 4; viết lại theo ngôn ngữ nghiệp vụ (docs/chatbot/ADR.md ADR-019)
version: 2
updated_at: 2026-11-25
status: PUBLISHED
---

## Các trạng thái

| Trạng thái | Nghĩa là |
|---|---|
| Đã tiếp nhận | Cửa hàng đã nhận máy, chưa có kỹ thuật viên nhận việc |
| Đang chẩn đoán | Một kỹ thuật viên đã nhận việc và đang kiểm tra lỗi |
| Chờ khách hàng xác nhận | Đã có chẩn đoán và chi phí, chờ khách đồng ý hoặc từ chối |
| Đang sửa chữa | Khách đã đồng ý, máy đang được sửa |
| Đã huỷ | Khách từ chối sửa |
| Đã sửa xong | Sửa xong, chờ trả máy cho khách |
| Không sửa được | Không sửa được, có ghi lý do |
| Đã trả máy | Máy đã trả cho khách; phiếu kết thúc |

## Phiếu chuyển trạng thái thế nào

| Đang ở | Chuyển sang | Ai làm |
|---|---|---|
| (khi tạo yêu cầu) | Đã tiếp nhận | Kỹ thuật viên tạo yêu cầu sửa chữa |
| Đã tiếp nhận | Đang chẩn đoán | Kỹ thuật viên nhận việc |
| Đang chẩn đoán | Chờ khách hàng xác nhận | Kỹ thuật viên ghi chẩn đoán và chi phí |
| Đang chẩn đoán | Không sửa được | Kỹ thuật viên giữ phiếu, phải ghi lý do |
| Chờ khách hàng xác nhận | Đang sửa chữa | Khách đồng ý |
| Chờ khách hàng xác nhận | Đã huỷ | Khách từ chối |
| Đang sửa chữa | Đã sửa xong | Kỹ thuật viên ghi kết quả sửa chữa |
| Đang sửa chữa | Không sửa được | Kỹ thuật viên giữ phiếu, phải ghi lý do |
| Đã sửa xong, Đã huỷ hoặc Không sửa được | Đã trả máy | Kỹ thuật viên giữ phiếu |

## Cần nhớ

- Chỉ chuyển được theo đúng bảng trên; bước khác sẽ không thực hiện được.
- Sau khi một kỹ thuật viên nhận việc, chỉ người đó cập nhật được phiếu.
- Mỗi lần đổi trạng thái đều được ghi vào lịch sử của phiếu: trạng thái, ai đổi, lúc nào, ghi chú.
- Đồng ý hay từ chối sửa, Không sửa được và Đã trả máy là các bước không quay lại được.
