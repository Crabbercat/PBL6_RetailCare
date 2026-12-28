# Phần 5 — Responsive và accessibility

## Phạm vi

Kiểm tra header mobile, menu hamburger, kích thước vùng chạm và khả năng điều hướng cơ bản bằng accessibility tree.

## Lỗi đã phát hiện

- Header mobile cần đảm bảo menu có trạng thái đóng/mở rõ ràng và không tạo horizontal overflow.
- Các icon button trước đây có kích thước khoảng 40px, hơi nhỏ so với vùng chạm khuyến nghị trên thiết bị cảm ứng.
- Một số icon hành động dùng ký tự thay vì icon component, làm trải nghiệm thị giác không nhất quán.

## Điều chỉnh đã thực hiện

- Tăng kích thước icon button trên mobile lên 44px × 44px.
- Giữ `aria-expanded`, `aria-controls` và nhãn động `Open/Close navigation menu` cho menu hamburger.
- Giữ việc đóng menu sau khi người dùng chọn một navigation link.
- Kiểm tra trạng thái focus-visible cho link, button và input đã có outline rõ ràng.
- Chuẩn hóa các ký hiệu chính trên header và các trạng thái loading/back navigation.

## Kiểm tra

- `npm run build`: đạt.
- `npm test -- --run`: đạt, 3 test files / 6 tests.
- Browser mobile viewport 390px:
  - Menu đóng: `display: none`, chiều cao 0.
  - Menu mở: `display: grid`, chiều cao khoảng 269px.
  - Không phát hiện horizontal overflow: body scroll width 375px, client width 375px.
  - Nút menu chuyển đúng từ `Open navigation menu` sang `Close navigation menu`.

## Còn tồn đọng

- Chưa chạy audit tự động với axe hoặc Lighthouse.
- Chưa có test E2E cho keyboard tab order trên toàn bộ checkout.
- Có thể bổ sung focus trap khi menu mobile mở nếu sau này menu chứa thêm modal-like interactions.
