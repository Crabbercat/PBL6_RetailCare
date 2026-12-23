# RetailCare — Chức năng còn thiếu, 23/12/2026

> **Sau P0:** Đã triển khai mã nguồn 04–06 cho web, Flutter, Identity và Sales. Mục 01–03 giữ mock theo yêu cầu. Có thêm 3 API Identity, tổng cộng 151 thao tác. Xem [cấu hình P0](../operations/p0-identity-sales.md). Bảng bên dưới là hiện trạng trước thay đổi.

Đối chiếu [phạm vi sản phẩm](../../PROJECT_FEATURES.md), [đặc tả Sales](sales-service-spec.md), [checklist cũ](unimplemented-features.md), [TODO](../../TODO.md) với mã đang làm việc, gồm cả thay đổi chưa commit. Đây là rà soát tĩnh, không phải kết quả kiểm thử API đang chạy. “Chưa thấy” nghĩa là chưa tìm được triển khai trong các lớp đã rà soát. Mức ưu tiên là đề xuất, không phải cam kết phạm vi.

[Danh mục 148 thao tác HTTP](../api/retailcare-route-inventory.md): Identity 29, Inventory 65, Sales 43, Repair 11. Đếm theo phương thức và mẫu đường dẫn trong từng dịch vụ, gồm cả API nội bộ và giả lập. Một chức năng có thể cần nhiều API.

## 1. Ưu tiên trước khi vận hành thật

| ID | Khoảng trống | Đã có và phần còn thiếu |
|---|---|---|
| 01 | Thanh toán đơn hàng | Có checkout, COD, trạng thái, webhook mock. Chưa thấy tích hợp cổng thật, khởi tạo phiên thanh toán thật, xử lý callback của nhà cung cấp và đối soát. Không coi cập nhật trạng thái là thu tiền. |
| 02 | Hoàn tiền | Có tạo và duyệt hồ sơ, kiểm tra số tiền. Thiếu gửi lệnh hoàn thật, nhận xác nhận, đối soát giao dịch thất bại/treo và liên kết xác nhận với REFUNDED (SAL-CASE-07). |
| 03 | Thu phí sửa chữa | Có API và thao tác thanh toán; dữ liệu giao dịch dùng MOCK-REPAIR. Thiếu xác nhận thu phí thực tế và đối soát riêng cho sửa chữa. |
| 04 | Khôi phục mật khẩu | Identity có forgot/reset. Chưa thấy luồng gửi liên kết qua email thật và màn hình yêu cầu, đặt lại, xử lý liên kết hết hạn trên web/Flutter. |
| 05 | Xác minh tài khoản | Có API yêu cầu token và xác minh email. Thiếu giao diện gửi lại/xác nhận và kênh gửi thật; chưa thấy API xác minh số điện thoại bằng OTP. |
| 06 | Thông báo giao dịch | Có hộp thư, đọc/xóa và hook Repair tùy cấu hình. Chưa thấy Sales phát thông báo khi tạo/hủy/đổi trạng thái đơn, thu tiền, thanh toán lỗi hoặc hoàn tiền. Cần ánh xạ đúng customerId sang userId. |

Nguồn: [Sales](../../backend/sales-service/src/main/java/com/example/test_db/service/SalesManagementService.java), [Repair](../../backend/service-repair/src/main), [Identity](../../backend/identity-service/src/main), [client Identity](../../frontend/web/src/api/identity.ts), [Flutter auth](../../mobile/flutter/lib/features/auth/auth.dart), [audit thông báo](area-9-notification-system-audit.md).

## 2. Luồng nghiệp vụ và giao diện chưa khép kín

| ID | Chức năng | Khoảng trống cụ thể |
|---|---|---|
| 07 | Khách tự yêu cầu trả hàng, hoàn tiền, tranh chấp | Web và Flutter ẩn biểu mẫu và danh sách hồ sơ với roleId 4; Sales yêu cầu nhân viên khi tạo. Nếu cho khách tự phục vụ, cần cả API giới hạn theo chủ đơn lẫn giao diện gửi/theo dõi. Không chỉ bỏ điều kiện hiển thị. Hủy đơn là luồng khác và đã có. |
| 08 | Xử lý hàng trả | Có phê duyệt và thao tác tồn kho. Chưa thấy luồng riêng theo từng dòng hàng/số lượng, tiếp nhận, kiểm định và quyết định nhập lại hoặc đổi sản phẩm. Cần chốt thời hạn và chính sách đổi trả trước khi bổ sung. |
| 09 | Xử lý tranh chấp | Có loại DISPUTE và quyết định duyệt/từ chối; chưa thấy nộp bằng chứng, trao đổi bổ sung và lịch sử xử lý riêng. Cần chốt có yêu cầu ngoài duyệt đơn giản hay không. |
| 10 | Kỹ thuật viên | Có API cập nhật trạng thái, chẩn đoán, hoàn tất; web có hàm gọi nhưng chưa thấy trang nhân viên dùng chúng. Flutter có xem và quyết định của khách, chưa thấy màn hình kỹ thuật viên tương ứng. Chưa thấy API phân công riêng. |
| 11 | Mua hàng nhà cung cấp | Có CRUD nhà cung cấp, phiếu mua và dòng hàng. Thiếu quy trình trình duyệt, duyệt/từ chối, nhận một phần/toàn bộ, kiểm soát nhận vượt, ghi stock IN chống lặp, đối chiếu và lịch sử người nhận. |
| 12 | Quản trị danh tính | Có API user, role, permission và gán quyền cho vai trò. Chưa thấy màn hình quản trị tương ứng trên web/Flutter. Quản lý hồ sơ Sales không thay thế quản trị tài khoản Identity. |
| 13 | Quản lý phiên | Có refresh, logout, revoke. Chưa thấy client gọi revoke riêng hoặc giao diện quản lý phiên khác; nếu cần quản lý từng thiết bị thì còn thiếu danh sách phiên. |
| 14 | Tạo hồ sơ sau đăng ký | Web có tạo hồ sơ tại Profile. Chưa thấy luồng đăng ký tự bảo đảm tạo và liên kết hồ sơ Sales ngay khi đăng ký thành công. Cần phân biệt với tạo khi checkout. |
| 15 | Xử lý đồng bộ kho lỗi | Có giám sát outbox và API xem/thử lại thao tác kho của hồ sơ. Chưa thấy nút admin gọi API retry theo hồ sơ và hiển thị kết quả từng thao tác. |
| 16 | Kiểm soát sửa tồn | CRUD trực tiếp và giao dịch kho cùng tồn tại. Chưa bảo đảm mọi thay đổi số lượng đều có chứng từ và lịch sử; cần kiểm tra ràng buộc trùng SKU và cặp kho–biến thể trên DB thực tế. |
| 17 | Quản trị Flutter | Có danh sách Sales, thao tác kho và giao dịch tồn. Chưa thấy luồng duyệt hồ sơ thanh toán như web hoặc giao diện nhận hàng theo phiếu mua. Không phải thiếu toàn bộ ứng dụng. |

