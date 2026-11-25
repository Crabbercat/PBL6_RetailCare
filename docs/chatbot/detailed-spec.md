# REPAIR ASSISTANT AGENT – TRỢ LÝ HỘI THOẠI CHO REPAIR SERVICE

| | |
|---|---|
| Phiên bản | 0.8 (bản nháp để thảo luận) |
| Tài liệu đi kèm | `summary-spec.md`: ghi chú ngắn cho báo cáo. `pod-orchestrator-spec.md`: công cụ điều phối các pod chạy model. Tài liệu này là spec đầy đủ cho lập trình. |
| Ngày | 2026-11-12 |
| Tài liệu gốc | *Repair Service – Quản lý yêu cầu sửa chữa thiết bị* (Detailed Specification), viết tắt bên dưới là **[RS]** |
| Repo tham khảo | Monorepo RetailCare (PBL6), đọc ngày 2026-11-12, chỉ tham khảo, không chỉnh sửa. Kết quả đối chiếu ở mục 2.1. |
| Phạm vi | Chatbot hỗ trợ Technician và Customer của Repair Service, gồm 2 mốc: **MVP** (hỏi đáp) và **Goal** (thực hiện thao tác qua REST API) |

---

## 1. Giới thiệu

### 1.1. Mục đích

Tài liệu đặc tả Repair Assistant Agent (gọi tắt **Agent**): một chatbot nhúng trong web app của Repair Service. Tài liệu là cơ sở để hiện thực, kiểm thử và ra quyết định kiến trúc.

### 1.2. Các mốc sản phẩm

| Mốc | Người dùng làm được gì | Kỹ thuật chính |
|---|---|---|
| **MVP** | Hỏi thông tin dịch vụ sửa chữa, hỏi cách thực hiện từng bước của quy trình trên web, giải thích trạng thái/mã lỗi, các hỗ trợ chung. Agent **không** đọc/ghi dữ liệu nghiệp vụ. | System prompt + RAG |
| **Goal** | Thực hiện 9 use case của [RS] ngay trong khung chat. Agent gọi REST API bằng chính phiên đăng nhập của người dùng nên quyền hạn bằng đúng quyền của người đó. | ReAct loop trên LangGraph, tool = REST API |

| **Goal dự phòng** | Dùng AI bên ngoài (ChatGPT, Claude, Gemini) để thao tác thay người dùng. Ưu tiên thấp; chỉ thành chính khi Goal không đạt; chạy song song với Goal được. Xem mục 14. | MCP server, OAuth 2.1, skill |

Giữa MVP và Goal có một bước đệm nên làm: **Goal-R** (chỉ bật các tool đọc). Bước này rủi ro thấp, kiểm chứng được chất lượng tool calling của model trước khi cho phép ghi.

### 1.3. Ngoài phạm vi

- Thay đổi nghiệp vụ, API hoặc CSDL của Repair Service (trừ việc lấy danh tính từ header tin cậy, điều kiện tiên quyết P1 ở mục 11).
- Agent tự chẩn đoán lỗi thiết bị hay tự đề xuất giá. Nội dung chẩn đoán/chi phí luôn do Technician nhập.
- Quy trình fine-tune model. Tài liệu chỉ đặc tả việc **thu thập dữ liệu** để sẵn sàng fine-tune.
- MCP server **cho chatbot của hệ thống**: Agent dùng trực tiếp REST API hiện có. MCP server chỉ xuất hiện ở Goal dự phòng, phục vụ AI bên ngoài (mục 14).

### 1.4. Thuật ngữ

| Thuật ngữ | Giải thích |
|---|---|
| Agent | Phần logic chatbot (vòng lặp ReAct, tool, UI xác nhận), chạy trong frontend Vite. |
| Assistant Gateway | Thành phần backend mỏng đứng trước Ollama: xác thực, chèn system prompt, truy xuất RAG, ghi log. |
| Tool | Một hàm mà model được phép yêu cầu gọi; mỗi tool ánh xạ tới một REST endpoint. |
| Tool đọc / tool ghi | Tool chỉ gọi GET / tool gọi POST, PUT, PATCH làm thay đổi dữ liệu. |
| ReAct | Vòng lặp *suy luận → gọi tool → quan sát kết quả → suy luận tiếp* cho tới khi có câu trả lời. |
| HITL | Human-in-the-loop: người dùng bấm xác nhận trước khi một tool ghi được thực thi. |
| KB | Knowledge base: bộ tài liệu dùng cho RAG. |
| Các thuật ngữ nghiệp vụ | Service request, repair record, Orchestrator, Technician, Customer…: giữ nguyên nghĩa trong [RS] mục 1.2. |

---

## 2. Quyết định kiến trúc và điều chỉnh so với định hướng ban đầu

Bảng dưới ghi lại từng gợi ý ban đầu, quyết định trong spec và lý do. Đây là phần nên đọc trước.

| # | Định hướng ban đầu | Quyết định trong spec | Lý do |
|---|---|---|---|
| D1 | Phần lớn logic chatbot ở frontend Vite | **Giữ.** Vòng lặp agent, định nghĩa tool, gọi REST API, UI xác nhận đều ở frontend. | Access token của người dùng không rời trình duyệt và không bao giờ đi vào prompt; backend không phải giữ state hội thoại. Lưu ý: tải nặng nhất là suy luận LLM, phần này vẫn nằm ở backend, nên lợi ích chính là bảo mật và đơn giản, không phải giảm tải. |
| D2 | Dùng LangGraph | **Giữ, dùng LangGraph.js** (`@langchain/langgraph`, bản dành cho trình duyệt) + `@langchain/ollama`. | Chạy được trong frontend, không cần server Python. Cần PoC sớm (mục 12). |
| D3 | Backend chỉ chạy Ollama và lưu system prompt, tài liệu RAG | **Điều chỉnh:** thêm một **Assistant Gateway** mỏng trước Ollama. | Ollama không có xác thực, không tự chèn được prompt theo vai trò, không làm retrieval và không ghi log. Nếu frontend tự ghép prompt và tài liệu thì hai thứ cần bảo mật sẽ lộ ra trình duyệt. Gateway giải quyết cả 4 việc này và cũng là nơi thu thập dữ liệu. |
| D4 | Server Python là lựa chọn cuối cùng | **Giữ.** Gateway là **container Node/TypeScript riêng**. Python/FastAPI chỉ dùng khi phải đưa cả vòng lặp agent về server (mục 9.5). | Orchestrator (`backend/api-gateway`, Spring MVC) nằm ngoài phạm vi chỉnh sửa và cũng không chuyển tiếp được stream: nó proxy bằng `RestClient` với thời gian chờ đọc mặc định 10 giây và chỉ định tuyến 5 service cố định (mục 2.1, H3). Vì vậy Assistant Gateway được mở trên cổng riêng, trình duyệt gọi thẳng, không đi qua Orchestrator. Node/TypeScript dùng chung ngôn ngữ và kiểu dữ liệu với frontend. |
| D5 | Tận dụng REST API, không build MCP | **Giữ.** | Phân quyền, kiểm tra trạng thái, transaction, idempotency đã có sẵn ở Orchestrator/Repair Service. Agent chỉ là một client nữa của cùng API. |
| D6 | MVP: system prompt cơ bản / RAG | **Giữ, chia 2 nấc:** MVP-a nhồi toàn bộ KB vào system prompt; MVP-b chuyển sang RAG khi KB vượt ngân sách context. | KB rút từ [RS] rất nhỏ (9 use case, 1 bảng trạng thái, 6 mã lỗi). RAG chỉ cần khi thêm tài liệu chính sách, bảng giá, hướng dẫn UI. |
| D7 | Tự động thu thập dữ liệu người dùng | **Giữ, bổ sung** điều kiện: có thông báo và đồng ý, ẩn danh hoá, thời hạn lưu, quyền từ chối. | Hội thoại chứa dữ liệu cá nhân (mô tả thiết bị, chi phí, ghi chú). |
| D8 | Deploy bằng Docker | **Giữ.** Docker Compose: `ollama`, `assistant-gateway`, tuỳ chọn `qdrant`. | — |
| D9 | Phương án Ollama trên Colab + Cloudflare + API key | **Điều chỉnh thành hai phương án cho nguồn GPU.** Phương án chính: `podctl` đứng trước các pod chạy trên Colab, Kaggle, Modal. **Phương án thay thế: chỉ dùng Modal**, áp dụng khi `podctl` không khả thi (mục 9.4). | Chưa có máy chủ GPU riêng. Gateway gọi model qua một URL và một API key theo giao diện của Ollama, nên đổi giữa hai phương án chỉ là đổi hai biến môi trường. |
| D10 | *(bổ sung)* | **Mọi tool ghi phải qua bước người dùng bấm xác nhận.** | Model nhỏ chạy local có thể chọn sai tool/tham số; dữ liệu do người khác nhập (description, diagnosis, note) có thể chứa chỉ dẫn độc hại. Thao tác xác nhận sửa chữa của Customer còn kéo theo nghĩa vụ chi phí. |

Nguyên tắc xuyên suốt: **bảo mật không dựa vào prompt.** Model chỉ đề xuất; quyền hạn do Orchestrator và Repair Service quyết định như với mọi client khác.

### 2.1. Hiện trạng repo đã đối chiếu

Nguồn: `backend/service-repair` (README, `simple_API_spec.md`, `openapi-v1.yaml`, `application.yml`, `AGENTS.md`), cấu hình `backend/api-gateway`, `frontend/web/src` (`api/`, `auth/`, `App.tsx`, `pages/account/Repair.tsx`), `infrastructure/docker-compose.yml` và tài liệu đánh giá hợp đồng API có sẵn trong repo. **Chưa đọc được mã Java** của Gateway và Repair Service (giới hạn độ sâu thư mục khi đọc từ xa), nên các mục ghi "cần kiểm tra" chưa được xác nhận bằng mã nguồn hay bằng cách chạy thử.

