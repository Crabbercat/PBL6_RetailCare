# RetailCare — Area 6 audit and implementation

## Scope

Đối chiếu F-01, F-02, F-03 và REQ-001 đến REQ-009 trong [`PROJECT_FEATURES.md`](../../PROJECT_FEATURES.md), tập trung vào frontend storefront và các API catalog/inventory hiện có.

## Findings đã xác minh

- Catalog frontend ghép `products`, `categories`, `product_variants`, `product_prices` và inventory để tạo view mua hàng.
- Tìm kiếm theo tên, brand và SKU đang được thực hiện trên dữ liệu đã tải; filter category và brand được giữ trong URL.
- Product Detail trước đây coi mỗi variant là một product detail độc lập và chưa có selector để chuyển giữa các variant cùng product.
- Shop có card riêng, không có nút add-to-cart; vì vậy hành vi disable theo price/stock/variant không nhất quán với các màn khác.
- Brands và Deals thiếu loading state riêng; một request đang tải có thể hiển thị empty state sớm.
- Ảnh sản phẩm chỉ fallback khi không có URL, chưa fallback khi URL trả lỗi.
- Cart đã lưu theo `variant_id` và giới hạn quantity theo stock snapshot. Backend reservation vẫn là nguồn xác thực cuối cùng khi checkout.
- Không có backend promotion đủ rõ để xây dựng deals động; Deals tiếp tục chỉ hiển thị các sản phẩm active có giá, không tạo discount giả.

## Thay đổi đã thực hiện

- [`ProductCard.tsx`](../../frontend/web/src/components/ProductCard.tsx): dùng cùng một card cho Shop/Home/Deals, fallback khi ảnh lỗi, hiển thị trạng thái price/stock/variant và disable add-to-cart khi thiếu điều kiện mua.
- [`ProductDetail.tsx`](../../frontend/web/src/pages/catalog/ProductDetail.tsx): hỗ trợ chọn variant cùng product, hiển thị SKU, price, stock và fallback ảnh; cart nhận đúng `variant_id` của variant đang chọn.
- [`Shop.tsx`](../../frontend/web/src/pages/shop/Shop.tsx): dùng ProductCard thống nhất, giữ query filter trong router thay vì reload toàn trang, hiển thị phản hồi tìm kiếm rõ ràng và hỗ trợ name/brand/SKU.
- [`Brands.tsx`](../../frontend/web/src/pages/catalog/Brands.tsx), [`Deals.tsx`](../../frontend/web/src/pages/catalog/Deals.tsx), [`Home.tsx`](../../frontend/web/src/pages/home/Home.tsx): bổ sung loading states.
- [`storefrontRules.ts`](../../frontend/web/src/components/storefrontRules.ts): tập trung rule tìm kiếm và điều kiện add-to-cart.
- [`storefrontRules.test.ts`](../../frontend/web/src/components/storefrontRules.test.ts): test thiếu variant, thiếu price, hết stock và search theo tên/brand/SKU.

## Accessibility/responsive

Các thay đổi giữ layout/brand identity hiện tại, giữ lazy-loading ảnh, keyboard navigation trên product card, semantic headings/labels và `role=status`/`role=alert`. Không đổi public route hoặc backend port.

## Kiểm thử

- `npm run build`: pass.
- `npm test -- --run`: 3 test files, 6 tests pass.

## Phần chưa thay đổi / cần xác nhận

1. API catalog hiện trả toàn bộ dữ liệu rồi frontend lọc; khi catalog lớn cần backend pagination/search contract trước khi đổi sang server-side pagination.
2. API snapshot đính kèm là read-only và không được chỉnh sửa.
3. Price và stock hiển thị là snapshot; checkout/reservation backend vẫn quyết định khả năng mua cuối cùng.
4. Không thêm promotion, ranking hoặc dữ liệu giả khi backend chưa có contract tương ứng.
