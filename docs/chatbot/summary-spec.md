# Repair Assistant Agent – Summary spec

Ghi chú ngắn dùng cho báo cáo. Chi tiết cho lập trình nằm ở `detailed-spec.md` và `pod-orchestrator-spec.md`.

## 1. Mục tiêu

| Mục tiêu | Nội dung | Kỹ thuật |
|---|---|---|
| **MVP** | Chatbot hỏi đáp về dịch vụ sửa chữa, quy trình, trạng thái, mã lỗi | System prompt, RAG |
| **Goal** | Chatbot thực hiện 9 use case của Repair Service thay người dùng, với đúng quyền của người đăng nhập | ReAct loop (LangGraph.js) gọi REST API |
| **Goal dự phòng** | AI bên ngoài (ChatGPT, Claude, Gemini) thao tác thay người dùng qua MCP server và skill | MCP server, OAuth, skill |

Goal dự phòng có ưu tiên thấp, chỉ thành chính khi Goal không đạt, và chạy song song với Goal được.

## 2. Kiến trúc

- **Frontend (Vite + React):** chứa phần lớn logic chatbot, đóng gói thành module độc lập.
- **Assistant Gateway (Node/TypeScript, Docker):** giữ system prompt và tài liệu RAG, xác minh JWT, chuyển tiếp tới model, ghi log hội thoại để fine-tune.
- **Model:** đích đến là máy chủ GPU riêng. Tạm thời chạy Ollama trên GPU thuê ngoài theo một trong hai phương án; Gateway chỉ thấy một URL và một API key nên đổi phương án không ảnh hưởng phần còn lại.
  - **Phương án chính, `podctl` (Rust):** một AI server đứng trước các pod chạy luân phiên trên Colab, Kaggle và Modal (mỗi bên một tài khoản). Nó tự dựng pod, thay pod không gián đoạn trước khi hết phiên, giữ kín API key của từng pod, theo dõi hạn mức và cảnh báo dev khi sắp cạn. Chi tiết ở `pod-orchestrator-spec.md`.
  - **Phương án thay thế, chỉ Modal:** dùng khi `podctl` không khả thi. Một ứng dụng Modal chạy Ollama, có URL ổn định, tự tắt khi nhàn rỗi. Không cần tunnel hay thay pod; đổi lại chỉ còn tín dụng của Modal.
- **Nghiệp vụ:** trình duyệt gọi thẳng REST API hiện có bằng token của người dùng. Server Python là lựa chọn cuối cùng.

## 3. Frontend

- **Trang riêng:** chatbot chạy ở một trang độc lập vì chưa đưa được vào frontend gốc. Trang là file tĩnh nên **không cần endpoint backend để truy cập**; chỉ cần form đăng nhập riêng gọi API đăng nhập sẵn có.
- **Interface:** hợp đồng TypeScript cố định giữa app chủ, lõi chatbot và giao diện. Sau này gắn vào frontend gốc chỉ cần viết lại phần kết nối với app, không sửa lõi và giao diện.

| Interface | Vai trò |
|---|---|
| `AssistantHost` | App cấp cho module: token, người dùng, địa chỉ API |
| `AssistantController` | Module cấp cho giao diện: trạng thái và các lệnh gửi, dừng, xác nhận, huỷ |
| `McpInstallInfo`, `McpConnection` | Thông tin cài đặt MCP và danh sách ứng dụng AI đã kết nối |

## 4. MVP

- Trả lời dựa trên tài liệu; không đọc, không ghi dữ liệu thật. Tài liệu chính sách và hướng dẫn web để trống, bổ sung sau.
- **Frontend:** trang chat gồm danh sách tin nhắn, ô nhập, gợi ý nhanh, nút đánh giá, thông báo thu thập dữ liệu.

## 5. Goal

- 9 tool ứng với 9 use case, chia theo vai trò Technician và Customer.
- Mọi thao tác ghi phải được người dùng bấm xác nhận. Định danh do mã nguồn điền, model không điền.
- **Điều kiện tiên quyết:** Repair Service phải lấy danh tính từ header tin cậy của API Gateway, không tin định danh do client gửi.
- **Frontend:** thêm thẻ xác nhận ngay trong luồng chat, có trường sửa được và trạng thái trước → sau.

## 6. Goal dự phòng

- MCP server cung cấp cùng 9 tool, gọi cùng REST API. Skill là gói hướng dẫn quy trình cho từng nền tảng AI.
- **Xác thực:** OAuth 2.1 theo chuẩn MCP. Người dùng đăng nhập bằng tài khoản của chính mình; MCP server cấp token riêng cho AI bên ngoài, không dùng tài khoản chung và không trao token gốc của hệ thống.
- **Phân quyền:** bốn lớp.
  1. Quyền của AI bằng quyền của người đã cấp phép.
  2. Phạm vi do người dùng chọn: chỉ xem, hoặc xem và thao tác.
  3. Danh sách tool lọc theo vai trò.
  4. Repair Service kiểm tra lại ở server (cùng điều kiện tiên quyết với Goal, ở đây là bắt buộc).
- **Thao tác không hoàn tác được** (ví dụ khách đồng ý báo giá): xác nhận lại trên trang web của ta.
- **Frontend:** dải thông báo "Có MCP server – Nhấp để cài đặt", bảng hướng dẫn theo nền tảng, trang đồng ý cấp quyền, trang quản lý và thu hồi kết nối.
- **Đánh đổi:** dữ liệu đi qua nền tảng bên ngoài; không thu được log để fine-tune.

## 7. Thứ tự thực hiện

1. Chốt interface, dựng trang riêng với dữ liệu giả.
2. MVP.
3. Goal: tool đọc trước, tool ghi sau khi sửa phân quyền ở Repair Service.
4. Goal dự phòng: khi Goal không đạt, hoặc làm song song nếu còn thời gian.