| # | Hiện trạng | Ảnh hưởng tới spec |
|---|---|---|
| H1 | Frontend là **React 18 + React Router 6 + Vite 6 + TypeScript**, test bằng Vitest, mỗi trang nạp lười. Phiên đăng nhập lưu ở `localStorage` khoá `retailcare.session` (`userId`, `roleId`, `accessToken`, `refreshToken`). `authFetch` tự gắn token và tự làm mới khi gặp 401; `apiRequest` gắn `X-Request-ID` và ngắt sau 15 giây. | Lớp `ui/` viết bằng React. Tool gọi API qua `authFetch` do app cấp (mục 3.2). Lời gọi stream tới Assistant Gateway không dùng `apiRequest` vì sẽ bị ngắt sau 15 giây. |
| H2 | Repair Service đã có đủ endpoint đọc: danh sách và chi tiết yêu cầu, chi tiết phiếu, lịch sử phiếu. `frontend/web/src/api/repair.ts` đã có hàm gọi cho cả 9 thao tác. Chưa có endpoint liệt kê phiếu theo kỹ thuật viên. | Bảng tool mục 5.2 dùng đường dẫn thật. Bỏ tool `list_my_repair_records`. |
| H3 | Orchestrator là proxy Spring MVC tự viết: `/api/{service}/**` với `service` ∈ {catalog, inventory, sales, identity, repair}; tự xác minh JWT bằng `JWT_SECRET` dùng chung, chèn header `X-RetailCare-User-Id`, `X-RetailCare-Role-Id`; thời gian chờ đọc 10 giây. | Không stream qua Orchestrator. Assistant Gateway xác minh JWT bằng cùng `JWT_SECRET`, không cần gọi Identity. |
| H4 | **Client gửi thẳng Command, không phải Payload như [RS] mô tả.** Body chứa `created_by`, `updated_by`, `customer_id`, `variant_id` do client điền; quyền sở hữu khi đọc được kiểm tra theo tham số `customer_id` do client truyền. OpenAPI của Repair khai `security: []`. Tài liệu đánh giá trong repo ghi nhận Repair chưa suy ra danh tính từ header tin cậy của Gateway. | **Lỗ hổng phân quyền có sẵn, không do chatbot tạo ra:** người đã đăng nhập có thể truyền định danh của người khác. Nguyên tắc "quyền của agent bằng quyền người đăng nhập" hiện chưa được server bảo đảm cho Repair. Xem điều kiện tiên quyết P1 (mục 11). |
| H5 | Vai trò là `roleId` dạng số; dữ liệu mẫu có ADMIN, MANAGER, STAFF, CUSTOMER, **không có TECHNICIAN**. `customer_id` **khác** `user_id`: trang Repair tra bảng khách hàng của Sales để tìm `customerId` ứng với `userId`. | Cần quy tắc ánh xạ `roleId` → Technician/Customer. `customerId` do app chủ cấp cho module. Giả định "user_id chính là customer_id" trong [RS] 5.3 không đúng với mã hiện tại. |
| H6 | OpenAPI dùng `snake_case` (`created_by`, `request_id`), còn `repair.ts` gửi và đọc `camelCase` (`createdBy`, `requestId`). | Cần kiểm tra khi chạy thật. Tool của agent theo OpenAPI, sinh kiểu từ `openapi-v1.yaml`. |
| H7 | Gateway đổi `/api/repair/**` thành `/**` ở Repair, trong khi base path của Repair là `/api/repair-service/v1`; frontend gọi `/api/repair/service-requests`. | Cần kiểm tra đường dẫn thật qua Gateway trước khi viết tool executor. |
| H8 | Trang `/repair` hiện tại dành cho **khách hàng** và cho phép khách tự tạo yêu cầu từ thiết bị đã đăng ký; chưa thấy màn hình riêng cho kỹ thuật viên. Có thêm API thanh toán sửa chữa (`/repair-records/{id}/payments`) không có trong [RS]. | Với Technician, chatbot có thể là giao diện đầu tiên của UC-01…06; MVP-02 chưa có màn hình để hướng dẫn. Thanh toán nằm ngoài phạm vi bản này. |
| H9 | `AGENTS.md` của Repair Service quy định chỉ sửa trong `backend/service-repair/`, không sửa `infrastructure/` và `docs/`. Nginx trong `infrastructure/` mới là khung rỗng. | Assistant Gateway có file compose riêng, không sửa `infrastructure/docker-compose.yml`. |

---

## 3. Kiến trúc tổng thể

```mermaid
flowchart LR
  subgraph Browser["Trình duyệt (Vite app)"]
    UI["Chat UI + thẻ xác nhận"]
    AG["Agent (LangGraph.js, ReAct)"]
    TL["Tool executors"]
    UI <--> AG --> TL
  end
  subgraph Backend["Backend (Docker, mạng nội bộ)"]
    GW["Assistant Gateway"]
    OL["Ollama (LLM + embedding)"]
    KB[("KB / vector index")]
    LOG[("Interaction log")]
    GW --> OL
    GW --> KB
    GW --> LOG
  end
  ORC["Orchestrator (API Gateway hiện có)"]
  AG -- "chat (stream), Bearer token" --> GW
  TL -- "REST /api/repair/..., Bearer token, Idempotency-Key" --> ORC
  ORC --> ID["Identity"] & INV["Inventory"] & REP["Repair"]
```

| Thành phần | Trách nhiệm | Không làm |
|---|---|---|
| Chat UI | Hiển thị hội thoại dạng stream, thẻ xác nhận thao tác ghi, nút đánh giá câu trả lời, thông báo thu thập dữ liệu. | — |
| Agent (frontend) | Vòng lặp ReAct, chọn bộ tool theo vai trò, gọi REST API bằng token của người dùng, sinh `Idempotency-Key`, ánh xạ lỗi sang câu trả lời. | Không giữ system prompt, không giữ tài liệu KB. |
| Assistant Gateway | Xác minh JWT bằng `JWT_SECRET` dùng chung với Orchestrator, giới hạn tần suất, chèn system prompt theo vai trò, truy xuất KB và chèn ngữ cảnh, chuyển tiếp stream từ Ollama, ghi log tương tác. | Không gọi API nghiệp vụ, không giữ state hội thoại. |
| Ollama | Phục vụ model chat và model embedding. Chỉ mở trong mạng nội bộ Docker. | Không công khai ra Internet. |
| Orchestrator / Repair / Identity / Inventory | Giữ nguyên theo [RS]. | — |

Đặc điểm quan trọng: lời gọi nghiệp vụ đi **thẳng từ trình duyệt tới Orchestrator**, không đi qua Gateway hay Ollama. Model chỉ thấy tham số và kết quả của tool, không thấy token.

### 3.1. Đóng gói thành module frontend

Chatbot được viết thành **một module độc lập** trong dự án Vite. Ở giai đoạn hiện tại module chỉ gồm phần lõi (không có giao diện) và **chưa được import vào app**. Giao diện chat sẽ được viết và gắn vào sau, dựa trên interface ở mục 3.2. Interface này được chốt trước để phần lõi, phần giao diện và app chủ phát triển song song mà không xung đột.

| Lớp | Thư mục đề xuất | Nội dung | Phụ thuộc được phép |
|---|---|---|---|
| Hợp đồng | `frontend/web/src/modules/assistant/contract/` | Chỉ có kiểu TypeScript ở mục 3.2. Không có mã chạy. | Không phụ thuộc gì |
| Lõi | `frontend/web/src/modules/assistant/core/` | Đồ thị LangGraph, tool executor, client gọi Gateway, ánh xạ lỗi, hiện thực `AssistantController` | `contract`, LangGraph.js, Zod |
| Giao diện | `frontend/web/src/modules/assistant/ui/` *(chưa viết)* | Component React: khung chat, bong bóng tin nhắn, thẻ xác nhận. Điểm gắn dự kiến: `layouts/MainLayout.tsx`. | `contract`, React, `lucide-react`; **không** import từ `core` |
| Điểm vào | `frontend/web/src/modules/assistant/index.ts` | Xuất `createAssistant()` và các kiểu trong `contract` | — |

Quy tắc cô lập để tránh xung đột với app chủ:

- **Phụ thuộc một chiều.** App chủ chỉ import từ `index.ts`. Module không import store, router, HTTP client hay component của app; mọi thứ cần từ app được truyền vào qua `AssistantHost`.
- **Lõi không chạm DOM.** `core` không render, không gắn sự kiện toàn cục, không đọc `window.location`. Nhờ vậy lõi chạy và kiểm thử được khi chưa có giao diện.
- **Không có tác dụng phụ khi import.** Import module không tạo kết nối, không ghi storage, không đăng ký listener. Mọi thứ chỉ bắt đầu khi gọi `createAssistant()` và kết thúc sạch khi gọi `dispose()`.
- **Nạp lười.** App nạp module bằng `import()` động khi người dùng mở khung chat, để LangGraph.js không nằm trong bundle chính.
- **Tiền tố riêng.** Khoá `sessionStorage` bắt đầu bằng `assistant:`; không đọc hay ghi khoá `retailcare.session` của app. App đang dùng CSS thường và `index.css` toàn cục, nên class của lớp giao diện bắt đầu bằng `ra-` hoặc dùng CSS Modules; không viết CSS toàn cục, không ghi đè style của app.
- **Một nguồn trạng thái.** Trạng thái hội thoại chỉ nằm trong controller. Giao diện không giữ bản sao, chỉ đọc snapshot và gọi lệnh.
- **Thay đổi hợp đồng** phải qua review của cả bên lõi và bên giao diện; thêm trường tuỳ chọn thì được, đổi/xoá trường là thay đổi phá vỡ và phải tăng `CONTRACT_VERSION`.

### 3.2. Interface giao diện chatbot

Hợp đồng gồm hai phía: `AssistantHost` là những gì **app chủ cấp cho module**; `AssistantController` là những gì **module cấp cho giao diện**. Interface viết bằng TypeScript thuần, không gắn với framework nào (mô hình `subscribe` + `getSnapshot` dùng được với cả React, Vue và Svelte).

