# RetailCare Test Accounts

> Các tài khoản dưới đây chỉ dùng cho môi trường development/test.

## Thông tin chung

- Login URL: `http://localhost:5173/auth/login`
- Password của tất cả tài khoản: `RetailCare123!`
- Identity service login API: `http://localhost:8101/auth/login`
- Login through API Gateway: `http://localhost:8100/api/identity/auth/login`

## Tài khoản theo role

| Role | Username | Email | Password |
|---|---|---|---|
| ADMIN | `test.admin` | `test.admin@retailcare.local` | `RetailCare123!` |
| MANAGER | `test.manager` | `test.manager@retailcare.local` | `RetailCare123!` |
| STAFF | `test.staff` | `test.staff@retailcare.local` | `RetailCare123!` |
| STAFF (Repair technician) | `test.technician` | `test.technician@retailcare.local` | `RetailCare123!` |
| STAFF (Repair technician) | `test.technician2` | `test.technician2@retailcare.local` | `RetailCare123!` |
| CUSTOMER | `test.customer` | `test.customer@retailcare.local` | `RetailCare123!` |

## Tài khoản theo permission

Mỗi tài khoản bên dưới được gán một role kiểm thử riêng có đúng một permission tương ứng.

| Permission | Username | Email | Password |
|---|---|---|---|
| USER_VIEW | `perm.user_view` | `perm.user_view@retailcare.local` | `RetailCare123!` |
| USER_CREATE | `perm.user_create` | `perm.user_create@retailcare.local` | `RetailCare123!` |
| USER_UPDATE | `perm.user_update` | `perm.user_update@retailcare.local` | `RetailCare123!` |
| USER_DELETE | `perm.user_delete` | `perm.user_delete@retailcare.local` | `RetailCare123!` |
| PRODUCT_VIEW | `perm.product_view` | `perm.product_view@retailcare.local` | `RetailCare123!` |
| PRODUCT_CREATE | `perm.product_create` | `perm.product_create@retailcare.local` | `RetailCare123!` |
| PRODUCT_UPDATE | `perm.product_update` | `perm.product_update@retailcare.local` | `RetailCare123!` |
| PRODUCT_DELETE | `perm.product_delete` | `perm.product_delete@retailcare.local` | `RetailCare123!` |
| ORDER_VIEW | `perm.order_view` | `perm.order_view@retailcare.local` | `RetailCare123!` |
| ORDER_CREATE | `perm.order_create` | `perm.order_create@retailcare.local` | `RetailCare123!` |
| ORDER_UPDATE | `perm.order_update` | `perm.order_update@retailcare.local` | `RetailCare123!` |
| ORDER_CANCEL | `perm.order_cancel` | `perm.order_cancel@retailcare.local` | `RetailCare123!` |
| WARRANTY_VIEW | `perm.warranty_view` | `perm.warranty_view@retailcare.local` | `RetailCare123!` |
| WARRANTY_CREATE | `perm.warranty_create` | `perm.warranty_create@retailcare.local` | `RetailCare123!` |
| WARRANTY_UPDATE | `perm.warranty_update` | `perm.warranty_update@retailcare.local` | `RetailCare123!` |
| NOTIFICATION_VIEW | `perm.notification_view` | `perm.notification_view@retailcare.local` | `RetailCare123!` |
| NOTIFICATION_UPDATE | `perm.notification_update` | `perm.notification_update@retailcare.local` | `RetailCare123!` |

## Lưu ý

- `test.technician` và `test.technician2` dùng role STAFF để kiểm thử Repair.
- Bộ dữ liệu chatbot liên kết `test.customer` với customer/device records khi chạy `uv run seed.py` trong `test-data/chatbot`.
- Các tài khoản `perm.*` dùng để kiểm tra mapping role-permission.
- Không sử dụng các thông tin này trong production.
