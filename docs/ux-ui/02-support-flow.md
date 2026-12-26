# Phần 2 — Support và luồng trợ giúp

## Phạm vi

Hoàn thiện trang Support và điều chỉnh các CTA trên trang chủ để người dùng không bị chuyển đột ngột sang luồng repair yêu cầu đăng nhập.

## Lỗi đã phát hiện

- `/support` chỉ có tiêu đề và một đoạn mô tả, không có hướng dẫn hoặc hành động tiếp theo.
- CTA `Explore services` và `Get support` dẫn trực tiếp tới `/repair`, nhưng route này được bảo vệ và redirect sang đăng nhập.
- Người dùng chưa được giải thích vì sao cần đăng nhập để xử lý order, thiết bị và warranty.

## Điều chỉnh đã thực hiện

- Tạo help center với ba nhóm nhu cầu:
  - Orders, returns and delivery.
  - Warranty and repair.
  - Product questions.
- Mỗi nhóm có mô tả ngắn và CTA phù hợp.
- Thêm panel hướng dẫn đăng nhập và link tìm cửa hàng.
- Đổi CTA trang chủ `Explore services` và `Get support` thành `/support`.
- Không hiển thị thông tin liên hệ giả; chỉ điều hướng tới các luồng đã tồn tại trong ứng dụng.

## Kiểm tra

- `npm run build`: đạt.
- `npm test -- --run`: đạt, 3 test files / 6 tests.
- Browser check `/support`: help center, ba lựa chọn hỗ trợ và CTA đăng nhập hiển thị đúng.

## Còn tồn đọng

- Chưa có form ticket cho khách chưa đăng nhập.
- Chưa có FAQ, SLA phản hồi hoặc kênh liên hệ trực tiếp từ backend.
