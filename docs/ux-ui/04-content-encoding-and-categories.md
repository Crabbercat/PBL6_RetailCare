# Phần 4 — Content, encoding và danh mục

## Phạm vi

Làm sạch các nội dung hiển thị sai encoding, thống nhất định dạng tiền tệ và loại bỏ thông tin kỹ thuật không dành cho khách hàng.

## Lỗi đã phát hiện

- Một số chuỗi trong source/UI có dấu hiệu mojibake như ký tự mũi tên, dấu chấm giữa, dấu ngoặc kép và ký hiệu loading bị hiển thị sai.
- Trang Categories hiển thị `Category #3`, `Category #4`..., là mã nội bộ không có giá trị với người dùng mua hàng.
- Một số màn hình dùng locale `en-US` để định dạng VND, tạo ra cách hiển thị không tự nhiên cho người dùng Việt Nam.

## Điều chỉnh đã thực hiện

- Xóa mã category và parent category khỏi giao diện public.
- Chuẩn hóa các ký hiệu UI quan trọng: mũi tên quay lại, dấu phân tách brand/variant, dấu ngoặc kép và loading ellipsis.
- Chuẩn hóa định dạng VND sang locale `vi-VN` ở product detail, cart, checkout, profile, order detail và repair.
- Giữ icon danh mục nhất quán hơn ở trang chủ.

## Kiểm tra

- `npm run build`: đạt.
- `npm test -- --run`: đạt, 3 test files / 6 tests.
- Browser check `/categories`: chỉ còn tên danh mục và mô tả thân thiện, không còn mã `Category #...`.

## Còn tồn đọng

- Toàn bộ nội dung chính vẫn đang là tiếng Anh. Nếu đối tượng chính là người dùng Việt Nam, nên thực hiện một pass localization riêng thay vì trộn hai ngôn ngữ.
- Cần rà soát toàn bộ nội dung admin và repair để thống nhất thuật ngữ tiếng Việt/tiếng Anh.
