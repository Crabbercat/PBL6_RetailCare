# RetailCare — Demo hoàn toàn trên giao diện web (12–15 phút)

**Lộ trình:** đăng nhập → quản trị sản phẩm và kho → mua hàng → kiểm tra thanh toán → tra bảo hành → theo dõi sửa chữa. Không cần mở terminal, Postman hay cơ sở dữ liệu.

> **Giới hạn của bản web hiện tại:** chưa có màn hình gán quyền hoặc màn hình kỹ thuật viên xử lý phiếu. Form nhập/xuất kho đang có lỗi lưu. Với các phần này, hãy trình bày quyền truy cập, dữ liệu kho và lịch sử đã có; không giới thiệu là vừa thực hiện thành công.

## Chuẩn bị trước khi chiếu

- Mở hai cửa sổ **thường và ẩn danh** để tránh dùng chung phiên. Đăng nhập ở [Sign in](http://localhost:5173/auth/login). Cửa sổ A: **test.admin**. Cửa sổ B: **huynhmanh123**. Dùng mật khẩu đã thiết lập, không chiếu lúc nhập.
- Mở sẵn [Admin](http://localhost:5173/admin) ở A; [Orders](http://localhost:5173/profile?tab=orders), [Devices & warranties](http://localhost:5173/assets) và [Repair](http://localhost:5173/repair) ở B.
- Nếu chỉ có một cửa sổ: bấm biểu tượng người góc phải → **Logout** trước khi đổi tài khoản.
- Các mã bên dưới thuộc dữ liệu local ngày 21/12/2026. Đơn **27** và phiếu **7005** dùng để xem lại, không sửa. Bấm **Place order** hoặc **Submit request** sẽ tạo dữ liệu mới.

## 1. Identity — tài khoản và phân quyền (2 phút)

1. **B · Khách:** bấm biểu tượng người → **Profile**. Chỉ vào Full name, Phone number, Address và Email. Muốn demo lưu, ghi lại địa chỉ cũ, sửa Address → **Save changes** → chờ thông báo thành công → tải lại → khôi phục địa chỉ và lưu.
2. **B:** mở [Admin](http://localhost:5173/admin) để minh họa khách không có quyền quản trị. Quay lại Profile. Đây là bước đối chiếu quyền, không phải chỉnh quyền.
3. **A · Admin:** mở [Admin](http://localhost:5173/admin) → **Management workspace**. Chỉ vào Customers, Orders, Payments, Payment cases, Product units và Warranties. Khi kiểm tra, cả 6 bảng đều có dữ liệu.
4. Giải thích: **Customers** quản lý hồ sơ mua hàng, không phải tài khoản đăng nhập. Web chưa có mục Users, Roles hay Permissions để tạo vai trò, gán hoặc thu hồi quyền.

## 2. Inventory — sản phẩm, biến thể và tồn kho (3 phút)

**A:** vào **Catalog & inventory** hoặc mở [Operations workspace](http://localhost:5173/admin/inventory).

| Thao tác | Điểm cần chỉ trên màn hình |
|---|---|
| Products → tìm JBL Wave Beam 2 → Edit | Tên, thương hiệu, mô tả, trạng thái. Chọn Cancel nếu chỉ giới thiệu. Nếu sửa mô tả, lưu bằng Save record rồi khôi phục bản gốc. |
| Variants → tìm RC-007 | SKU, thông số và product id. Đây là biến thể AirPods, không phải JBL. Dùng product id để tìm sản phẩm cha trong Products. |
| Prices → tìm 900024 | Đối chiếu variant id và giá bán. |
| Inventory → tìm 900001 → xem dòng warehouse id 1 | Đọc số lượng của đúng kho, không cộng nhầm các kho. |
| Stock transactions → tìm 900001 | Chỉ hai giao dịch nhập và xuất 1 sản phẩm đã chạy trước buổi demo. Tồn kho lúc kiểm tra là 5 → 6 → 5. |

Cuộn xuống **Stock transaction** → Warehouse ID **1**, Variant ID **900001**, Quantity **1** → mở Type để minh họa **Stock in** và **Stock out**. **Dừng trước Save transaction:** dữ liệu gửi từ form hiện không đúng định dạng. Số Current inventory rows là số dòng, không phải số sản phẩm tồn.

## 3. Sales — tạo đơn và xem thanh toán COD (3 phút)

1. **B:** [Shop](http://localhost:5173/shop) → tìm **Vivo Y52T** hoặc sản phẩm còn hàng → **Add to cart** → biểu tượng giỏ hàng → [Cart](http://localhost:5173/cart). Kiểm tra số lượng và tổng tiền.
2. **Checkout** → kiểm tra Shipping information → Payment method → **Cash on delivery (mock)**. Nếu thiếu thông tin, hoàn thiện Profile trước.
3. Muốn tạo đơn mới, bấm **Place order** một lần và ghi mã đơn. Nếu chỉ diễn tập, dừng ở đây. Đơn mới có thể đang giữ hàng hoặc chờ thu COD; không coi việc đặt hàng là đã thanh toán.
4. **A:** [Admin](http://localhost:5173/admin) → **Orders** → tìm mã đơn → đối chiếu khách và tổng tiền. Chọn **Payments** → đối chiếu theo **Order ID**, không nhầm với Payment ID. Đơn mẫu **27** có Payment ID **22**.
5. **B:** Profile → **Orders** → [Order #27](http://localhost:5173/orders/27). Chỉ vào **5.127.000 ₫**, **COD**, **SUCCESS**, rồi Status history: RESERVING → CONFIRMED → PROCESSING → COMPLETED. Đây là đơn đã thu tiền từ trước, không phải đơn vừa tạo.

**Câu chuyển:** “Sau khi bán hàng, hệ thống quản lý từng thiết bị bằng serial để tra cứu bảo hành và tiếp nhận sửa chữa.”

## 4. Sales — tra cứu thiết bị và bảo hành (2 phút)

**B:** Profile → [Devices & warranties](http://localhost:5173/assets) → Registered devices → sao chép serial vào **Serial number** → **Check warranty**.

| Serial | Kết quả mẫu |
|---|---|
| HM123-900019 | Device #8, ACTIVE đến 17/10/2027 |
| HM123-900018 | Device #7, EXPIRED từ 17/10/2026 |

Chọn thiết bị thứ hai để dẫn sang sửa chữa có phí. Hai thiết bị này đã được đăng ký từ trước, không thuộc đơn vừa đặt.

## 5. Repair — tiếp nhận, báo giá, xác nhận và bàn giao (4 phút)

**B:** Profile → [Repair](http://localhost:5173/repair).

1. **Tiếp nhận:** trong Create a request, chọn Registered device **HM123-900018**, nhập Condition “Pin tụt nhanh”, Description “Máy sập nguồn sau 30 phút sử dụng”. Bấm **Submit request** một lần nếu muốn tạo phiếu mới. Kiểm tra thông báo và tìm phiếu mới trong Repair history. Không nhầm mã Request với mã Repair.
2. **Đang chẩn đoán:** chọn **Request #9004 · Repair #7004** → chỉ trạng thái DIAGNOSING. Đây là ví dụ riêng, không phải phiếu vừa gửi.
3. **Báo giá:** chọn **Request #9005 · Repair #7005**. Kiểm tra tiêu đề chi tiết đúng **Repair #7005**. Chỉ vào Classification **REPAIR**, Diagnosis **Replace battery**, Quoted cost **350.000 ₫**.
4. **Xác nhận:** trong Status history, chỉ WAITING_FOR_CUSTOMER_APPROVAL → REPAIRING. Giải thích khách đã đồng ý. Phiếu đã kết thúc không còn nút duyệt; muốn bấm duyệt trực tiếp cần phiếu đang chờ báo giá được khách xác nhận.
5. **Bàn giao:** chỉ Result **Battery replaced**, trạng thái COMPLETED rồi RETURNED và ghi chú **Handed over**. Phân biệt hoàn tất kỹ thuật với trả máy cho khách.

**Lưu ý:** web khách hàng không thể tự nhập chẩn đoán, báo giá, hoàn thành hay bàn giao thay kỹ thuật viên. Hãy dùng lịch sử 7005 để trình bày sáu mốc, không chờ phiếu mới tự chuyển trạng thái.

## Phương án rút gọn nếu chỉ còn 5 phút

Admin → 6 bảng dữ liệu → Products và Inventory → đổi sang cửa sổ khách → Order #27 → Check warranty với HM123-900018 → Repair #7005 → Handed over.

**Phạm vi đã kiểm tra trực tiếp trên web:** đăng nhập hai tài khoản, Logout, tải Admin và Orders, mở Edit Order, xem Products và form kho, Shop, lịch sử đơn khách, chi tiết đơn 27, tra serial hết hạn và chọn phiếu 7005. Chưa chạy trọn chuỗi ghi dữ liệu mới bằng giao diện trong lần kiểm tra này.
