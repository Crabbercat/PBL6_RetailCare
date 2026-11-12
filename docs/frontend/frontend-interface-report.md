# Báo cáo toàn diện các giao diện frontend RetailCare

Ngày rà soát: 2026-11-06  
Phạm vi: frontend web tại `frontend/web/`; mobile Flutter không nằm trong phạm vi.

## 1. Tóm tắt điều hành

RetailCare đã có một frontend React + TypeScript/Vite với đầy đủ khung của cửa hàng điện tử: mua sắm, tài khoản, xác thực, thông báo, tài sản & bảo hành, checkout và quản trị. Route được lazy-load, có layout dùng chung, theme sáng/tối, auth/cart context, trạng thái loading/error/empty và bảo vệ admin.

Build production thành công và test hiện có đạt 2/2. Khoảng trống lớn nhất là Support chưa có luồng gửi yêu cầu, newsletter chưa có form, Retail mới là nội dung tĩnh, checkout chưa có giao hàng/thanh toán, còn admin thiên về CRUD record kỹ thuật hơn dashboard nghiệp vụ.

## 2. Bản đồ giao diện

### Khu vực công khai

| Route | Giao diện | Chức năng và trạng thái |
|---|---|---|
| `/` | Home | Hero/contact, cam kết, category slider, product slider, offer; newsletter chỉ là nội dung tĩnh |
| `/shop` | Shop | Tìm kiếm, lọc category/brand, grid sản phẩm, giá và tồn kho |
| `/categories` | Categories | Danh sách danh mục, link sang shop theo `category_id` |
| `/brands` | Brands | Danh sách brand, link sang shop theo `brand` |
| `/deals` | Deals | Sản phẩm có giá đang hiệu lực; chưa có deal model độc lập |
| `/products/:id` | Product detail | Hình ảnh, brand/variant, giá, mô tả, thông số, tồn kho, thêm giỏ |
| `/support` | Support | Tiêu đề và hướng dẫn liên hệ tĩnh; chưa có ticket/contact form |
| `/retail` | Retail locations | Hai địa điểm tĩnh; thiếu giờ, map, contact và chỉ đường |
| `*` | Page not found | Có fallback tối giản |

### Xác thực và tài khoản

| Route | Giao diện | Chức năng và trạng thái |
|---|---|---|
| `/auth/login` | Sign in | Username/password, loading, lỗi, quay lại route ban đầu |
| `/auth/register` | Create account | Username/email/password/confirm password, validation cơ bản |
| `/profile` | Profile | Sửa họ tên, phone, address, email |
| `/profile?tab=orders` | Order history | Danh sách order, thời gian, trạng thái, tổng tiền; chưa có order detail |
| `/assets` | Devices & warranties | Thiết bị đã mua và warranty |
| `/notifications` | Notifications | Xem, mark read, delete |

### Mua hàng và quản trị

| Route | Giao diện | Chức năng và trạng thái |
|---|---|---|
| `/cart` | Cart | Sửa số lượng, xóa, tổng tiền, đi checkout |
| `/checkout` | Checkout | Lấy customer profile và tạo order; chưa có payment/shipping/confirmation |
| `/admin` | Sales administration | Chọn collection, search, xem/tạo/sửa/xóa record, summary |
| `/admin/inventory` | Catalog & inventory | CRUD bảng catalog/kho, search, stock in/out, modal form |

## 3. Luồng người dùng

### Mua sản phẩm

`Home → Shop/Categories/Brands/Deals → Product detail → Cart → Checkout → Profile/Orders`

Luồng chính đã được nối với catalog, inventory, customer và sales API. Cart lưu localStorage và giới hạn quantity theo tồn kho ở UI.

### Tài khoản

`Login/Register → AuthContext → Header/Profile/Notifications/Assets`

Session lưu trong localStorage; `authFetch` gắn bearer token và thử refresh khi request hết hạn; `AdminRoute` kiểm tra quyền admin.

### Quản trị

`AdminRoute → Admin/Inventory → load collection → search → create/edit/delete`

Đây là nền tảng tốt cho nội bộ, nhưng hiện chưa mô hình hóa workflow nghiệp vụ, audit và quyền theo thao tác.

