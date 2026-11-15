---
title: Trạng thái phiếu sửa chữa
audience: ALL
source: Repair Service Detailed Specification, mục 4; openapi-v1.yaml
version: 1
updated_at: 2026-11-15
status: PUBLISHED
---

## Ý nghĩa các trạng thái

| Mã | Nhãn | Ý nghĩa |
|---|---|---|
| RECEIVED | Đã tiếp nhận | Cửa hàng đã nhận máy, chưa có kỹ thuật viên nhận việc |
| DIAGNOSING | Đang chẩn đoán | Kỹ thuật viên đang kiểm tra lỗi |
| WAITING_FOR_CUSTOMER_APPROVAL | Chờ khách hàng xác nhận | Đã có chẩn đoán và chi phí, chờ khách đồng ý hoặc từ chối |
| REPAIRING | Đang sửa chữa | Khách đã đồng ý, máy đang được sửa |
| CANCELLED | Đã huỷ | Khách từ chối sửa chữa |
| COMPLETED | Đã sửa xong | Sửa xong, chờ trả máy |
| UNREPAIRABLE | Không sửa được | Không thể sửa, có ghi lý do |
| RETURNED | Đã trả máy | Máy đã trả cho khách; kết thúc |

## Bước chuyển hợp lệ

| Từ | Sang | Ai thực hiện |
|---|---|---|
| (tạo mới) | Đã tiếp nhận | Kỹ thuật viên tạo yêu cầu |
| Đã tiếp nhận | Đang chẩn đoán | Kỹ thuật viên nhận việc |
| Đang chẩn đoán | Chờ khách hàng xác nhận | Kỹ thuật viên ghi chẩn đoán và chi phí |
| Đang chẩn đoán | Không sửa được | Kỹ thuật viên được giao, bắt buộc ghi lý do |
| Chờ khách hàng xác nhận | Đang sửa chữa | Khách hàng đồng ý |
| Chờ khách hàng xác nhận | Đã huỷ | Khách hàng từ chối |
| Đang sửa chữa | Đã sửa xong | Kỹ thuật viên ghi kết quả sửa chữa |
| Đang sửa chữa | Không sửa được | Kỹ thuật viên được giao, bắt buộc ghi lý do |
| Đã sửa xong / Đã huỷ / Không sửa được | Đã trả máy | Kỹ thuật viên được giao |

## Quy tắc chung

- Bước chuyển không có trong bảng sẽ bị từ chối.
- Sau khi nhận việc, chỉ kỹ thuật viên được giao phiếu mới cập nhật được phiếu đó.
- Mỗi lần đổi trạng thái đều được ghi vào lịch sử của phiếu.
- Đồng ý/từ chối sửa chữa, Không sửa được và Đã trả máy là các bước không hoàn tác được.
