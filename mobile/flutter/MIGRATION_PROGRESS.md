# RetailCare migration progress

| Feature | Web source | Flutter destination | UI | API | Validation | Status | Remaining issues |
|---|---|---|---|---|---|---|---|
| Foundation/theme/router | `frontend/web/src/main.tsx`, `App.tsx`, `theme.ts` | `lib/app/` and `lib/core/` | complete | complete | format 0, analyze 0 | COMPLETED | Device build not run |
| Authentication/access | `src/auth/`, `pages/auth/` | `lib/features/auth/`, `app/app.dart` | complete | login/register/logout + 401 refresh | analyze 0, tests pending final run | COMPLETED | Session-expiration callback is still limited to the next guarded navigation/request |
| Home/catalog/shop/categories | `src/pages/home`, `shop`, `categories`, `api/catalog.ts` | `lib/features/catalog/`, `lib/app/app.dart` | complete | catalog + inventory joins, search, sort, category filter, brands/deals | analyze 0 | COMPLETED | Pagination/infinite scroll is not present in the web source |
| Product details | `src/pages/catalog/ProductDetail.tsx` | `lib/app/app.dart` | complete | variant-specific price, stock, image and add-to-cart | analyze 0 | COMPLETED | Live backend mapping unverified |
| Cart/checkout | `src/cart/`, `pages/cart/` | `lib/features/cart/`, `features/checkout/` | complete | customer/order/status/payment calls + persistence + idempotency | analyze 0, tests pending final run | COMPLETED | Payment provider behavior requires live backend confirmation |
| Account/orders/assets | `src/pages/account/Profile.tsx`, `OrderDetail.tsx`, `Assets.tsx` | `features/account/` | complete | profile update, order details/items/history/payments/cases, units | analyze 0 | COMPLETED | Warranty detail UI remains compact |
| Repair | `src/pages/account/Repair.tsx`, `api/repair.ts` | `features/repair/` | complete | request, detail, history, decision and payment paths | analyze 0 | COMPLETED | Live status transition validation pending |
| Notifications | `src/api/notifications.ts` | `features/account/account.dart` | list/read/delete | identity notification APIs | analyze 0 | COMPLETED | No push notifications, matching web scope |
| Admin/inventory | `src/pages/admin/`, `api/admin.ts`, `api/inventory.ts` | `features/admin/` | protected collection and inventory views | sales/catalog/inventory list + CRUD/transaction repository paths | analyze 0 | IN_PROGRESS | Full dynamic CRUD form coverage and live permission validation remain |