## 4. Đánh giá chi tiết

### Header, footer và layout

Header có logo, navigation, search shortcut, cart badge, notifications, theme toggle, account và sign out. Footer có nhóm Shop/Help. Main layout có Suspense loader; Auth layout tách riêng trải nghiệm đăng nhập.

Ưu điểm: cấu trúc nhất quán, có lazy-loading và focus-visible. Cần kiểm tra menu mobile; header có nhiều tab/action và hiện chưa thể hiện rõ cơ chế collapse trên màn hình nhỏ. Theme toggle nên có `aria-pressed` hoặc mô tả trạng thái hiện tại.

### Home

Hierarchy tốt: thương hiệu → cam kết → danh mục → sản phẩm → offer → newsletter; carousel có aria region và reduced-motion support.

Vấn đề:

- Newsletter chỉ render title/text, không có input, validation, submit hay API.
- Contact/location hard-code.
- Offer Deals được suy ra từ giá hiệu lực, chưa có discount, giá cũ hoặc thời hạn hiển thị.
- Home error chưa có nút retry.

### Catalog

Shop có search, category/brand filter, product grid, lazy image và trạng thái tồn kho. `getProducts` ghép product/variant/price/inventory ở client.

Vấn đề:

- Search dùng `window.location.href`, gây full reload thay vì SPA navigation.
- Chưa có sort, phân trang, lọc giá hoặc availability.
- Mỗi lần tải có nhiều request; catalog lớn sẽ tốn băng thông và thời gian xử lý.
- Product detail tải toàn bộ danh sách rồi tìm theo id; nên có endpoint chi tiết.
- Loading mới là text, chưa có skeleton card.

### Cart và checkout

Cart có empty state, quantity, remove, total và summary sticky. Checkout kiểm tra auth, customer profile và tạo order.

Khoảng trống nghiệp vụ:

- Chưa có địa chỉ giao hàng, phương thức giao hàng, phí ship, mã giảm giá, thuế hay payment method.
- Chưa có màn hình xác nhận order thành công.
- Chưa xử lý rõ tồn kho thay đổi giữa lúc thêm giỏ và đặt hàng; server vẫn phải validate.
- Chưa có trạng thái chi tiết cho payment/order failure và retry.

### Account và notifications

Profile có form và order tab; Assets hiển thị product units/warranties; Notifications hỗ trợ mark read/delete.

Vấn đề: profile/orders dùng `<a href>` nên full reload; save profile chưa có saving/disable; delete notification chưa có confirmation; order/asset/notification chưa có pagination/filter; lỗi “chưa liên kết customer” còn kỹ thuật.

### Admin và inventory

Admin có sidebar, collection navigation, summary card, search, table và modal CRUD. Inventory có editable/immutable columns và stock transaction. Responsive table overflow và dialog semantics đã được chú ý.

Rủi ro:

- Delete chưa có confirmation.
- Form tự sinh từ column metadata nên thiếu validation/business rule thân thiện.
- Stock transaction dùng Warehouse ID/Variant ID thay vì combobox tên và tồn hiện tại.
- Chưa có audit trail, phân quyền theo action, bulk action, pagination, sorting hoặc export.
- Modal cần focus trap, restore focus và Escape handling.
- Summary hiện là số record, chưa phải KPI bán hàng/tồn kho.

## 5. Responsive, visual và accessibility

### Đã có

- Design token tập trung ở `theme.ts` và `index.css`.
- Breakpoint chung ở 700px, home/footer ở 640px, auth ở 760px và admin ở 1000/760/560px.
- Grid dùng `auto-fill`; cart/product detail/order/notification có biến thể mobile.
- Dark theme, `prefers-reduced-motion`, focus-visible.
- Semantic landmark, aria label cho logo/search/cart/notifications/carousel, `role="alert"` cho lỗi và `role="status"` cho loading.
- Form auth có label, required, minLength, email type và autocomplete.

### Cần kiểm tra

