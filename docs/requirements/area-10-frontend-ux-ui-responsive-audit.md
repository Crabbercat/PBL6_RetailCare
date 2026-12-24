# RetailCare — Area 10: Frontend UX/UI & Responsive

## Phạm vi

Toàn bộ frontend React/TypeScript, giữ nguyên backend, nghiệp vụ và brand identity hiện tại.

## Audit đã xác minh

- Ứng dụng đã có shared `MainLayout`, `Header`, `Footer`, lazy route loading và theme light/dark.
- Các trang chính đã có nhiều loading/error/empty state nhưng cách hiển thị chưa hoàn toàn đồng nhất.
- Desktop layout đã có responsive CSS cho shop, cart, account và admin; admin table dùng overflow ngang trên màn hình hẹp.
- Header trước đây đưa navigation mobile thành dải cuộn ngang, chưa có menu toggle hoặc trạng thái expanded rõ ràng.
- Một số form controls có chiều cao/padding khác nhau và focus style không đồng nhất.

## Thay đổi đã thực hiện

- [`Header.tsx`](../../frontend/web/src/components/Header.tsx) thêm menu mobile có `aria-expanded`, `aria-controls`, icon trạng thái mở/đóng và tự đóng khi chọn route.
- [`Header.css`](../../frontend/web/src/components/Header.css) thêm layout menu mobile, tap target tối thiểu và giữ navigation desktop hiện tại.
- [`index.css`](../../frontend/web/src/index.css) chuẩn hóa focus-visible, disabled button, form control sizing và mobile spacing cho page/cart/order/notification.
- Giữ nguyên các component/API hiện có, không thêm thư viện UI và không tạo mock data.
- [`eval-plan.json`](../../frontend/web/.tsupgrader/runtime-validation/eval-plan.json) được làm sạch các assertion cũ gọi backend/Docker ngoài phạm vi frontend; chỉ giữ build, test và frontend dev-server route.

## Kiểm thử

- `npm run build`: pass.
- `npm test -- --run`: 3 test files / 6 tests pass.
- `git diff --check`: pass.
- Runtime validation skill đã được đọc; tool `typescript_validate_runtime` không được expose trong phiên hiện tại, vì vậy standalone eval plan chưa thể replay bằng MCP tool. Build/test thủ công đã chạy thành công.

## Ghi chú còn lại

- Component test coverage hiện tập trung vào API auth/storefront rules; chưa có browser-level tests cho menu mobile, keyboard focus, checkout và admin tables.
- Modal admin chưa có focus trap/restore focus đầy đủ; bổ sung nên đi kèm browser test để tránh thay đổi hành vi ngoài ý muốn.
- Pagination/lazy loading dữ liệu vẫn phụ thuộc API hiện có; không tự thêm client-side mock hoặc thay đổi contract backend.