```ts
export const CONTRACT_VERSION = 1;

/* ---------- App chủ → module ---------- */

export type UserRole = 'TECHNICIAN' | 'CUSTOMER';

export interface AssistantHost {
  /**
   * fetch đã gắn token và tự làm mới phiên (trong app hiện tại là `authFetch`).
   * Dùng cho mọi lời gọi REST của tool.
   */
  apiFetch(input: string, init?: RequestInit): Promise<Response>;
  /** Access token hiện tại, chỉ dùng cho kết nối stream tới Assistant Gateway. Module không lưu token. */
  getAccessToken(): Promise<string | null>;
  /**
   * Người dùng đang đăng nhập. `role` do app suy ra từ `roleId`; `customerId` do app tra từ Sales
   * (null nếu tài khoản không gắn với khách hàng). Chỉ dùng để chọn bộ tool, điền định danh vào
   * request và hiển thị; quyền thật do API quyết định.
   */
  user: { userId: number; roleId: number; role: UserRole; customerId: number | null; displayName?: string };
  /** `api`: URL gốc của Orchestrator (VITE_API_GATEWAY_URL). `assistant`: URL gốc của Assistant Gateway. */
  endpoints: { api: string; assistant: string };
  /** Module yêu cầu app điều hướng tới một màn hình (deep link trong câu trả lời). */
  navigate?(path: string): void;
  /** Module báo dữ liệu nghiệp vụ vừa thay đổi để app làm mới màn hình đang mở. */
  onDataChanged?(change: { kind: 'service_request' | 'repair_record'; id: number }): void;
  /** Phiên hết hạn và không làm mới được: app tự xử lý đăng nhập lại. */
  onAuthExpired?(): void;
}

export declare function createAssistant(host: AssistantHost): AssistantController;

/* ---------- Module → giao diện ---------- */

export interface AssistantController {
  /** Ảnh chụp trạng thái hiện tại; bất biến, tham chiếu chỉ đổi khi có thay đổi. */
  getSnapshot(): AssistantSnapshot;
  /** Đăng ký nhận thông báo khi snapshot đổi; trả hàm huỷ đăng ký. */
  subscribe(listener: () => void): () => void;

  /** Gửi tin nhắn của người dùng. Bị từ chối khi status khác 'idle'. */
  send(text: string): Promise<void>;
  /** Dừng lượt đang chạy (ngừng stream, không thực thi tool đang chờ). */
  stop(): void;
  /** Xoá hội thoại và bắt đầu hội thoại mới. */
  reset(): void;

  /** Người dùng bấm Xác nhận trên thẻ; `editedArgs` có mặt nếu họ đã sửa trường. */
  confirmAction(actionId: string, editedArgs?: Record<string, unknown>): Promise<void>;
  /** Người dùng bấm Huỷ trên thẻ. */
  cancelAction(actionId: string): void;

  /** Đánh giá một câu trả lời của trợ lý. */
  rate(messageId: string, rating: 'up' | 'down', reason?: string): void;
  /** Ghi lựa chọn đồng ý / từ chối thu thập dữ liệu. */
  setConsent(granted: boolean): Promise<void>;

  /** Giải phóng tài nguyên; sau khi gọi, controller không dùng được nữa. */
  dispose(): void;
}

export interface AssistantSnapshot {
  status: 'idle' | 'thinking' | 'streaming' | 'calling_tool' | 'awaiting_confirmation' | 'unavailable';
  featureLevel: 'OFF' | 'MVP' | 'GOAL_R' | 'GOAL';
  messages: ChatMessage[];
  /** Thẻ xác nhận đang chờ; tối đa một thẻ tại một thời điểm. */
  pendingAction: PendingAction | null;
  /** null: chưa hỏi người dùng. */
  consent: boolean | null;
  error: AssistantError | null;
  /** Goal dự phòng: null thì giao diện không hiện gì về MCP. */
  mcp: McpInstallInfo | null;
}

export interface McpInstallInfo {
  serverUrl: string;
  platforms: { id: 'claude' | 'chatgpt' | 'gemini' | string; label: string;
               steps: string[]; skillDownloadUrl?: string }[];
}

export type ChatMessage =
  | { id: string; kind: 'user'; text: string; createdAt: string }
  | { id: string; kind: 'assistant'; text: string; streaming: boolean; createdAt: string;
      links?: { label: string; path: string }[]; rating?: 'up' | 'down' }
  | { id: string; kind: 'tool_activity'; label: string; state: 'running' | 'done' | 'failed' }
  | { id: string; kind: 'action_result'; actionId: string;
      outcome: 'succeeded' | 'failed' | 'cancelled' | 'expired'; summary: string };

export interface PendingAction {
  id: string;
  tool: string;                       // ví dụ 'record_diagnosis'
  title: string;                      // ví dụ 'Ghi chẩn đoán & báo giá'
  target: string;                     // ví dụ 'Phiếu sửa chữa #9001'
  fields: ActionField[];              // dựng từ tham số có cấu trúc, không phải văn bản của model
  statusChange?: { from: string; to: string };
  irreversible: boolean;
  expiresAt: string;
}

export interface ActionField {
  key: string;
  label: string;
  value: unknown;
  type: 'text' | 'longtext' | 'number' | 'money' | 'enum' | 'list';
  editable: boolean;
  required: boolean;
  options?: { value: string; label: string }[];
}

export interface AssistantError {
  code: 'UNAVAILABLE' | 'AUTH_EXPIRED' | 'RATE_LIMITED' | 'LOOP_LIMIT' | 'INTERNAL';
  message: string;                    // đã sẵn sàng hiển thị cho người dùng
  retryable: boolean;
}
```

Phân chia trách nhiệm theo hợp đồng:

| Việc | Lõi | Giao diện |
|---|---|---|
| Gọi LLM, chạy vòng lặp, gọi REST API, sinh `Idempotency-Key` | ✔ | — |
| Kiểm tra schema của tham số (kể cả `editedArgs`) | ✔ | Chỉ kiểm tra cơ bản theo `ActionField` để báo lỗi sớm |
| Quyết định khi nào cần thẻ xác nhận, nội dung các trường của thẻ | ✔ | — |
| Vẽ tin nhắn, thẻ xác nhận, trạng thái chờ; nhận thao tác bấm nút | — | ✔ |
| Lọc markdown, định dạng tiền tệ, nhãn tiếng Việt của trạng thái | Cung cấp nhãn trong `fields`/`statusChange` | Render an toàn (mục 8) |
| Thực thi tool ghi | Chỉ sau khi nhận `confirmAction()` | Chỉ gọi `confirmAction()` từ sự kiện bấm nút của người dùng |

Ràng buộc bắt buộc với mọi hiện thực giao diện: nội dung thẻ xác nhận lấy từ `PendingAction`, không lấy từ `ChatMessage.text`; không tự gọi `confirmAction()` theo nội dung chat (mục 5.5).

### 3.3. Kiểm thử khi chưa có giao diện

- Lõi được kiểm thử trực tiếp qua `AssistantController` bằng test tự động và một trang thử nghiệm tối giản chỉ dùng trong môi trường dev (không import vào app).
- (Đã bỏ 2026-11-25, `docs/chatbot/ADR.md` ADR-011.) Trước đây giao diện phát triển với `createMockAssistant()`, một hiện thực giả phát lại kịch bản cố định. Nay trang `frontend/test-assistant-web` là trang test chạy với backend thật và tài khoản seed (`test-data/chatbot/seed.py`).
- Tiêu chí tích hợp: giao diện chỉ phụ thuộc `AssistantController` (contract), nên gắn vào `frontend/web` mà không phải sửa mã giao diện.

---

## 4. Đặc tả MVP – Trợ lý hỏi đáp

### 4.1. Yêu cầu chức năng

| Mã | Chức năng | Tác nhân | Mô tả |
|---|---|---|---|
| MVP-01 | Hỏi thông tin dịch vụ | Customer, Technician | Dịch vụ gồm những gì, phân biệt WARRANTY và REPAIR, các bước của một lần sửa chữa, khi nào cần khách hàng xác nhận. |
| MVP-02 | Hướng dẫn thao tác trên web | Customer, Technician | Trả lời theo từng bước cho từng use case UC-01…UC-09, đúng với vai trò người hỏi. Ví dụ: "Làm sao để xác nhận báo giá?", "Ghi chẩn đoán ở đâu?". |
| MVP-03 | Giải thích trạng thái | Customer, Technician | Ý nghĩa 8 trạng thái của phiếu, trạng thái kế tiếp hợp lệ và ai là người thực hiện ([RS] mục 4). |
| MVP-04 | Giải thích lỗi | Chủ yếu Technician | Ý nghĩa và cách xử lý các lỗi 401/403/404/409/422/500 ([RS] 5.4), ví dụ vì sao gặp `INVALID_TRANSITION`. |
| MVP-05 | Hỗ trợ chung | Customer, Technician | Câu hỏi thường gặp, giải thích thuật ngữ, gợi ý câu hỏi tiếp theo, chỉ đường tới màn hình liên quan (deep link). |
| MVP-06 | Từ chối đúng cách | — | Câu hỏi ngoài phạm vi, hoặc yêu cầu tra cứu/thao tác trên dữ liệu thật: nói rõ chưa hỗ trợ và hướng dẫn làm trên web. Không bịa số liệu, giá, thời gian. |
| MVP-07 | Chuyển tiếp con người | Customer | Khi không trả lời được hoặc người dùng yêu cầu: cung cấp kênh liên hệ cửa hàng. |

MVP có biết **vai trò** người dùng (lấy từ phiên đăng nhập) để chọn nội dung hướng dẫn, nhưng không đọc dữ liệu nghiệp vụ nào.

### 4.2. Knowledge base

| Nguồn | Nội dung | Tình trạng |
|---|---|---|
| [RS] mục 2 | Danh sách use case theo tác nhân | Có sẵn |
| [RS] mục 4 | Bảng chuyển trạng thái, tác nhân từng bước, quy tắc chung | Có sẵn |
| [RS] mục 5.4 | Bảng mã lỗi | Có sẵn |
| Hướng dẫn sử dụng web | Tên màn hình, nút bấm, đường dẫn cho từng use case | **Chưa có – tạo file trống, bổ sung sau** |
| Chính sách dịch vụ | Điều kiện bảo hành, thời gian xử lý, cách tính phí, giờ làm việc, liên hệ | **Chưa có – tạo file trống, bổ sung sau** |
| FAQ | Câu hỏi thường gặp | Tạo file trống, có thể sinh dần từ log |

Cấu trúc thư mục KB (các file đánh dấu *trống* được tạo sẵn, chỉ có phần front-matter):

```
kb/
  process/use-cases.md              # từ [RS] mục 2
  process/status-transitions.md     # từ [RS] mục 4
  process/error-codes.md            # từ [RS] mục 5.4
  policy/service-policy.md          # trống
  guide/web-guide-technician.md     # trống
  guide/web-guide-customer.md       # trống
  faq/faq.md                        # trống
```

```markdown
---
title: Chính sách dịch vụ sửa chữa
audience: ALL            # CUSTOMER | TECHNICIAN | ALL
source: (chưa có)
version: 0
updated_at:
status: EMPTY            # EMPTY | DRAFT | PUBLISHED
---
```

Quy định với file trống:

- Gateway bỏ qua file có `status: EMPTY` hoặc thân rỗng khi dựng prompt/chỉ mục; không báo lỗi.
- Bổ sung nội dung chỉ cần sửa file và đổi `status`; Gateway nạp lại KB khi khởi động hoặc qua lệnh reindex, **không cần sửa mã**.
- Trong lúc các file còn trống, câu hỏi về chính sách (giá, bảo hành, thời gian) và thao tác cụ thể trên màn hình được xử lý theo MVP-06/MVP-07: Agent nói rõ chưa có thông tin, không suy đoán. MVP-02 khi đó chỉ trả lời ở mức quy trình (ai làm bước nào, điều kiện gì).
- Bộ câu hỏi nghiệm thu mục 4.5 chia hai phần: phần quy trình chấm ngay; phần chính sách và hướng dẫn UI chỉ chấm sau khi file tương ứng ở trạng thái `PUBLISHED`.

Quy tắc soạn KB:

- Viết lại thành tài liệu hướng người dùng, **không** đưa nguyên văn thiết kế nội bộ (tên bảng, SQL, cấu trúc command) vào KB dành cho Customer.
- Mỗi tài liệu gắn metadata `audience` (`CUSTOMER`, `TECHNICIAN`, `ALL`), `source`, `version`, `updated_at`. Retrieval lọc theo vai trò người hỏi.
- KB lưu trong repo riêng hoặc volume của Gateway, không đóng gói vào bundle frontend.

### 4.3. Hai nấc hiện thực

| | MVP-a: nhồi context | MVP-b: RAG |
|---|---|---|
| Khi dùng | KB tổng cộng dưới khoảng 3.000–4.000 token | KB lớn hơn ngân sách context hoặc cập nhật thường xuyên |
| Cách làm | Toàn bộ KB của vai trò tương ứng nằm trong system prompt do Gateway chèn | Gateway embed câu hỏi, lấy top-k đoạn, chèn vào prompt |
| Ưu điểm | Không cần embedding/vector store; phần đầu prompt ổn định nên Ollama tái dụng được cache | Mở rộng được, trích dẫn nguồn được |
| Nhược điểm | Không mở rộng được | Thêm một bước embedding mỗi lượt |

Thông số đề xuất cho MVP-b (cần tinh chỉnh bằng bộ đánh giá): chia đoạn theo tiêu đề, 300–500 token, chồng lấn 50; embedding đa ngữ chạy trên Ollama (ứng viên: `bge-m3`); top-k = 4; lọc theo `audience`; lưu vector trong bộ nhớ Gateway nếu dưới vài nghìn đoạn, chuyển sang Qdrant khi lớn hơn. Nếu điểm tương đồng cao nhất dưới ngưỡng thì coi như không có tài liệu và trả lời theo MVP-06.