- Test thực tế ở 320px, 375px, 768px; đặc biệt header và admin navigation.
- Chuẩn hóa focus/disabled/invalid/success state cho mọi form.
- Kiểm tra fallback của `color-mix` trên browser mục tiêu.
- Quyết định alt text cho ảnh cart: ảnh trang trí có thể alt rỗng, ảnh truyền tải thông tin nên có alt.
- UI chủ yếu bằng tiếng Anh trong khi domain ở Việt Nam; cần quyết định i18n và format ngày/tiền.
- Chưa có audit axe/Lighthouse hoặc kiểm thử keyboard/screen reader.

## 6. Kiến trúc frontend và tích hợp

Phân tách `pages`, `components`, `layouts`, `api`, `auth`, `cart` là hợp lý. API URL đi qua gateway; authFetch xử lý token refresh; catalog tổng hợp dữ liệu nhiều service.

Khuyến nghị kỹ thuật:

1. Tạo hook/lớp dùng chung cho fetch, loading, error, retry và cancellation để giảm lặp code giữa các page.
2. Đưa search/filter/sort/pagination về backend khi dữ liệu tăng.
3. Thêm runtime schema validation cho API response.
4. Tách view model nghiệp vụ khỏi record CRUD kỹ thuật ở admin.
5. Mở rộng test cho route protection, cart context, checkout failure, notification actions và page states.
6. Đánh giá lại localStorage token theo threat model XSS; nếu cần, dùng chiến lược cookie an toàn hơn.

## 7. Ma trận ưu tiên

| Ưu tiên | Hạng mục | Kết quả cần đạt |
|---|---|---|
| P0 | Checkout: delivery, payment, confirmation, server-side stock validation | Người dùng hoàn tất và nhận xác nhận đơn |
| P0 | Confirmation cho delete admin/notification | Giảm mất dữ liệu do thao tác nhầm |
| P1 | Support ticket/contact và Newsletter subscription | Các CTA tạo được hành động thực tế |
| P1 | Catalog search/filter/sort/pagination | Tìm sản phẩm nhanh và mở rộng được |
| P1 | Mobile navigation và keyboard audit | Sử dụng tốt ở mobile và không kẹt focus |
| P1 | Tách admin workflow khỏi CRUD raw record | Giảm lỗi vận hành, dễ phân quyền |
| P2 | i18n và chuẩn hóa nội dung Việt/Anh | Trải nghiệm ngôn ngữ nhất quán |
| P2 | Automated UI/accessibility tests | Giảm hồi quy giao diện |

## 8. Roadmap đề xuất

### Milestone 1 — Hoàn thiện giao dịch

Thêm delivery address, shipping, payment, summary chi phí, order confirmation, tồn kho server-side, idempotency và retry.

### Milestone 2 — Khám phá sản phẩm

Thêm API search/filter/sort/pagination, product detail endpoint, variant selector, gallery, skeleton loading và mobile filter drawer.

### Milestone 3 — Hậu mãi

Thêm Support ticket, repair request từ Assets, notification deep link, unread count, retail hours/map/contact.

### Milestone 4 — Admin vận hành

Thêm KPI nghiệp vụ, combobox entity thay ID, confirmation/audit log, bulk action, export và quản lý focus cho modal.

## 9. Kiểm chứng

- `npm run build`: thành công; TypeScript và Vite production build thành công.
- `npm test`: 1 test file, 2 tests pass.
- Static review: route, page/component/API source, CSS responsive/accessibility signals.
- Chưa thực hiện browser E2E với backend đang chạy; các nhận định về runtime UX ngoài build/test là kết quả từ đọc mã nguồn.

## 10. Tài liệu tham chiếu

- Route: `frontend/web/src/App.tsx`
- Bootstrap/context: `frontend/web/src/main.tsx`, `frontend/web/src/auth/AuthContext.tsx`, `frontend/web/src/cart/CartContext.tsx`
- Layout/navigation: `frontend/web/src/layouts/`, `frontend/web/src/components/`
- Public pages: `frontend/web/src/pages/home/`, `frontend/web/src/pages/shop/`, `frontend/web/src/pages/catalog/`, `frontend/web/src/pages/categories/`
- Account/commerce: `frontend/web/src/pages/account/`, `frontend/web/src/pages/cart/`
- Admin: `frontend/web/src/pages/admin/`
- API integration: `frontend/web/src/api/`
