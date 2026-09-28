---
name: Triển khai cơ sở dữ liệu
about: Triển khai cơ sở dữ liệu cho miền nghiệp vụ, dữ liệu khởi tạo và cập nhật tài liệu liên quan
title: "[DB] "
labels: ["side:database"]
assignees: []
---
## Miền nghiệp vụ

- [ ] Indentity / Notification
- [ ] Sales & warranty / Customer
- [ ] Inventory / Catalog / Procurement
- [ ] Repair (Service)

## 1. Mục tiêu

<!-- Mô tả cơ sở dữ liệu cần triển khai -->

## 2. Lược đồ

### Bảng

- [ ] Table 1

### Mối quan hệ

<!-- Mô tả các mối quan hệ chính -->

### Ràng buộc / Chỉ mục

- [ ] Khóa chính
- [ ] Khóa ngoại
- [ ] Ràng buộc duy nhất / kiểm tra
- [ ] Các chỉ mục cần thiết

## 3. Triển khai

- [ ] Tạo cơ sở dữ liệu PostgreSQL
- [ ] Triển khai lược đồ
- [ ] Cấu hình kết nối Spring Boot
- [ ] Xác minh kết nối cơ sở dữ liệu

## 4. Dữ liệu khởi tạo

- [ ] Tạo tập lệnh dữ liệu khởi tạo
- [ ] Thêm dữ liệu mẫu cần thiết
- [ ] Xác minh các mối quan hệ và ràng buộc
- [ ] Kiểm thử việc nạp dữ liệu khởi tạo từ cơ sở dữ liệu mới

## 5. Đặt lại / Xây dựng lại

- [ ] Tạo tập lệnh đặt lại / xây dựng lại cơ sở dữ liệu
- [ ] Xác minh quy trình: Đặt lại → Lược đồ → Dữ liệu khởi tạo hoạt động thành công

## 6. Tài liệu

- [ ] Tạo thư mục cơ sở dữ liệu của bản thân trong docs/database
- [ ] Lưu ảnh sơ đồ ERD của cơ sở dữ liệu trong thư mục
- [ ] Lưu lược đồ cơ sở dữ liệu bằng script SQL trong thư mục
- [ ] Lưu tập lệnh dữ liệu khởi tạo (nếu có)

## 7. Tiêu chí nghiệm thu

- [ ] Có thể tạo cơ sở dữ liệu từ đầu
- [ ] Lược đồ khớp với thiết kế đã được phê duyệt
- [ ] Dữ liệu khởi tạo được nạp thành công
- [ ] Việc đặt lại / xây dựng lại hoạt động thành công
- [ ] Spring Boot kết nối thành công
- [ ] Tài liệu cơ sở dữ liệu khớp với phần triển khai
- [ ] Không có khóa ngoại giữa các miền nghiệp vụ
