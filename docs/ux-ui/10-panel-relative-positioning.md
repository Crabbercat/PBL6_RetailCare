# Báo cáo UX/UI 10 — Định vị object theo tỉ lệ panel

## Vấn đề

Hero panel đang dùng các giá trị pixel cố định để điều chỉnh vị trí nội dung:

- `.hero__copy` dùng `top: 20px`.
- Nhóm CTA dùng `transform: translateY(-130px)`.

Khi chiều cao hoặc tỉ lệ ngang/dọc của panel thay đổi, các object không còn giữ đúng quan hệ vị trí ban đầu. Đây là nguyên nhân dễ tạo cảm giác text và button bị lệch hoặc chồng lên vùng hình ảnh.

## Quyết định thiết kế

Vị trí của các object chính được neo theo kích thước panel:

- Nội dung hero bắt đầu ở khoảng `18%` chiều cao panel.
- Nội dung chiếm khoảng `55%` chiều cao panel.
- Vị trí ngang bắt đầu ở `6.4%` chiều rộng panel.
- CTA dùng `margin-top: auto` để tự bám theo cuối vùng nội dung, không cần kéo bằng pixel âm.
- Ở màn hình nhỏ, hero chuyển sang flow tự nhiên, tiêu đề được phép wrap và không bị ép một dòng.

## Điều chỉnh đã thực hiện

Đã cập nhật [Home.css](../../frontend/web/src/pages/home/Home.css):

- Thay `top: 20px` bằng `top: 18%`.
- Thay giới hạn chiều rộng cố định tương đối bằng `width: min(44%, 650px)`.
- Thay chiều cao copy cố định theo flow bằng `height: 55%` trên desktop.
- Xóa `translateY(-130px)` khỏi CTA.
- Thêm breakpoint trả hero về flow dọc tự nhiên khi viewport nhỏ hơn 800px.
- Cho phép heading wrap ở breakpoint nhỏ để tránh overflow/chồng chữ.

## Tiêu chí nghiệm thu

- Khi panel thay đổi chiều cao, eyebrow, heading và CTA vẫn giữ quan hệ vị trí tương đối.
- Không còn phụ thuộc vào một offset pixel lớn để căn CTA.
- Trên mobile, nội dung có thể tăng chiều cao mà không đè lên nhau.
- Text không bị cắt hoặc ép một dòng ngoài khả năng hiển thị.

