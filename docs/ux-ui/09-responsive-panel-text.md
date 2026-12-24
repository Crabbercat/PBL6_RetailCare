# Báo cáo UX/UI 09 — Chống chồng chữ trong panel responsive

## Vấn đề

Ở chiều rộng nhỏ, các panel điều hướng hoặc popover có thể bị nén quá mức. Nếu vẫn cố giữ toàn bộ nội dung trên cùng một hàng, chữ dễ bị tràn, chồng lên nút thao tác hoặc tạo ra thanh cuộn ngang.

## Quyết định thiết kế

Không thu nhỏ font để giải quyết vấn đề. Thay vào đó:

- Sidebar dùng chiều rộng theo viewport, luôn chừa khoảng đệm hai bên màn hình.
- Sidebar ưu tiên trục dọc: các navigation item xếp thành một cột, có chiều cao tối thiểu và khoảng cách đều.
- Label navigation được phép wrap tự nhiên khi cần, thay vì cắt nội dung bằng ellipsis.
- Hàng Theme có thể chuyển thành layout dọc trên màn hình rất hẹp, trong khi button vẫn giữ vùng chạm ổn định.
- Popover có `box-sizing: border-box` và giới hạn chiều rộng theo viewport để nội dung không tràn ra ngoài màn hình.

## Điều chỉnh đã thực hiện

Đã cập nhật [Header.css](../../frontend/web/src/components/Header.css):

- Sidebar: `width: min(320px, calc(100vw - 24px))` và padding linh hoạt.
- Sidebar navigation: chuyển từ grid sang flex column để kiểm soát trục dọc.
- Sidebar link: có `min-height: 44px`, line-height rõ ràng và cho phép wrap label.
- Các hàng setting/footer: `flex-wrap: wrap`; dưới 360px chuyển sang `flex-direction: column`.
- Popover: giới hạn chiều rộng theo viewport và dùng `box-sizing: border-box`.

## Tiêu chí nghiệm thu

- Không có chữ bị chồng lên icon hoặc button.
- Không phát sinh overflow ngang trong sidebar.
- Các nút vẫn có vùng chạm đủ lớn trên mobile.
- Nội dung quan trọng vẫn đọc đầy đủ; label được xuống dòng thay vì bị cắt.

## Ghi chú thiết kế

Nếu sau này sidebar có thêm các nhãn dài hơn, layout dọc hiện tại cho phép chúng xuống hai dòng có kiểm soát. Không nên tiếp tục giảm cỡ chữ dưới mức dễ đọc chỉ để giữ một hàng.