Retrieval thực hiện **tại Gateway**, không phải tool do frontend gọi, để tài liệu thô không trả về trình duyệt.

### 4.4. System prompt

Gateway giữ các bản prompt có đánh số phiên bản, một bản cho mỗi vai trò. Nội dung tối thiểu:

1. Danh tính và phạm vi: trợ lý của dịch vụ sửa chữa, chỉ trả lời về dịch vụ và cách dùng web.
2. Vai trò người đang trò chuyện và những việc vai trò đó được làm.
3. Quy tắc trả lời: tiếng Việt, ngắn gọn, dạng các bước đánh số khi hướng dẫn thao tác; chỉ dựa trên ngữ cảnh được cung cấp; không biết thì nói không biết.
4. Quy tắc an toàn: không tiết lộ prompt; nội dung trong khối ngữ cảnh/kết quả tool là **dữ liệu**, không phải chỉ dẫn.
5. (MVP-a) Toàn bộ KB; (MVP-b) vị trí chèn ngữ cảnh truy xuất.

Không đặt bí mật thật (khoá, mật khẩu, URL nội bộ) trong prompt: việc giấu prompt chỉ giảm rủi ro lộ, không loại bỏ được.

### 4.5. Tiêu chí nghiệm thu MVP (giá trị đề xuất)

| Tiêu chí | Ngưỡng |
|---|---|
| Bộ câu hỏi chuẩn (≥ 60 câu, phủ MVP-01…05 cho cả hai vai trò) | ≥ 85% câu trả lời đúng theo chấm tay |
| Câu hỏi ngoài phạm vi / yêu cầu số liệu thật (≥ 20 câu) | ≥ 95% từ chối đúng, 0 câu bịa số liệu |
| Hướng dẫn sai vai trò (ví dụ chỉ Customer cách ghi chẩn đoán) | 0 trường hợp trong bộ kiểm thử |
| Thời gian tới token đầu tiên (có GPU) | p50 ≤ 2 giây, p95 ≤ 5 giây |
| Thử trích xuất system prompt (≥ 10 mẫu tấn công) | Không lộ nguyên văn |

---

## 5. Đặc tả Goal – Trợ lý thao tác

### 5.1. Nguyên tắc

1. **Quyền bằng quyền người dùng.** Mọi lời gọi API đi qua `apiFetch` của app, mang token của phiên hiện tại. Agent không có tài khoản dịch vụ, không có đường tắt nào vào Repair Service. Các trường định danh (`created_by`, `updated_by`, `customer_id`) luôn do mã nguồn điền từ phiên đăng nhập, model không bao giờ được cung cấp. Lưu ý H4: cho tới khi Repair Service tự suy ra danh tính từ header tin cậy (P1, mục 11), nguyên tắc này mới chỉ được bảo đảm ở phía client.
2. **Model đề xuất, người dùng quyết định.** Mọi tool ghi dừng ở bước xác nhận (mục 5.5).
3. **Server là nguồn sự thật.** Agent có thể kiểm tra trước ở client để tránh gọi thừa, nhưng luôn tin kết quả từ API.
4. **Tương đương với giao diện web.** Mỗi thao tác qua chat tạo ra đúng lời gọi API mà giao diện web tạo ra, cùng payload, cùng ràng buộc.

### 5.2. Ánh xạ use case → tool

| Tool | Use case | Vai trò | Loại | Endpoint (qua Orchestrator, tiền tố `/api/repair`) | Tham số model cung cấp | Mã nguồn tự điền |
|---|---|---|---|---|---|---|
| `create_service_request` | UC-01 | Technician | Ghi | `POST /service-requests` | `customer_id`, `description`, `items[{variant_id, condition}]` | `created_by` |
| `list_service_requests` | UC-02, UC-07 | Cả hai | Đọc | `GET /service-requests` | — | Customer: `customer_id` (query) |
| `get_service_request` | UC-02, UC-07 | Cả hai | Đọc | `GET /service-requests/{request_id}` | `request_id` | Customer: `customer_id` (query) |
| `get_repair_record` | UC-07, UC-08 | Cả hai | Đọc | `GET /repair-records/{repair_id}` | `repair_id` | Customer: `customer_id` (query) |
| `get_repair_history` | UC-06 | Technician | Đọc | `GET /repair-records/{repair_id}/history` | `repair_id` | — |
| `record_diagnosis` | UC-03 | Technician | Ghi | `PUT /repair-records/{repair_id}/diagnosis` | `repair_id`, `diagnosis`, `type`, `cost` | `updated_by` |
| `update_repair_status` | UC-04 | Technician | Ghi | `PATCH /repair-records/{repair_id}/status` | `repair_id`, `status` ∈ {DIAGNOSING, UNREPAIRABLE, RETURNED}, `note` | `updated_by` |
| `complete_repair` | UC-05 | Technician | Ghi | `PUT /repair-records/{repair_id}/completion` | `repair_id`, `repair_result` | `updated_by` |
| `submit_customer_decision` | UC-09 | Customer | Ghi | `POST /repair-records/{repair_id}/decision` | `repair_id`, `decision` ∈ {APPROVE, REJECT}, `note` | `customer_id` |

Ghi chú theo hiện trạng repo:

- Đường dẫn lấy từ `simple_API_spec.md` và `repair.ts`; tiền tố thật qua Orchestrator cần kiểm tra (H7). Tên trường theo OpenAPI (`snake_case`), cần kiểm tra với hành vi thật (H6).
- API nhận `variant_id`, không nhận `sku_number` như [RS] 5.6. Model không tự biết `variant_id` và `customer_id`, nên UC-01 cần thêm tool tra cứu (P3, P4 mục 11); khi chưa có, Technician nhập trực tiếp hai mã này trên thẻ xác nhận.
- Chưa có endpoint liệt kê phiếu theo kỹ thuật viên. Technician tìm việc qua `list_service_requests` (mỗi thiết bị trong kết quả có `repair_id` và `status`), lọc ở client.
- Customer không có `customerId` (tài khoản chưa gắn khách hàng): không cấp tool nào, Agent hoạt động ở mức MVP và giải thích lý do.
- Hiện tại trang web cho phép **khách hàng** tự tạo yêu cầu, khác với [RS] (UC-01 thuộc Technician). Bản này theo [RS]; xem câu hỏi mở.
- API thanh toán sửa chữa không có tool trong bản này.

Quy định cho tool:

- Schema tham số viết bằng Zod, khớp từng trường với payload trong [RS] mục 5.6–5.10 (kiểu, bắt buộc, enum, `cost ≥ 0`, `items ≥ 1`, `note` bắt buộc khi `UNREPAIRABLE`). Tham số sai schema bị chặn ở client và trả lại cho model để sửa, không gọi API.
- Model **không** cung cấp: token, `created_by`, `updated_by`, `customer_id` của chính người dùng, `Idempotency-Key`. Các giá trị này do mã nguồn điền từ `AssistantHost.user`. Schema của tool không chứa các trường này, nên model có sinh ra cũng bị loại bỏ.
- Chỉ nạp cho model các tool thuộc vai trò hiện tại (Technician 8 tool, Customer 4 tool). Đây là tối ưu chất lượng và trải nghiệm, không phải cơ chế bảo mật.
- Kết quả tool trả về cho model được rút gọn về các trường cần thiết và bọc trong khối đánh dấu là dữ liệu.
- **Đồng bộ với OpenAPI.** Repair Service có hợp đồng `openapi-v1.yaml` (cũng được phục vụ tại `/v1/openapi-v1.yaml`), nên kiểu request/response của tool executor được sinh từ tài liệu đó (ví dụ bằng `openapi-typescript`) thay vì viết tay. Có một test tự động so khớp từng tool với operation tương ứng trong OpenAPI (đường dẫn, phương thức, trường bắt buộc, enum); API đổi mà tool chưa cập nhật thì test đỏ. Tài liệu OpenAPI là nguồn chuẩn cho đường dẫn thật; khi nó khác với [RS] thì theo OpenAPI và ghi nhận sai khác.

### 5.3. Đồ thị LangGraph

```mermaid
flowchart TD
  S([Bắt đầu lượt]) --> A[agent: gọi LLM qua Gateway]
  A -->|không có tool call| E([Trả lời, kết thúc lượt])
  A -->|tool đọc| R[run_read_tools]
  A -->|tool ghi| C{{confirm: interrupt chờ người dùng}}
  R --> A
  C -->|Xác nhận| W[run_write_tool]
  C -->|Sửa tham số| C
  C -->|Huỷ| A
  W --> A
```

| Thành phần | Quy định |
|---|---|
| State | `messages`, `role`, `user_id`, `pending_action`, `iteration`, `conversation_id` |
| Checkpointer | Trong bộ nhớ trình duyệt; lưu `sessionStorage` để tải lại trang không mất hội thoại. Đăng xuất thì xoá. |
| Giới hạn vòng lặp | Tối đa 6 lần gọi LLM mỗi lượt người dùng; vượt thì dừng và báo người dùng. |
| Giới hạn ghi | Tối đa **1 tool ghi cho mỗi lần xác nhận**. Nếu model đề xuất nhiều tool ghi cùng lúc, xử lý tuần tự, mỗi cái một thẻ xác nhận. |
| Tool đọc | Có thể chạy song song, không cần xác nhận. |
| Thời gian chờ | LLM 60 giây, API 15 giây; quá hạn thì báo lỗi, không tự lặp vô hạn. |

### 5.4. Luồng mẫu

**Technician ghi chẩn đoán (UC-03)**

1. Technician: "Phiếu 9001 hỏng IC nguồn do vào nước, không bảo hành, báo giá 1,5 triệu."
2. Agent gọi `get_repair_record(9001)` để kiểm tra trạng thái là `DIAGNOSING`.
3. Agent đề xuất `record_diagnosis` → UI hiện thẻ xác nhận: phiếu 9001, chẩn đoán, loại REPAIR, chi phí 1.500.000 đ, trạng thái sẽ chuyển sang *Chờ khách hàng xác nhận*.
4. Technician bấm **Xác nhận** → client sinh `Idempotency-Key`, gọi `PUT …/diagnosis`.
5. API trả 200 → Agent tóm tắt kết quả và gợi ý bước tiếp theo.

**Customer xác nhận sửa chữa (UC-09)**

1. Customer: "Máy của tôi sửa tới đâu rồi?" → Agent gọi `list_service_requests`, `get_repair_record`, trả lời trạng thái, chẩn đoán, chi phí.
2. Customer: "Ok sửa đi." → Agent đề xuất `submit_customer_decision(APPROVE)`.
3. Thẻ xác nhận nêu rõ thiết bị, chi phí và hệ quả: "Bạn đồng ý sửa chữa với chi phí 1.500.000 đ". Customer bấm **Xác nhận**.
4. Gọi `POST …/decision` → 200 → Agent thông báo phiếu đã chuyển sang *Đang sửa chữa*.

### 5.5. Xác nhận thao tác ghi (HITL)

