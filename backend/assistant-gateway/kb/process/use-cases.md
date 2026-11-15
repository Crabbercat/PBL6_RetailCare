---
title: Các chức năng của dịch vụ sửa chữa
audience: ALL
source: Repair Service Detailed Specification, mục 2; openapi-v1.yaml
version: 1
updated_at: 2026-11-15
status: PUBLISHED
---

## Một lần sửa chữa diễn ra thế nào

1. Khách mang máy tới cửa hàng. Kỹ thuật viên tạo **yêu cầu sửa chữa**; mỗi thiết bị trong yêu cầu có một **phiếu sửa chữa** riêng, bắt đầu ở trạng thái Đã tiếp nhận.
2. Một kỹ thuật viên nhận việc, phiếu chuyển sang Đang chẩn đoán. Từ lúc này chỉ kỹ thuật viên đó được cập nhật phiếu.
3. Kỹ thuật viên ghi chẩn đoán, loại sửa chữa và chi phí. Phiếu chuyển sang Chờ khách hàng xác nhận.
4. Khách hàng xem chẩn đoán và chi phí rồi **đồng ý** (phiếu chuyển sang Đang sửa chữa) hoặc **từ chối** (phiếu chuyển sang Đã huỷ).
5. Kỹ thuật viên sửa xong thì ghi kết quả, phiếu chuyển sang Đã sửa xong. Nếu không sửa được thì đánh dấu Không sửa được kèm lý do.
6. Khi trả máy cho khách, kỹ thuật viên chuyển phiếu sang Đã trả máy.

## Loại sửa chữa

- **WARRANTY – Bảo hành:** lỗi thuộc diện bảo hành.
- **REPAIR – Sửa chữa không bảo hành:** khách trả chi phí theo báo giá.

Loại sửa chữa và chi phí do kỹ thuật viên quyết định sau khi kiểm tra máy.

## Khi nào cần khách hàng xác nhận

Chỉ một lần: sau khi kỹ thuật viên ghi chẩn đoán và báo giá. Máy chỉ được sửa sau khi khách đồng ý. Quyết định đồng ý hay từ chối **không hoàn tác được**.

## Chức năng của kỹ thuật viên

- UC-01 Tạo yêu cầu sửa chữa: nhập khách hàng, mô tả vấn đề và từng thiết bị kèm tình trạng khi tiếp nhận.
- UC-02 Xem yêu cầu sửa chữa: danh sách yêu cầu, từng thiết bị và trạng thái phiếu.
- UC-03 Ghi chẩn đoán và chi phí: khi phiếu đang Đang chẩn đoán.
- UC-04 Cập nhật trạng thái: nhận việc (sang Đang chẩn đoán), Không sửa được (bắt buộc ghi lý do), Đã trả máy.
- UC-05 Hoàn tất sửa chữa: ghi kết quả sửa chữa khi phiếu đang Đang sửa chữa.
- UC-06 Xem lịch sử sửa chữa: mọi lần đổi trạng thái của một phiếu, ai đổi, khi nào, ghi chú.

## Chức năng của khách hàng

- UC-07 Theo dõi trạng thái yêu cầu: xem các yêu cầu của mình và trạng thái từng thiết bị.
- UC-08 Xem chẩn đoán, chi phí và kết quả sửa chữa.
- UC-09 Xác nhận hoặc từ chối sửa chữa: khi phiếu đang Chờ khách hàng xác nhận.
