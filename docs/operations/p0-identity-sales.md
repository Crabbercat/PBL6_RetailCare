# P0 — Xác minh tài khoản và thông báo Sales

Thanh toán, hoàn tiền và sửa chữa vẫn dùng sandbox cũ. Triển khai lại Identity, Sales, web và Flutter để nhận thay đổi. PostgreSQL 16 cần quyền tạo bảng, hàm và trigger khi khởi tạo. Không cần xóa dữ liệu.

## Cấu hình

- Gửi thật: đặt BREVO_API_KEY, BREVO_EMAIL_FROM (địa chỉ đã xác thực) và BREVO_SMS_FROM (tên gửi được hỗ trợ). Không commit khóa. Xem [email](https://developers.brevo.com/reference/send-transac-email) và [SMS](https://developers.brevo.com/docs/transactional-sms-endpoints). Thiếu cấu hình và không bật thử nghiệm: yêu cầu gửi trả 503.
- Chỉ trên máy thử nghiệm cô lập: để trống BREVO_API_KEY và đặt AUTH_EXPOSE_DEV_TOKENS=true để xem mã trên màn hình. Không bật trên máy dùng chung vì mã đặt lại mật khẩu được trả trực tiếp. Mặc định tắt.
- Đặt NOTIFICATION_INTERNAL_TOKEN giống nhau cho Identity, Sales và Repair. Nếu trống, Sales giữ sự kiện trong sales_notifications, không gửi. IDENTITY_SERVICE_URL trỏ tới Identity trực tiếp.
- Trước khi mở công khai, giới hạn gửi theo IP và ngân sách SMS tại gateway/nhà cung cấp, theo dõi hàng đợi và không ghi mã xác minh vào log.

## Kiểm tra

1. Web: Sign in → Forgot password hoặc My profile → Verify email / Verify phone. Flutter: màn hình đăng nhập hoặc menu sau đăng nhập. Nhập mã từ email/SMS. Gửi lại sau 60 giây. Mật khẩu mới tối thiểu 8 ký tự; mã reset 30 phút; xác minh email 24 giờ. Reset thu hồi refresh token, access token cũ hết hạn theo TTL. Mã email phát hành trước cập nhật cần cấp lại.
2. Qua gateway dùng tiền tố `/api/v1/identity/auth`. Với Bearer access token, POST `/request-phone-verification` với `{"phone":"+84912345678"}`, POST `/verify-phone` thêm trường `code` chuỗi 6 số. Mã dùng một lần, 5 phút, tối đa 5 lần thử. GET `/contacts` trả emailVerified và verifiedPhone của chính tài khoản. Số đã xác minh tách biệt với số giao hàng.
3. Tạo đơn trên tài khoản đã liên kết hồ sơ, đổi trạng thái đơn, chạy thanh toán mock và duyệt hồ sơ hoàn tiền. Kiểm tra hộp thư đúng người dùng. Hồ sơ không có user_id không phát thông báo. Khi Identity lỗi, Sales giữ sự kiện, thử lại sau 2 phút với cùng eventKey. Phê duyệt hồ sơ không đồng nghĩa hoàn tiền thực tế.
