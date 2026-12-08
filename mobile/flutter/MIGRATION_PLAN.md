# RetailCare web → Flutter migration plan

## Audit findings

The source of truth is `frontend/web/`, a React 18/Vite SPA. It has routes for Home, Shop, Categories, Brands, Deals, Support, Retail, Product detail, Cart, Checkout, Profile, Notifications, Assets, Order detail, Repair, Admin, and Admin inventory. Shared behavior includes `AuthContext`, protected/admin routes, a persisted cart, catalog normalization, responsive header/sidebar, and light/dark theme.

## Web-to-Flutter mapping

| Web route | Flutter destination | API dependencies |
|---|---|---|
| `/`, `/shop`, `/categories`, `/products/:id` | `app.dart` storefront screens | `/api/catalog/*`, `/api/inventory` |
| `/cart`, `/checkout` | cart feature | `/api/sales/orders`, `/api/sales/payments`, customer APIs |
| `/auth/login`, `/auth/register` | auth screens | `/api/identity/auth/*` |
| `/profile`, `/assets`, `/notifications`, `/orders/:id`, `/repair` | account screens | sales, identity notification, repair APIs |
| `/admin`, `/admin/inventory` | operations screen | sales and inventory admin APIs |
| `/brands`, `/deals`, `/support`, `/retail` | catalog/support equivalents | existing catalog data and static content |

## Architecture decisions

- Flutter stable, Material 3, Riverpod, GoRouter, Dio, secure storage, and shared preferences-compatible layering.
- `ApiClient` centralizes gateway URL, auth headers, request IDs, timeouts, and transport concerns.
- Product/category models preserve the web API's snake_case fields and catalog joining behavior.
- Web sidebar/header becomes Drawer + NavigationBar; web tables become mobile cards/lists.

## Implementation order

1. Foundation: config, secure session, API client, theme, router, shared models.
2. Auth and access guards.
3. Catalog/home/shop/categories/cart.
4. Checkout, profile, orders, devices, notifications, repair.
5. Admin sales/inventory collections.
6. Integration tests and device validation.

## Known compatibility issues

- Android emulator uses `10.0.2.2:8081` by default; physical devices need `--dart-define=API_GATEWAY_URL=http://<host>:8081`.
- The web's full admin and account screens are represented by mobile entry points in this first implementation; their API repositories should be expanded feature-by-feature before release.
- Phase 2 adds real repositories for account data, notifications, checkout, repair requests, and protected admin collection lists. Full order details/payment cases and admin CRUD remain explicitly incomplete until their request/response mappings and validation are implemented.
- Flutter CLI validation requires write access to the SDK cache lockfile. The installed SDK is outside the workspace; validation used the Flutter tool snapshot with approved SDK access.
- The web references product images by URL; Flutter uses network images and preserves the empty/error placeholder behavior.