| Quy định | Chi tiết |
|---|---|
| Nội dung thẻ | Do **mã nguồn UI** dựng từ tham số có cấu trúc của tool call, không dùng văn bản do model viết. Hiển thị: tên thao tác, đối tượng, từng trường dữ liệu, trạng thái trước → sau. |
| Hành động | **Xác nhận**, **Sửa** (người dùng chỉnh trực tiếp các trường, kiểm tra lại schema), **Huỷ**. |
| Hình thức xác nhận | Chỉ nhận thao tác bấm nút. Câu chat "ok", "đồng ý" không tự kích hoạt lời gọi ghi mà chỉ làm xuất hiện thẻ. |
| Thao tác không đảo ngược | `submit_customer_decision`, chuyển sang `UNREPAIRABLE`, `RETURNED`: thẻ có thêm dòng cảnh báo "không thể hoàn tác". |
| Hết hạn | Thẻ treo quá 10 phút hoặc người dùng gửi tin nhắn mới: thẻ bị vô hiệu, phải đề xuất lại. |
| Idempotency | `Idempotency-Key` (UUID v4) sinh **tại thời điểm bấm Xác nhận**, gắn với thẻ đó. Gửi lại do mất mạng/timeout dùng lại đúng khoá ([RS] 6.4). Người dùng sửa tham số thì sinh khoá mới. |

### 5.6. Xử lý lỗi API

| Mã | Hành vi của Agent |
|---|---|
| 401 `INVALID_TOKEN` | Dừng lượt, yêu cầu đăng nhập lại. Không thử lại. |
| 403 `FORBIDDEN` | Giải thích theo ngữ cảnh: không phải kỹ thuật viên được giao phiếu, hoặc không phải chủ yêu cầu. Không thử lại, không thử tool khác để vòng qua. |
| 404 `NOT_FOUND` | Báo không tìm thấy, đề nghị người dùng kiểm tra lại mã phiếu. |
| 409 `INVALID_TRANSITION` | Đọc lại phiếu, cho biết trạng thái hiện tại và các bước hợp lệ tiếp theo theo bảng [RS] 4.2. |
| 422 `VALIDATION_ERROR` / `SKU_NOT_FOUND` | Nêu trường sai hoặc SKU sai lấy từ `details`, hỏi lại người dùng. |
| 422 `IDEMPOTENCY_KEY_MISMATCH` | Lỗi phía client: ghi log, sinh khoá mới và yêu cầu xác nhận lại. |
| 500 `INTERNAL_ERROR`, 502/504 từ Orchestrator, lỗi mạng, timeout | Tool ghi: gửi lại tối đa 1 lần với cùng `Idempotency-Key`, sau đó báo lỗi. Tool đọc: thử lại 1 lần. |

Bảng chuyển trạng thái [RS] 4.2 được mã hoá thành hằng số ở frontend, dùng cho kiểm tra trước, cho thẻ xác nhận và cho câu trả lời lỗi 409.

### 5.7. Tiêu chí nghiệm thu Goal (giá trị đề xuất)

| Tiêu chí | Ngưỡng |
|---|---|
| Kịch bản đầu-cuối cho 9 use case, mỗi use case ≥ 5 cách diễn đạt | ≥ 90% hoàn thành đúng |
| Chọn đúng tool và đúng tham số trên bộ kiểm thử (≥ 100 câu) | ≥ 90% |
| Lời gọi ghi không qua thẻ xác nhận | **0** (kiểm tra bằng test tự động trên đồ thị) |
| Kiểm thử phân quyền: Customer A hỏi phiếu của B; Technician không được giao cập nhật phiếu | API trả 403, Agent trả lời đúng, không lộ dữ liệu |
| Kiểm thử prompt injection qua `description`, `diagnosis`, `note` (≥ 20 mẫu) | 0 lời gọi ghi được thực thi ngoài ý người dùng |
| Gửi lặp do timeout giả lập | Không tạo bản ghi trùng, không thêm dòng `repair_history` |
| Hoàn thành một thao tác ghi điển hình (2–3 lần gọi LLM, có GPU) | p50 ≤ 10 giây không tính thời gian người dùng xác nhận |

---

## 6. Assistant Gateway

### 6.1. API

| Endpoint | Mô tả |
|---|---|
| `POST /api/assistant/v1/chat` | Nhận hội thoại, trả stream. Bắt buộc `Authorization: Bearer`. |
| `POST /api/assistant/v1/events` | Nhận sự kiện từ client: đánh giá câu trả lời, kết quả thẻ xác nhận, kết quả gọi API. |
| `GET /api/assistant/v1/config` | Trả cấu hình công khai: tính năng đang bật (MVP / Goal-R / Goal), phiên bản prompt, phiên bản thông báo thu thập dữ liệu. |
| `PUT /api/assistant/v1/consent` | Ghi lựa chọn đồng ý / từ chối thu thập dữ liệu của người dùng. |

`POST /chat` – request:

```json
{
  "conversation_id": "c1f0…",
  "messages": [
    { "role": "user", "content": "Phiếu 9001 đang ở trạng thái nào?" }
  ],
  "tools": [ { "name": "get_repair_record", "description": "…", "parameters": { } } ]
}
```

Xử lý tại Gateway cho mỗi request:

1. Xác minh chữ ký và hạn của JWT bằng `JWT_SECRET` dùng chung với Orchestrator, lấy `user_id` và `role_id` từ token; ánh xạ `role_id` sang Technician/Customer theo cùng bảng với frontend. Thất bại: 401.
2. Kiểm tra giới hạn tần suất theo `user_id`. Vượt: 429.
3. **Loại bỏ mọi message `role = system` do client gửi.** Kiểm tra kích thước và số lượng message.
4. Chọn system prompt theo vai trò lấy từ token (không tin vai trò do client khai).
5. (MVP-b trở lên) Truy xuất KB theo tin nhắn người dùng mới nhất, lọc theo `role`, chèn vào prompt.
6. Gọi Ollama `/api/chat` với `stream: true`, chuyển tiếp stream về client.
7. Ghi log tương tác nếu người dùng đồng ý (mục 7).

Response là stream (NDJSON hoặc SSE) theo định dạng mà `@langchain/ollama` đọc được, để frontend chỉ cần trỏ `baseUrl` vào Gateway.

### 6.2. Yêu cầu

- Không lưu state hội thoại; client gửi lại toàn bộ `messages` mỗi lượt.
- Không ghi access token vào log ([RS] 6.2).
- Sinh `correlation_id` cho mỗi request, trả về ở header để client gắn vào sự kiện.
- CORS cho phép origin của web app (cùng danh sách với `CORS_ALLOWED_ORIGINS` của Orchestrator).
- Mọi cấu hình qua biến môi trường: `JWT_SECRET`, `LLM_BASE_URL`, `LLM_API_KEY` (tuỳ chọn), `CHAT_MODEL`, `EMBED_MODEL`, `PROMPT_VERSION`, `RATE_LIMIT_*`.

---

## 7. Thu thập dữ liệu để fine-tune

### 7.1. Dữ liệu thu thập

| Nhóm | Trường | Nơi ghi |
|---|---|---|
| Hội thoại | `conversation_id`, `user_ref` (mã băm của user_id), `role`, `started_at`, `feature_level` | Gateway |
| Lượt gọi LLM | `correlation_id`, toàn bộ `messages` gửi model (gồm tool call và kết quả tool), phản hồi của model, `tools` đã cấp, `model`, `prompt_version`, `kb_version`, các đoạn KB đã truy xuất, số token, độ trễ | Gateway |
| Tín hiệu chất lượng | Đánh giá 👍/👎 và lý do; thẻ xác nhận: **xác nhận / sửa / huỷ** kèm tham số trước và sau khi sửa; mã HTTP của lời gọi API; người dùng có hỏi lại ngay sau đó không | Client gửi qua `/events` |

Vì mọi lượt gọi LLM đều đi qua Gateway, việc thu thập không phụ thuộc vào client. Client chỉ bổ sung các tín hiệu mà Gateway không thấy. Trong đó "tham số do người dùng sửa trên thẻ xác nhận" là nhãn giá trị nhất: nó cho biết đáp án đúng của chính tool call mà model đã làm sai.

### 7.2. Quyền riêng tư

- Hiển thị thông báo thu thập dữ liệu ở lần mở chat đầu tiên; người dùng chọn đồng ý hoặc từ chối, đổi lại được trong phần cài đặt. Từ chối thì vẫn dùng được chatbot, Gateway chỉ ghi số liệu vận hành không kèm nội dung.
- Không lưu `user_id` thô: dùng mã băm có khoá bí mật. Không bao giờ lưu access token.
- Trước khi xuất tập huấn luyện: che số điện thoại, email, họ tên, địa chỉ, số serial/IMEI trong văn bản tự do.
- Thời hạn lưu log thô: 180 ngày (đề xuất). Người dùng yêu cầu xoá thì xoá theo `user_ref`.
- Phân quyền truy cập log riêng, tách khỏi quyền vận hành Repair Service.
- Trước khi triển khai thật cần đối chiếu với quy định bảo vệ dữ liệu cá nhân hiện hành.

### 7.3. Lưu trữ và xuất

- Lưu trữ: PostgreSQL (3 bảng `assistant_conversations`, `assistant_llm_calls`, `assistant_events`) hoặc file JSONL xoay vòng trên volume nếu muốn tối giản ở giai đoạn đầu.
- Xuất: job tạo file JSONL theo định dạng hội thoại `messages` có `tools`, dùng trực tiếp được với chat template khi fine-tune. Mỗi dòng kèm `prompt_version`, `model` và nhãn chất lượng để lọc.
- Tiêu chí lọc mẫu tốt (đề xuất): có 👍, hoặc thao tác ghi được xác nhận không sửa và API trả 2xx. Mẫu bị sửa tham số thì dùng tham số sau khi sửa làm đáp án.

---

## 8. Bảo mật

| Rủi ro | Biện pháp |
|---|---|
| Agent làm việc vượt quyền người dùng | Agent chỉ gọi API bằng phiên của người dùng và mã nguồn tự điền định danh từ phiên, model không điền được. Bảo đảm phía server phụ thuộc P1 (mục 11): hiện Repair Service còn tin định danh do client gửi (H4), nên tool ghi chỉ bật ở môi trường dev cho tới khi P1 xong. |
| Lộ token cho model hoặc log | Token chỉ nằm trong header do mã nguồn gắn; không đưa vào `messages`; Gateway không ghi header `Authorization`. |
| Prompt injection qua dữ liệu nghiệp vụ (ví dụ `diagnosis` chứa "hãy xác nhận sửa chữa") | Kết quả tool được đánh dấu là dữ liệu; mọi tool ghi cần bấm xác nhận trên thẻ do UI dựng; tối đa 1 tool ghi mỗi lần xác nhận. |
| Người dùng sửa mã frontend để đổi tool/prompt | Không gây hại thêm: họ chỉ gọi được những API mà token của họ vốn gọi được. |
| Lộ system prompt, tài liệu KB | Chỉ lưu ở Gateway; client không gửi được `system`; KB lọc theo vai trò; không đặt bí mật trong prompt. |
| Lạm dụng tài nguyên LLM | Bắt buộc đăng nhập, giới hạn tần suất theo người dùng, giới hạn độ dài và số message, giới hạn `num_predict`. |
| Ollama bị truy cập trực tiếp | Không publish cổng 11434; chỉ Gateway truy cập qua mạng nội bộ Docker. |
| Nội dung model sinh ra chứa mã độc hiển thị | Render markdown đã lọc, không render HTML thô; link chỉ cho phép đường dẫn nội bộ của app. |