Nguồn: [chi tiết đơn web](../../frontend/web/src/pages/account/OrderDetail.tsx), [tài khoản Flutter](../../mobile/flutter/lib/features/account/presentation/screens/account_screens.dart), [admin Flutter](../../mobile/flutter/lib/features/admin/admin.dart), [admin web](../../frontend/web/src/api/admin.ts), [client Repair](../../frontend/web/src/api/repair.ts), [trang Repair](../../frontend/web/src/pages/account/Repair.tsx), [kho](area-3-catalog-inventory-reservation-audit.md), [mua hàng](area-8-admin-sales-inventory-procurement-audit.md).

## 3. Chức năng cửa hàng

| ID | Chức năng | Khoảng trống cụ thể |
|---|---|---|
| 18 | Khuyến mãi, voucher, coupon | Chưa thấy API quản lý chiến dịch/mã, thời hạn, hạn mức, xác thực và tính giảm giá khi checkout. Trang Deals lọc sản phẩm đang bán, có giá và còn hàng, không chứng minh có giảm giá. |
| 19 | Đánh giá, bình luận | Chưa thấy API ghi/đọc đánh giá, xác nhận đã mua, tổng hợp điểm, kiểm duyệt và luồng nhập đánh giá. Hiển thị sao trên thẻ không thay thế nghiệp vụ. |
| 20 | Newsletter | Chưa thấy đăng ký, xác nhận, hủy đăng ký, quản lý danh sách và kết nối kênh gửi. |
| 21 | Hỗ trợ ngoài sửa chữa | Chưa thấy hệ thống ticket chung để gửi, phân công, phản hồi và theo dõi; trang hỗ trợ và yêu cầu sửa chữa là hai chức năng khác. |
| 22 | Điểm bán, thương hiệu | Đã có trang web; chưa thấy API chuyên biệt quản lý điểm bán, giờ mở cửa và thương hiệu độc lập. Kho hàng không mặc nhiên là cửa hàng. |
| 23 | Tìm kiếm catalog quy mô lớn | Web lọc từ khóa trên danh sách đã tải. Chưa thấy luồng tìm kiếm, sắp xếp, lọc nhiều điều kiện và phân trang sản phẩm đồng bộ từ server đến UI. |

Nguồn: [route web](../../frontend/web/src/App.tsx), [catalog](../../frontend/web/src/api/catalog.ts), [trang shop](../../frontend/web/src/pages/shop/Shop.tsx), [audit storefront](area-6-storefront-catalog-product-experience-audit.md). Các đề xuất chi tiết vượt yêu cầu tối thiểu cần được chốt trước khi triển khai.

## 4. Hợp đồng và kiểm chứng còn thiếu

- So sánh theo HTTP + path: cả 41 thao tác trong [OpenAPI Sales](../api/openapi/sales-service.yaml) đều có mapping. Chiều ngược lại thiếu GET /api/payments và POST /internal/events/test trong YAML. Tách endpoint thử nghiệm khỏi hợp đồng công khai; chưa đối chiếu từng trường dữ liệu.
- Cần kiểm thử theo vai trò tại gateway và service, đặc biệt quyền xem đơn, thiết bị, lịch sử sửa chữa và phê duyệt. Không kết luận thiếu toàn bộ phân quyền khi đã có kiểm tra trong mã.
- Cần kiểm chứng xuyên dịch vụ: gửi lặp checkout, hết tồn đồng thời, hủy/nhả tồn, lỗi khi commit, trả hàng/nhập lại, thông báo đúng người, Repair và đối soát. Chưa kiểm chứng cấu hình triển khai, dữ liệu thật hoặc chạy toàn bộ E2E trong lần rà soát này.
- Theo [audit UX](area-10-frontend-ux-ui-responsive-audit.md), cần kiểm tra thêm quản lý focus modal, bàn phím, menu mobile, checkout và bảng quản trị qua trình duyệt. Email/push thời gian thực không được tính là chức năng bắt buộc nếu chưa chốt kênh.
