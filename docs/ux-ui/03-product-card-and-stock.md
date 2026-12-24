# Phần 3 — Product card, tồn kho và khả năng tương tác

## Phạm vi

Chuẩn hóa product card để thao tác bằng chuột, bàn phím và screen reader dễ hiểu hơn; đồng thời làm rõ trạng thái tồn kho.

## Lỗi đã phát hiện

- Product card dùng `article` với `role="link"`, `tabIndex` và click handler toàn card, đồng thời chứa nhiều link con. Cấu trúc này dễ gây lặp điểm focus và hành vi không nhất quán khi dùng bàn phím.
- Tên sản phẩm là text thuần trong heading, chỉ ảnh mới có link rõ ràng.
- Giá đang định dạng theo locale `en-US`, không phù hợp với người dùng Việt Nam.
- Không có chỉ báo cho tình trạng sắp hết hàng.

## Điều chỉnh đã thực hiện

- Loại bỏ role/click handler giả lập link trên toàn card.
- Giữ link semantic cho ảnh và thêm link semantic cho tên sản phẩm.
- Giữ nút mua hàng độc lập, tránh xung đột với vùng điều hướng sản phẩm.
- Đổi định dạng tiền sang `vi-VN`, ví dụ `5.127.000 ₫`.
- Thêm nhãn `Only N left` khi số lượng còn từ 1 đến 5.
- Loại bỏ `cursor: pointer` khỏi toàn card để phản ánh đúng vùng tương tác thực tế.

## Kiểm tra

- `npm run build`: đạt.
- `npm test -- --run`: đạt, 3 test files / 6 tests.
- Browser check `/shop`: mỗi card có link ảnh, link tên và nút trạng thái riêng; không còn nested link trong card.

## Còn tồn đọng

- Dữ liệu hiện tại vẫn cho thấy toàn bộ sản phẩm hết hàng vì inventory/API backend chưa khả dụng.
- Có thể bổ sung `Notify me` cho sản phẩm hết hàng ở bước tiếp theo nếu backend hỗ trợ đăng ký thông báo.
