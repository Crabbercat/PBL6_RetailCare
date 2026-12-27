# Navigation Header — Search, Profile, Settings và Sidebar

## Yêu cầu đã triển khai

- Góc phải header gồm Search, Cart, Profile và Settings.
- Search chuyển tới trang Shop và tự động focus ô tìm kiếm.
- Cart giữ nguyên link `/cart` và số lượng sản phẩm.
- Profile dùng icon người; khi chưa đăng nhập mở popup với lựa chọn Sign in/Create account.
- Settings mở popover; hiện tại chỉ có Theme.
- Menu chuyển sang bên trái.
- Khi viewport không đủ rộng, navigation ngang ẩn và thay bằng sidebar.
- Sidebar gồm Home, Products, Brands, Deals, Support.
- Theme nằm ở góc dưới sidebar.

## Điều chỉnh code

- Viết lại [Header.tsx](../../frontend/web/src/components/Header.tsx) để tách rõ header actions, popover và sidebar.
- Viết lại [Header.css](../../frontend/web/src/components/Header.css) với layout desktop và breakpoint compact `1040px`.
- Cập nhật [Shop.tsx](../../frontend/web/src/pages/shop/Shop.tsx) để nhận query `focus=search` và focus input sau khi điều hướng.

## Trạng thái tương tác

- Profile/Settings đóng khi click ra ngoài hoặc nhấn Escape.
- Sidebar đóng khi chọn navigation item, click backdrop hoặc nhấn Escape.
- Profile popup có nội dung khác nhau cho trạng thái đã đăng nhập/chưa đăng nhập.
- Theme có thể đổi từ cả Settings popover và sidebar.

## Kiểm tra thực tế

- Desktop 1440px: main navigation hiển thị, menu button ẩn.
- Compact 1000px: main navigation ẩn, menu button hiển thị bên trái, sidebar hoạt động.
- Search button: URL chuyển thành `/shop?focus=search`, element focus là input `name="q"`.
- Profile popup: hiển thị đúng thông báo chưa đăng nhập và 2 lựa chọn.
- Settings popover: hiển thị mục Theme.
- Không phát hiện horizontal overflow ở viewport compact.

## Kiểm thử kỹ thuật

- `npm run build`: đạt.
- `npm test -- --run`: đạt, 3 test files / 6 tests.

## Ghi chú

- Breakpoint `1040px` là ngưỡng responsive hiện tại, có thể tinh chỉnh theo design QA trên các thiết bị thực tế.
- Các setting khác như language, currency và notification preference chưa được thêm vì chưa có chức năng backend tương ứng.