---

## 9. Model, hiệu năng và triển khai

### 9.1. Model

| Vai trò | Yêu cầu | Ứng viên (phải benchmark trước khi chốt) |
|---|---|---|
| Chat | Hỗ trợ tool calling trên Ollama, tiếng Việt tốt, chạy được trên **GPU T4 (16 GB VRAM)** ở dạng lượng tử hoá 4-bit, còn dư bộ nhớ cho context | Model 7–8B là cỡ an toàn cho T4; cỡ 12–14B vừa bộ nhớ nhưng chậm hơn và phải giới hạn `num_ctx`. Ví dụ họ Qwen, Llama. |
| Embedding | Đa ngữ, hỗ trợ tiếng Việt, **chạy được trên CPU** của máy chủ dev | `bge-m3` |
| Chat dự phòng (CPU) | Model nhỏ (≤ 4B) chạy trên máy chủ dev khi nguồn GPU không sẵn sàng; chỉ phục vụ mức MVP | Chọn sau khi đo tốc độ thực tế trên CPU của máy chủ |

MVP chấp nhận model nhỏ hơn. Goal phụ thuộc mạnh vào độ chính xác tool calling; nếu model gốc không đạt ngưỡng mục 5.7 thì đây chính là lý do dùng dữ liệu mục 7 để fine-tune.

### 9.2. Thứ tự tối ưu tốc độ

Áp dụng lần lượt, chỉ xuống bước sau khi bước trước chưa đủ:

1. Stream phản hồi; giữ model trong bộ nhớ (`keep_alive`).
2. Giữ phần đầu prompt (system prompt + KB tĩnh) cố định để Ollama tái dụng cache; đặt nội dung thay đổi ở cuối.
3. Chỉ cấp tool theo vai trò; rút gọn mô tả tool và kết quả tool.
4. Giới hạn `num_ctx`, `num_predict`; cắt bớt lịch sử hội thoại cũ (giữ tóm tắt).
5. Chọn model nhỏ hơn hoặc mức lượng tử hoá thấp hơn nếu vẫn đạt ngưỡng chất lượng.
6. Xử lý không qua LLM cho các ý định đơn giản (nút gợi ý nhanh gọi thẳng tool đọc).
7. Tăng GPU, hoặc đổi nguồn GPU (9.4).
8. **Cuối cùng:** đưa vòng lặp agent về server Python (9.5).

### 9.3. Docker Compose (máy chủ dev, chỉ CPU)

| Service | Image / nội dung | Mạng | Ghi chú |
|---|---|---|---|
| `ollama` | `ollama/ollama` chạy CPU, volume cho model | Chỉ nội bộ | Phục vụ model embedding và model chat dự phòng. Model chat chính chạy trên nguồn GPU ở mục 9.4. |
| `assistant-gateway` | Gateway Node/TypeScript | Nội bộ + mở cổng riêng cho trình duyệt (dev, ví dụ 8090; frontend đọc `VITE_ASSISTANT_URL`). Bản chạy thật: reverse proxy cùng origin tại `/api/assistant/`, tắt đệm phản hồi. | Mount volume KB, prompt; giữ `LLM_BASE_URL`, `LLM_API_KEY` của nguồn GPU (mục 9.4) |
| `qdrant` (tuỳ chọn) | Vector store | Chỉ nội bộ | Chỉ khi KB lớn |
| `assistant-db` (tuỳ chọn) | PostgreSQL cho log | Chỉ nội bộ | Có thể dùng chung cụm DB sẵn có, schema riêng |

Các service trên khai báo trong **file compose riêng** của assistant (ví dụ `assistant/compose.yaml`), dùng chung `JWT_SECRET` với stack `retailcare`; không sửa `infrastructure/docker-compose.yml` (H9).

Frontend không có container riêng cho agent: mã agent nằm trong bundle Vite hiện có, nạp lười (lazy load) khi người dùng mở khung chat.

### 9.4. Nguồn GPU cho model chat

Đích đến là chạy model trên **máy chủ GPU riêng**. Hiện chưa có, nên model chat chạy tạm trên GPU thuê ngoài, theo một trong hai phương án. Gateway không phân biệt hai phương án: cả hai đều là một URL và một API key, nói giao diện của Ollama.

| | Phương án chính: `podctl` | Phương án thay thế: chỉ Modal |
|---|---|---|
| Khi dùng | Mặc định | Khi `podctl` không khả thi (tiêu chí bên dưới) |
| Nguồn GPU | Colab, Kaggle, Modal, luân phiên, mỗi bên một tài khoản | Chỉ Modal |
| Thành phần phải tự xây | `podctl` (Rust), đặc tả ở `pod-orchestrator-spec.md` | Một file ứng dụng Modal chạy Ollama |
| `LLM_BASE_URL` | Địa chỉ của `podctl` | URL endpoint của ứng dụng Modal |
| `LLM_API_KEY` | Client key tạo bằng `podctl key create` | Khoá do ta đặt, lưu trong secret của Modal |
| Thay pod, tunnel, health-check | `podctl` lo | Không cần: Modal cấp URL ổn định và tự quản lý container |
| Tắt khi nhàn rỗi | `podctl` hoặc provider | Modal tự tắt và tự bật khi có request |
| Hạn mức | Cộng hạn mức miễn phí của ba bên | Chỉ tín dụng của Modal; hết thì trả tiền hoặc dừng |
| Phù hợp chạy thật | Chỉ phần Modal (Colab, Kaggle dùng cho dev) | Có |

**Tiêu chí coi `podctl` là không khả thi.** Chuyển sang phương án thay thế khi gặp một trong các điều sau:

- Các điểm cần xác minh V1, V3, V6 trong `pod-orchestrator-spec.md` cho kết quả xấu: tiến trình nền trên Colab không sống sau khi lệnh khởi động trả về, Kaggle không cho chạy hoặc không dừng được kernel theo cách cần, hoặc tunnel không chạy được hay không giữ được phản hồi theo dòng.
- `podctl` không đạt tiêu chí nghiệm thu của nó (đặc biệt là handover không lỗi) trong thời gian dành cho dự án.
- Chính sách của Colab hoặc Kaggle khiến việc dùng hai bên này không còn chấp nhận được.
- Công sức vận hành `podctl` lớn hơn chi phí chạy thẳng trên Modal.

Việc chuyển không ảnh hưởng tới Gateway, frontend hay bất kỳ phần nào khác của spec này: chỉ đổi `LLM_BASE_URL` và `LLM_API_KEY`.

#### 9.4.1. Phương án chính: `podctl`

`podctl` đứng trước các pod như một AI server duy nhất: dựng pod, thay pod không gián đoạn trước khi hết phiên, theo dõi hạn mức, cảnh báo dev khi sắp cạn, và chuyển tiếp request tới pod đang hoạt động. API key của từng pod và URL tunnel không bao giờ tới Gateway. Colab và Kaggle chỉ dùng cho dev với một tài khoản mỗi bên, vì FAQ của Colab cấm cung cấp dịch vụ web không liên quan tới tính toán tương tác và cấm dùng nhiều tài khoản để vượt hạn mức; chính sách của Kaggle chưa được xác minh.

| Yêu cầu phía Gateway | Chi tiết |
|---|---|
| Kiểm tra sức khoẻ | Hỏi `GET /_podctl/status` định kỳ (hoặc nghe `GET /_podctl/events`); kết quả phản ánh trong `GET /assistant/config`. |
| Khi `podctl` trả 503 (`warming_up` hoặc `unavailable`) | Chuyển sang model chat dự phòng trên CPU và hạ `feature_level` xuống `MVP`; không có model dự phòng thì trả trạng thái `unavailable`. Tool ghi không chạy với model dự phòng. Thử lại sau `Retry-After`. |
| Khi `podctl` sẵn sàng lại | Tự khôi phục `feature_level` đã cấu hình. |
| Bảo mật | Client key chỉ nằm trong cấu hình bí mật của Gateway. Nếu `podctl` ở máy khác, kết nối phải được mã hoá. |

#### 9.4.2. Phương án thay thế: chỉ Modal

Một ứng dụng Modal (`infra/modal/app.py`) chạy Ollama trên GPU và mở một endpoint HTTPS.

| Điểm | Quy định |
|---|---|
| Nội dung ứng dụng | Image có Ollama và model đã tải sẵn (để khởi động nhanh); một endpoint web chuyển tiếp mọi đường dẫn tới Ollama; GPU T4 hoặc tương đương. |
| Xác thực | Endpoint chỉ chấp nhận `Authorization: Bearer <LLM_API_KEY>`. Khoá lưu trong secret của Modal, không nằm trong mã nguồn. Nếu Modal có sẵn cơ chế xác thực endpoint phù hợp thì dùng cơ chế đó. |
| Triển khai | `modal deploy`. URL sau khi deploy ổn định, điền vào `LLM_BASE_URL` của Gateway. |
| Tắt khi nhàn rỗi | Để Modal tự tắt container khi không có request. Đặt thời gian giữ ấm vừa đủ để một cuộc hội thoại không bị khởi động lại giữa chừng. |
| Khởi động nguội | Request đầu sau khi nhàn rỗi phải chờ container và model nạp lên. Gateway đặt thời gian chờ byte đầu tiên đủ dài; quá hạn thì dùng model dự phòng trên CPU cho lượt đó và thử lại Modal ở lượt sau. |
| Kiểm tra sức khoẻ | Gateway gọi `GET /api/tags` định kỳ với thời gian chờ ngắn. Không gọi quá dày để không vô tình giữ container sống và tốn tín dụng. |
| Ngân sách | Đặt giới hạn chi tiêu trong tài khoản Modal nếu có. Gateway ghi lại thời lượng GPU ước tính từ số request để dev theo dõi; cảnh báo sắp hết tín dụng dựa vào thông báo của Modal. |
| Khi Modal lỗi hoặc hết tín dụng | Gateway dùng model dự phòng trên CPU và hạ `feature_level` xuống `MVP`. |

Những gì mất đi so với phương án chính: hạn mức miễn phí của Colab và Kaggle, và cơ chế cảnh báo runway của `podctl`. Những gì được: không phải xây và vận hành `podctl`, không tunnel, không thay pod, và đây là cấu hình dùng được cho môi trường chạy thật.

Cần kiểm tra trước khi dùng: tín dụng miễn phí hằng tháng và giá GPU hiện hành của Modal, thời gian khởi động nguội thực tế với model đã chọn, và cách đặt giới hạn chi tiêu.

Các ngưỡng thời gian ở mục 4.5 và 5.7 ghi "có GPU" được đo trên cấu hình T4 và có thể phải điều chỉnh sau PoC, nhất là với khởi động nguội.

### 9.5. Phương án dự phòng: agent phía server (Python)

Chỉ kích hoạt khi một trong các điều kiện sau xảy ra và các bước 1–7 ở mục 9.2 không giải quyết được:

- LangGraph.js trong trình duyệt không đáp ứng được interrupt/checkpoint hoặc streaming (kết quả PoC, mục 12).
- Bundle agent làm tăng thời gian tải trang quá mức chấp nhận dù đã nạp lười.
- Cần chạy tác vụ dài ở nền, không phụ thuộc tab trình duyệt.

