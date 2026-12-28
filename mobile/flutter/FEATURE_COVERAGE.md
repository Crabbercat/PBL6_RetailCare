# RetailCare Flutter Phase 3 coverage

| Web capability | Flutter status | Backend integration |
|---|---|---|
| Home/storefront | Implemented | Catalog and inventory services |
| Shop search/sort/category filter | Implemented | Catalog and inventory services |
| Product detail and variants | Implemented | Catalog variants, prices, inventory and images |
| Authentication and protected routes | Implemented | Identity auth, refresh, logout; admin role restricted to role 1 |
| Cart persistence and quantity bounds | Implemented | Local shared preferences; backend on checkout |
| Checkout | Implemented | Sales order, confirmation and payment endpoints with idempotency/status checks |
| Profile editing | Implemented | Sales customer lookup/update |
| Orders list | Implemented | Sales customers/orders endpoints |
| Order detail, payment cases | Implemented | Sales order/items/history/payments/payment-cases |
| Devices and warranties | Implemented | Sales product-units/warranties endpoints |
| Repair request list/create | Implemented | Repair service request endpoint |
| Repair status/decision/payment/history | Implemented | Repair record, history, decision and payment endpoints |
| Notifications list/read/delete | Implemented | Identity notification endpoints |
| Sales administration | Implemented in UI | Customer CRUD, create and transition orders/payments/cases/units, create/update warranties |
| Inventory administration | Implemented in UI | Six editable resources, transaction form, read-only ledger and purchase data, outbox monitoring |
| Brands, deals, retail | Backend-dependent | Directory and management APIs; see [live API audit](API_AUDIT.md) for 404 responses |
| Access and operations | Backend-dependent | Users, roles, permissions, notifications, procurement, technician and payment case workflows |