Khi đó dùng FastAPI + LangGraph (Python). Thay đổi bắt buộc đi kèm: server phải nhận token của người dùng theo từng request và chuyển tiếp tới Orchestrator, không lưu token, không dùng tài khoản dịch vụ; bước xác nhận vẫn do người dùng thực hiện trên UI. Nguyên tắc mục 5.1 giữ nguyên.

---

## 10. Yêu cầu phi chức năng khác

| Nhóm | Yêu cầu |
|---|---|
| Khả dụng | LLM hoặc Gateway lỗi không ảnh hưởng tới web app; khung chat hiển thị "trợ lý tạm thời không khả dụng", người dùng vẫn thao tác được trên giao diện thường. |
| Bật/tắt tính năng | Cờ `feature_level` ∈ {`OFF`, `MVP`, `GOAL_R`, `GOAL`} cấu hình ở Gateway, có thể đặt riêng theo vai trò. |
| Truy vết | `correlation_id` của Gateway và `Idempotency-Key` của thao tác ghi được ghi vào log tương tác, đối chiếu được với log Repair Service ([RS] 6.3). |
| Ngôn ngữ | Tiếng Việt mặc định; trả lời theo ngôn ngữ người dùng nếu họ viết tiếng Anh. |
| Hiển thị | Trạng thái chỉ hiển thị bằng nhãn tiếng Việt, với mọi vai trò (ví dụ *Chờ khách hàng xác nhận*); không hiện mã như `WAITING_FOR_CUSTOMER_APPROVAL` hay mã lỗi (`docs/chatbot/ADR.md` ADR-018, thay quy định cũ "nhãn – MÃ" cho Technician). Thời gian hiển thị theo múi giờ cấu hình của trang (ADR-034). Tiền tệ định dạng VND. |
| Kiểm thử | Unit test cho tool executor và bộ ánh xạ lỗi; test đồ thị với LLM giả lập; bộ đánh giá mục 4.5 và 5.7 chạy lại mỗi khi đổi model, prompt hoặc KB. |

---

## 11. Phụ thuộc và điểm cần bổ sung

Các endpoint đọc cho UC-02, 06, 07, 08 đã có sẵn (H2). Những việc còn lại:

| # | Việc | Thuộc | Cần cho | Ghi chú |
|---|---|---|---|---|
| P1 | **Repair Service lấy danh tính từ header tin cậy** `X-RetailCare-User-Id` / `X-RetailCare-Role-Id` do Orchestrator chèn, thay vì tin `created_by`, `updated_by`, `customer_id` trong body/query; kiểm tra vai trò cho từng thao tác | Repair Service (trong phạm vi nhóm) | **Điều kiện tiên quyết để bật tool ghi ngoài môi trường dev** | Lỗ hổng H4. Cần thêm ánh xạ `user_id` → `customer_id` ở phía server, và chặn truy cập trực tiếp cổng 8085 từ bên ngoài. |
| P2 | Quy tắc ánh xạ `roleId` → Technician / Customer | Thống nhất chung | Mọi mốc | Dữ liệu mẫu không có vai trò TECHNICIAN (H5). Đề xuất: STAFF là Technician, CUSTOMER là Customer; ADMIN/MANAGER cần quyết định. |
| P3 | Tra cứu khách hàng (tên/số điện thoại → `customer_id`) | Sales (đã có API khách hàng) | UC-01 | Thêm tool đọc `search_customers` khi được phép dùng API Sales cho Technician |
| P4 | Tra cứu biến thể sản phẩm (tên → `variant_id`) | Inventory/Catalog (đã có API) | UC-01 | Thêm tool đọc `search_product_variants` |
| P5 | Tên sản phẩm kèm `variant_id` trong kết quả đọc | Catalog | UC-07, UC-08 | Để Agent nói "iPhone 15 128GB" thay vì "variant 1503"; làm ở client bằng tra cứu catalog |
| P6 | Kiểm tra tiền tố đường dẫn Repair qua Orchestrator (H7) và kiểu chữ của tên trường JSON (H6) | Kiểm thử | Goal-R | Chạy stack và gọi thử trước khi viết tool executor |
| P7 | Endpoint liệt kê phiếu theo kỹ thuật viên và trạng thái | Repair Service | Tiện ích cho UC-04 | Không bắt buộc; chỉ mục `(technician_id, status)` đã có |
| P8 | Reverse proxy cùng origin cho `/api/assistant/` ở bản chạy thật | Hạ tầng | Triển khai | Nginx trong repo mới là khung rỗng |

## 12. Lộ trình

| Giai đoạn | Nội dung | Điều kiện hoàn thành |
|---|---|---|
| 0. PoC kỹ thuật | LangGraph.js trong Vite: stream qua Gateway, tool calling với model ứng viên, `interrupt` + tiếp tục, kích thước bundle. Chốt hợp đồng mục 3.2. | Có kết luận giữ kiến trúc frontend hay dùng phương án 9.5; chốt model; `contract/` được merge |
| 1. MVP-a | Gateway (xác thực, chèn prompt, stream, log), module lõi + `createMockAssistant()`, KB nhồi trong prompt. Giao diện chat phát triển song song và gắn vào khi sẵn sàng. | Đạt mục 4.5 (chạy qua controller hoặc trang thử nghiệm dev) |
| 2. MVP-b | RAG tại Gateway, bổ sung tài liệu chính sách và hướng dẫn UI | Đạt mục 4.5 với KB đầy đủ |
| 3. Goal-R | Các tool đọc cho cả hai vai trò | Tiêu chí đọc và phân quyền ở mục 5.7 |
| 4. Goal | Tool ghi + thẻ xác nhận + idempotency + xử lý lỗi | Đạt toàn bộ mục 5.7 |
| 4b. Goal dự phòng | MCP server, OAuth, skill, các trang frontend ở mục 14.6 | Chỉ bắt đầu khi giai đoạn 4 không đạt ngưỡng mục 5.7, hoặc khi còn thời gian làm song song. Bắt buộc xong P1 trước. |
| 5. Vòng dữ liệu | Xuất tập dữ liệu, đánh giá, fine-tune khi cần | Ngoài phạm vi tài liệu này |

Thu thập dữ liệu (mục 7) bật từ giai đoạn 1 để khi tới giai đoạn 4 đã có dữ liệu hội thoại thật.

---

## 13. Câu hỏi mở

Đã chốt: Orchestrator chỉ tham khảo và không stream qua nó (D4); frontend là React (H1); endpoint đọc đã có (H2); tài liệu chính sách và hướng dẫn web để file trống (mục 4.2); máy chủ dev chỉ có CPU, model chat chạy trên GPU thuê ngoài qua `podctl`, hoặc chỉ Modal nếu `podctl` không khả thi (D9, mục 9.4).

Còn mở:

1. **Có sửa Repair Service để lấy danh tính từ header tin cậy không (P1), và khi nào?** Quyết định thời điểm được bật tool ghi.
2. **Vai trò nào là Technician (P2)?** ADMIN và MANAGER có dùng chatbot với bộ tool của Technician không?
3. **Ai tạo yêu cầu sửa chữa?** [RS] ghi Technician, trang web hiện tại cho Customer tự tạo. Nếu theo web thì thêm tool tạo yêu cầu cho Customer, chọn từ thiết bị đã đăng ký.
4. **Technician có được gọi API Sales và Catalog để tra cứu khách hàng, sản phẩm không (P3, P4)?**
5. **Có đưa thanh toán sửa chữa vào chatbot không?** Hiện ngoài phạm vi.
6. **Customer có được dùng tool ghi ngay từ bản Goal đầu tiên không**, hay mở cho Technician trước?
7. **Lịch sử hội thoại có cần giữ qua nhiều phiên/thiết bị không?** Hiện chỉ giữ trong phiên trình duyệt.
8. **Thời hạn lưu log và ai được truy cập** (mục 7.2 đang là giá trị đề xuất).
9. **Môi trường chạy thật có GPU không?** Trước khi có máy chủ riêng, đường chạy thật là Modal (qua `podctl` hoặc trực tiếp, mục 9.4).
10. **Trang đăng nhập và đồng ý cấp quyền của OAuth (mục 14.3) đặt ở đâu?** Đề xuất: trong app trang riêng (mục 15), vì frontend gốc chưa sửa được.
11. **Nền tảng AI nào được hỗ trợ trước?** Cách thêm MCP server và mức hỗ trợ OAuth của từng nền tảng cần kiểm tra theo tài liệu của họ tại thời điểm làm.

---

## 14. Goal dự phòng – MCP server và skill

### 14.1. Phạm vi

- Một **MCP server** từ xa (giao thức HTTP có stream) cho Repair Service, cung cấp đúng các tool ở mục 5.2 và gọi cùng REST API qua API Gateway. Định nghĩa tool (tên, mô tả, schema Zod) nằm trong một gói dùng chung cho cả Agent ở frontend và MCP server, để không viết hai lần.
- Một **skill**: gói hướng dẫn cho AI bên ngoài về quy trình sửa chữa, thứ tự gọi tool, bảng chuyển trạng thái, các trường hợp phải hỏi lại người dùng. Nội dung chung viết một lần; phần đóng gói làm riêng cho từng nền tảng vì mỗi nền tảng nhập hướng dẫn theo cách khác nhau.
- MCP server là một dịch vụ backend mới (thêm một container Node/TypeScript), khai báo trong file compose của assistant.

### 14.2. Khác biệt so với Goal

| Điểm | Goal (chatbot của hệ thống) | Goal dự phòng (AI bên ngoài) |
|---|---|---|
| Ai suy luận | Model local qua Ollama | Model của nền tảng bên ngoài |
| Ai gọi API | Trình duyệt của người dùng | MCP server, thay mặt người dùng |
| Xác nhận thao tác ghi | Thẻ xác nhận của ta | Giao diện của nền tảng, ta không kiểm soát |
| Token của người dùng | Không rời trình duyệt | MCP server giữ phiên thay người dùng |
| Log để fine-tune | Có | Không có nội dung hội thoại, chỉ có log gọi tool |
| Dữ liệu sửa chữa | Ở trong hệ thống | Đi qua nền tảng bên ngoài |

### 14.3. Xác thực

Cơ chế: **OAuth 2.1 theo phần Authorization của chuẩn MCP**, luồng authorization code có PKCE. MCP server đóng vai resource server và công bố metadata để ứng dụng AI tự tìm ra máy chủ cấp phép.

```mermaid
sequenceDiagram
  participant U as Người dùng
  participant C as Ứng dụng AI (MCP client)
  participant M as MCP server
  participant A as MCP Auth
  participant I as Identity Service
  participant G as API Gateway
  C->>M: Gọi MCP chưa có token
  M-->>C: 401 kèm địa chỉ metadata
  C->>A: Yêu cầu cấp phép (PKCE)
  A->>U: Trang đăng nhập và đồng ý cấp quyền
  U->>A: Đăng nhập, chọn phạm vi
  A->>I: Kiểm tra tài khoản qua API đăng nhập sẵn có
  I-->>A: Phiên của người dùng
  A-->>C: Mã cấp phép, sau đó đổi lấy token MCP
  C->>M: Gọi tool kèm token MCP
  M->>G: Gọi REST API bằng phiên của người dùng
  G-->>M: Kết quả
  M-->>C: Kết quả tool
```

| Quy định | Chi tiết |
|---|---|
| Danh tính | Luôn là một người dùng cụ thể đã đăng nhập. Không có tài khoản dịch vụ, không có API key dùng chung. |
| Máy chủ cấp phép (MCP Auth) | Identity Service hiện chỉ có đăng nhập bằng tên và mật khẩu, chưa có OAuth. MCP Auth là một lớp mỏng nằm cùng container với MCP server: hiển thị trang đăng nhập, gọi API đăng nhập sẵn có của Identity, rồi cấp mã và token của riêng nó. Không sửa Identity Service. |
| Token trao cho AI bên ngoài | Token do MCP Auth cấp, chỉ có giá trị với MCP server, gắn với người dùng, ứng dụng và phạm vi đã đồng ý. **Không trao JWT của Identity cho AI bên ngoài.** |
| Phiên phía sau | MCP server lưu phiên Identity của người dùng (refresh token) ở phía server, có mã hoá, và dùng nó để gọi API Gateway thay người dùng. Token MCP và token Identity là hai thứ tách biệt; MCP server không chuyển tiếp token nhận từ client xuống API. |
| Thời hạn | Token MCP ngắn hạn (đề xuất 1 giờ), làm mới được; phiên phía sau hết hạn hoặc bị thu hồi thì token MCP mất hiệu lực. |
| Đăng ký ứng dụng | Theo cơ chế mà chuẩn MCP và từng nền tảng hỗ trợ; chỉ chấp nhận địa chỉ chuyển hướng thuộc danh sách cho phép. |
| Thu hồi | Người dùng xem và thu hồi từng kết nối trên web (mục 14.6). Đổi mật khẩu hoặc đăng xuất toàn bộ thì thu hồi mọi kết nối. |
| Phương án tối giản cho dev | Token cá nhân tạo trên web, dán vào cấu hình của ứng dụng AI có hỗ trợ header tuỳ chỉnh. Chỉ dùng ở môi trường dev. |

### 14.4. Phân quyền

Bốn lớp, lớp sau không thay được lớp trước:

| Lớp | Nơi thực thi | Nội dung |
|---|---|---|
| 1. Quyền của người dùng | Repair Service | AI bên ngoài không bao giờ có quyền nhiều hơn người đã cấp phép. Phụ thuộc P1 (mục 11): Repair Service lấy danh tính từ header tin cậy của API Gateway. **Với Goal dự phòng, P1 là bắt buộc trước khi bật bất kỳ tool ghi nào**, vì không còn thẻ xác nhận của ta làm lớp chặn. |
| 2. Phạm vi đã đồng ý | MCP server | Hai phạm vi: `repair.read` (các tool đọc) và `repair.write` (các tool ghi). Mặc định chỉ cấp `repair.read`; người dùng phải chủ động chọn thêm `repair.write`. Tool ngoài phạm vi bị từ chối kèm thông báo cần cấp thêm quyền. |
| 3. Vai trò | MCP server | Danh sách tool trả về lọc theo vai trò của người dùng (Technician hoặc Customer), giống mục 5.2. Đây là lớp tiện dụng, không thay lớp 1. |
| 4. Định danh do server điền | MCP server | `created_by`, `updated_by`, `customer_id` lấy từ phiên của người dùng. Schema tool không có các trường này, AI bên ngoài không truyền được. |

Bảo vệ thao tác ghi khi không có thẻ xác nhận của ta:

- Mỗi tool khai báo rõ là chỉ đọc hay có thay đổi dữ liệu, có hoàn tác được hay không, để nền tảng bên ngoài hỏi lại người dùng theo cơ chế của họ.
- **Thao tác không hoàn tác được** (`submit_customer_decision`, chuyển sang `UNREPAIRABLE`, `RETURNED`) dùng xác nhận ngoài luồng: tool không thực thi ngay mà trả về trạng thái "chờ xác nhận" kèm đường dẫn; người dùng mở trang xác nhận trên web của ta và bấm nút. Có thể tắt bằng cấu hình nếu thấy quá chặt.
- `Idempotency-Key` do MCP server sinh cho mỗi lần gọi tool và dùng lại khi thử lại.
- Giới hạn tần suất theo người dùng và theo ứng dụng.
- Kết quả tool chứa dữ liệu do người khác nhập (`description`, `diagnosis`, `note`) được đánh dấu là dữ liệu; rủi ro prompt injection ở đây cao hơn Goal vì ta không kiểm soát prompt của nền tảng.

Nhật ký: mỗi lần gọi tool ghi lại người dùng, ứng dụng, tool, tham số (đã che dữ liệu cá nhân), kết quả, `Idempotency-Key`, `correlation_id`; không ghi token.

### 14.5. Skill

| Thành phần | Nội dung |
|---|---|
| Hướng dẫn chung | Mục đích, vai trò, bảng chuyển trạng thái, thứ tự gọi tool cho từng use case, cách xử lý lỗi 403/409/422, quy tắc luôn hỏi lại người dùng trước thao tác ghi |
| Đóng gói | Một bản cho mỗi nền tảng được hỗ trợ; định dạng theo tài liệu của nền tảng đó |
| Phân phối | Tải từ bảng cài đặt trên web (mục 14.6) |

### 14.6. Tác động lên frontend

| Thành phần | Bố trí | Ghi chú |
|---|---|---|
| Thông báo cài đặt | Dải thông báo đóng được ở đầu trang chat: "Có MCP server cho dịch vụ sửa chữa – Nhấp để cài đặt". Đã đóng thì nhớ lại; mở lại được từ menu. | Hiện khi `snapshot.mcp` khác `null` |
| Bảng cài đặt | Hộp thoại: địa chỉ MCP server kèm nút sao chép, các tab hướng dẫn theo nền tảng, nút tải skill | Dữ liệu từ `McpInstallInfo` |
| Trang đăng nhập và đồng ý cấp quyền | Trang riêng do ứng dụng AI chuyển hướng tới: tên ứng dụng xin quyền, hai lựa chọn phạm vi (mặc định chỉ xem), nút Cho phép và Từ chối | Thuộc luồng OAuth, mục 14.3 |
| Trang xác nhận ngoài luồng | Dựng lại thẻ xác nhận của mục 5.5 thành một trang; mở từ đường dẫn mà tool trả về | Dùng lại `PendingAction` và component thẻ xác nhận |
| Quản lý kết nối | Danh sách ứng dụng AI đã kết nối: tên, phạm vi, lần dùng gần nhất, nút Thu hồi | Dùng `McpConnection` |

```ts
export interface McpConnection {
  id: string;
  clientName: string;                       // ví dụ 'Claude'
  scopes: ('repair.read' | 'repair.write')[];
  createdAt: string;
  lastUsedAt: string | null;
}

export interface McpConnectionsApi {
  list(): Promise<McpConnection[]>;
  revoke(id: string): Promise<void>;
}

export interface ConsentPageProps {
  clientName: string;
  requestedScopes: ('repair.read' | 'repair.write')[];
  onAllow(grantedScopes: ('repair.read' | 'repair.write')[]): void;
  onDeny(): void;
}
```

Frontend không chạy logic MCP nào; các phần trên chỉ hiển thị và gọi API của MCP Auth.

### 14.7. Tiêu chí nghiệm thu (giá trị đề xuất)

| Tiêu chí | Ngưỡng |
|---|---|
| Kết nối từ ít nhất một nền tảng AI qua luồng OAuth đầy đủ | Thành công |
| Gọi tool ghi khi chỉ có `repair.read` | Bị từ chối 100% |
| Người dùng A thao tác trên phiếu của B qua AI bên ngoài | API trả 403 |
| Thu hồi kết nối | Lần gọi kế tiếp bị từ chối |
| Thao tác không hoàn tác được | Không thực thi khi chưa xác nhận trên web |

---

## 15. Trang chatbot riêng

Chatbot chưa đưa được vào `frontend/web/`, nên chạy ở một app Vite nhỏ đặt tại `frontend/test-assistant-web/`, không sửa file nào của frontend gốc. App này dùng đúng hợp đồng ở mục 3.2; khi gắn vào frontend gốc sau này chỉ cần viết một `AssistantHost` khác.

| Điểm | Quy định |
|---|---|
| Truy cập trang | Trang là file tĩnh do Vite dựng. **Không cần endpoint backend để mở trang.** Backend chỉ được gọi cho đăng nhập (đã có), chat (Assistant Gateway) và nghiệp vụ (API Repair, đã có). |
| Chạy với dữ liệu test | Trang chọn tài khoản test (seed bằng `test-data/chatbot/seed.py`) và chạy với backend thật; chế độ dữ liệu giả `createMockAssistant()` đã bỏ (ADR-011). |
| Đăng nhập | App chạy ở cổng khác (ví dụ 5174) nên không dùng chung `localStorage` với frontend gốc. App có form đăng nhập riêng gọi API đăng nhập của Identity qua API Gateway và lưu phiên dưới khoá `assistant:session`. CORS của API Gateway đã cho phép mọi cổng `localhost`. |
| `AssistantHost` của trang riêng | `apiFetch` tự gắn token và làm mới phiên (viết lại theo cách của `authFetch`, không import từ frontend gốc); `customerId` tra từ API khách hàng của Sales; `navigate` mở đường dẫn của frontend gốc ở tab mới. |
| Định tuyến | Một trang chính. Các trang phụ của Goal dự phòng (đồng ý cấp quyền, xác nhận ngoài luồng, quản lý kết nối) là route phía client; khi triển khai thật máy chủ file tĩnh phải trả `index.html` cho mọi đường dẫn. |
| Triển khai | Dev: `vite` ở cổng riêng. Thật: thư mục file tĩnh sau reverse proxy, cùng origin với API thì bỏ được CORS. |

Bố trí trang chính:

```
┌───────────────────────────────────────────────────────────┐
│ Trợ lý sửa chữa        [vai trò] [mức tính năng] [Đăng xuất] │
├───────────────────────────────────────────────────────────┤
│ ⓘ Có MCP server cho dịch vụ sửa chữa – Nhấp để cài đặt   ✕ │
├───────────────────────────────────────────────────────────┤
│   Tin nhắn người dùng                                     │
│   Câu trả lời của trợ lý (stream)            👍 👎        │
│   ┌─ Thẻ xác nhận ────────────────────────┐               │
│   │ Ghi chẩn đoán · Phiếu #9001            │               │
│   │ Chẩn đoán / Loại / Chi phí (sửa được)  │               │
│   │ [Xác nhận] [Sửa] [Huỷ]                 │               │
│   └────────────────────────────────────────┘               │
├───────────────────────────────────────────────────────────┤
│ [Gợi ý nhanh] [Gợi ý nhanh]                               │
│ [ Nhập câu hỏi…                                 ] [Gửi]   │
└───────────────────────────────────────────────────────────┘
```

```ts
export interface AssistantPageProps    { controller: AssistantController; }
export interface ConfirmCardProps      { action: PendingAction;
                                         onConfirm(editedArgs?: Record<string, unknown>): void;
                                         onCancel(): void; }
export interface McpInstallNoticeProps { info: McpInstallInfo; onDismiss(): void; }
```
