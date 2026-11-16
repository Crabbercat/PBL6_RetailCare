import { z } from 'zod';
import type { ActionField, UserRole } from '../contract';
import { formatMoney, STATUS_LABELS, statusLabel, type RepairStatus } from './repair';

/**
 * The 9 tools of detailed-spec 5.2, plus the two lookups of P3/P4 (search_customers, search_product_variants) so a
 * technician can create a request (UC-01) without knowing customer_id and variant_id. Field names follow
 * openapi-v1.yaml (snake_case). Schemas never contain identity fields (created_by, updated_by, own customer_id):
 * code fills them from the session, and zod strips them if the model sends them.
 */

export interface ToolContext {
  role: UserRole;
  userId: number;
  customerId: number | null;
}

export interface ApiRequest {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH';
  /** API Gateway service; the path is relative to `/api/v1/<service>`. Default: repair. */
  service?: 'repair' | 'sales' | 'catalog';
  path: string;
  query?: Record<string, string | number>;
  body?: Record<string, unknown>;
}

export interface ActionCard {
  title: string;
  target: string;
  fields: ActionField[];
  statusChange?: { from: string; to: string };
  irreversible: boolean;
}

export interface ToolDef<A = Record<string, unknown>> {
  name: string;
  kind: 'read' | 'write';
  roles: readonly UserRole[];
  description: string;
  schema: z.ZodType<A>;
  /** openapi-v1.yaml operation of a Repair tool; checked by tools.test.ts. Lookups of other services have none. */
  operationId?: string;
  /** Body/query fields filled by code, never by the model. */
  autofill: readonly string[];
  /** Read tools may need several requests; summarize then receives the results in the same order. */
  request(args: A, ctx: ToolContext): ApiRequest | ApiRequest[];
  activity(args: A): string;
  /** Compact the API result before it goes back to the model. */
  summarize(data: unknown, ctx: ToolContext, args: A): unknown;
  /** Write tools: the confirmation card, built only from structured args. */
  card?(args: A, ctx: ToolContext, currentStatus: RepairStatus | null): ActionCard;
  /** Write tools: the repair record whose current status the card should show. */
  recordId?(args: A): number;
  /** Write tools: what to tell the host app after success. */
  changed?(args: A, data: unknown): { kind: 'service_request' | 'repair_record'; id: number };
}

const id = (label: string) => z.number().int().positive().describe(label);
const text = (label: string) => z.string().trim().min(1).describe(label);

type ServiceRequestResult = { request_id: number; customer_id: number; description: string; created_at: string;
  items: { item_id: number; variant_id: number; condition: string; repair_id: number; status: RepairStatus }[] };
type RepairRecordResult = { repair_id: number; item_id: number; technician_id: number | null; status: RepairStatus;
  diagnosis: string | null; type: string | null; cost: number | null; repair_result: string | null; completed_at: string | null };

function summarizeRequest(request: ServiceRequestResult, ctx: ToolContext) {
  return {
    request_id: request.request_id,
    customer_id: ctx.role === 'TECHNICIAN' ? request.customer_id : undefined,
    description: request.description,
    created_at: request.created_at,
    items: request.items?.map((item) => ({
      repair_id: item.repair_id, variant_id: item.variant_id, condition: item.condition,
      status: item.status, status_label: statusLabel(item.status, ctx.role),
    })),
  };
}

function summarizeRecord(record: RepairRecordResult, ctx: ToolContext) {
  return {
    repair_id: record.repair_id,
    status: record.status,
    status_label: statusLabel(record.status, ctx.role),
    technician_id: ctx.role === 'TECHNICIAN' ? record.technician_id : undefined,
    diagnosis: record.diagnosis,
    type: record.type,
    cost: record.cost,
    cost_label: record.cost === null ? null : formatMoney(record.cost),
    repair_result: record.repair_result,
    completed_at: record.completed_at,
  };
}

const customerQuery = (ctx: ToolContext) =>
  (ctx.role === 'CUSTOMER' && ctx.customerId !== null ? { customer_id: ctx.customerId } : undefined);

const label = (status: RepairStatus | null) => (status ? STATUS_LABELS[status] : 'Không rõ');

const recordChanged = <A extends { repair_id: number }>(args: A) => ({ kind: 'repair_record' as const, id: args.repair_id });

const createServiceRequestSchema = z.object({
  customer_id: id('Mã khách hàng mang máy đến'),
  description: text('Mô tả vấn đề khách hàng báo'),
  items: z.array(z.object({
    variant_id: id('Mã biến thể sản phẩm của thiết bị'),
    condition: text('Tình trạng thiết bị khi tiếp nhận'),
  })).min(1).describe('Danh sách thiết bị cần sửa, ít nhất một'),
});

const repairIdSchema = z.object({ repair_id: id('Mã phiếu sửa chữa') });

const recordDiagnosisSchema = z.object({
  repair_id: id('Mã phiếu sửa chữa'),
  diagnosis: text('Kết quả chẩn đoán lỗi'),
  type: z.enum(['WARRANTY', 'REPAIR']).describe('WARRANTY: bảo hành; REPAIR: sửa chữa không bảo hành'),
  cost: z.number().min(0).describe('Chi phí báo cho khách, đơn vị VND'),
});

const updateStatusSchema = z.object({
  repair_id: id('Mã phiếu sửa chữa'),
  status: z.enum(['DIAGNOSING', 'UNREPAIRABLE', 'RETURNED'])
    .describe('DIAGNOSING: nhận việc; UNREPAIRABLE: không sửa được (bắt buộc note); RETURNED: đã trả máy'),
  note: z.string().trim().optional().describe('Ghi chú; bắt buộc khi status là UNREPAIRABLE'),
}).refine((args) => args.status !== 'UNREPAIRABLE' || Boolean(args.note), {
  message: 'note là bắt buộc khi chuyển sang UNREPAIRABLE', path: ['note'],
});

const completeRepairSchema = z.object({
  repair_id: id('Mã phiếu sửa chữa'),
  repair_result: text('Kết quả sửa chữa'),
});

const decisionSchema = z.object({
  repair_id: id('Mã phiếu sửa chữa'),
  decision: z.enum(['APPROVE', 'REJECT']).describe('APPROVE: đồng ý sửa; REJECT: từ chối'),
  note: z.string().trim().optional().describe('Ghi chú của khách, ví dụ lý do từ chối'),
});

const TYPE_OPTIONS = [{ value: 'WARRANTY', label: 'Bảo hành' }, { value: 'REPAIR', label: 'Sửa chữa (không bảo hành)' }];
const STATUS_OPTIONS = [
  { value: 'DIAGNOSING', label: STATUS_LABELS.DIAGNOSING },
  { value: 'UNREPAIRABLE', label: STATUS_LABELS.UNREPAIRABLE },
  { value: 'RETURNED', label: STATUS_LABELS.RETURNED },
];
const DECISION_OPTIONS = [{ value: 'APPROVE', label: 'Đồng ý sửa' }, { value: 'REJECT', label: 'Từ chối' }];
const repairIdField = (value: number): ActionField => ({ key: 'repair_id', label: 'Mã phiếu', value, type: 'number', editable: false, required: true });

const searchSchema = (label: string) => z.object({ keyword: text(label) });

/** Lower case, no Vietnamese diacritics: "Điện thoại" matches "dien thoai". */
export function fold(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
}

type SalesCustomer = { customerId: number; userId: number | null; fullname: string | null; phone: string | null; email: string | null };
type CatalogProduct = { product_id: number; name: string | null; brand: string | null; status: string | null };
type CatalogVariant = { variant_id: number; product_id: number; sku: string | null; name: string | null; status: string | null };

const SEARCH_LIMIT = 10;

/** Variants whose product name, brand, variant name or SKU contain every word of the keyword. */
export function matchVariants(products: CatalogProduct[], variants: CatalogVariant[], keyword: string) {
  const byId = new Map(products.map((product) => [product.product_id, product]));
  const words = fold(keyword).split(/\s+/).filter(Boolean);
  return variants
    .map((variant) => ({ variant, product: byId.get(variant.product_id) }))
    .filter(({ variant, product }) => {
      const haystack = fold([product?.name, product?.brand, variant.name, variant.sku].filter(Boolean).join(' '));
      return words.every((word) => haystack.includes(word));
    })
    .slice(0, SEARCH_LIMIT)
    .map(({ variant, product }) => ({
      variant_id: variant.variant_id,
      product: product?.name ?? null,
      brand: product?.brand ?? null,
      variant: variant.name,
      sku: variant.sku,
    }));
}

function tool<A>(def: ToolDef<A>): ToolDef {
  return def as unknown as ToolDef;
}

export const TOOLS: readonly ToolDef[] = [
  tool({
    name: 'create_service_request',
    kind: 'write',
    roles: ['TECHNICIAN'],
    description: 'Tạo yêu cầu sửa chữa khi tiếp nhận máy của khách (UC-01). Cần mã khách hàng và mã biến thể của từng thiết bị; nếu người dùng chỉ nói tên/số điện thoại khách hoặc tên máy, gọi search_customers và search_product_variants trước để lấy mã.',
    schema: createServiceRequestSchema,
    operationId: 'createServiceRequest',
    autofill: ['created_by'],
    request: (args, ctx) => ({ method: 'POST', path: '/service-requests', body: { created_by: ctx.userId, ...args } }),
    activity: () => 'Tạo yêu cầu sửa chữa',
    summarize: (data, ctx) => summarizeRequest(data as ServiceRequestResult, ctx),
    card: (args) => ({
      title: 'Tạo yêu cầu sửa chữa',
      target: `Khách hàng #${args.customer_id}`,
      fields: [
        { key: 'customer_id', label: 'Mã khách hàng', value: args.customer_id, type: 'number', editable: true, required: true },
        { key: 'description', label: 'Mô tả vấn đề', value: args.description, type: 'longtext', editable: true, required: true },
        { key: 'items', label: 'Thiết bị (mã biến thể | tình trạng)', value: args.items, type: 'list', editable: true, required: true },
      ],
      statusChange: { from: 'Chưa có', to: STATUS_LABELS.RECEIVED },
      irreversible: false,
    }),
    changed: (_args, data) => ({ kind: 'service_request', id: (data as ServiceRequestResult).request_id }),
  }),
  tool({
    name: 'list_service_requests',
    kind: 'read',
    roles: ['TECHNICIAN', 'CUSTOMER'],
    description: 'Liệt kê yêu cầu sửa chữa (khách hàng: chỉ của mình), kèm mã phiếu và trạng thái từng thiết bị (UC-02, UC-07).',
    schema: z.object({}),
    operationId: 'getServiceRequests',
    autofill: ['customer_id'],
    request: (_args, ctx) => ({ method: 'GET', path: '/service-requests', query: customerQuery(ctx) }),
    activity: () => 'Xem danh sách yêu cầu sửa chữa',
    summarize: (data, ctx) => (data as ServiceRequestResult[]).slice(0, 20).map((request) => summarizeRequest(request, ctx)),
  }),
  tool({
    name: 'get_service_request',
    kind: 'read',
    roles: ['TECHNICIAN', 'CUSTOMER'],
    description: 'Xem chi tiết một YÊU CẦU sửa chữa theo request_id và các thiết bị trong đó (UC-02, UC-07). Khi người dùng nói "phiếu <số>" thì đó là repair_id, dùng get_repair_record.',
    schema: z.object({ request_id: id('Mã yêu cầu sửa chữa') }),
    operationId: 'getServiceRequestById',
    autofill: ['customer_id'],
    request: (args, ctx) => ({ method: 'GET', path: `/service-requests/${args.request_id}`, query: customerQuery(ctx) }),
    activity: (args) => `Xem yêu cầu #${args.request_id}`,
    summarize: (data, ctx) => summarizeRequest(data as ServiceRequestResult, ctx),
  }),
  tool({
    name: 'get_repair_record',
    kind: 'read',
    roles: ['TECHNICIAN', 'CUSTOMER'],
    description: 'Xem PHIẾU sửa chữa theo repair_id ("phiếu <số>"): trạng thái, chẩn đoán, chi phí, kết quả (UC-07, UC-08).',
    schema: repairIdSchema,
    operationId: 'getRepairRecordById',
    autofill: ['customer_id'],
    request: (args, ctx) => ({ method: 'GET', path: `/repair-records/${args.repair_id}`, query: customerQuery(ctx) }),
    activity: (args) => `Xem phiếu sửa chữa #${args.repair_id}`,
    summarize: (data, ctx) => summarizeRecord(data as RepairRecordResult, ctx),
  }),
  tool({
    name: 'get_repair_history',
    kind: 'read',
    roles: ['TECHNICIAN'],
    description: 'Xem lịch sử đổi trạng thái của một phiếu sửa chữa (UC-06).',
    schema: repairIdSchema,
    operationId: 'getRepairHistory',
    autofill: [],
    request: (args) => ({ method: 'GET', path: `/repair-records/${args.repair_id}/history` }),
    activity: (args) => `Xem lịch sử phiếu #${args.repair_id}`,
    summarize: (data, ctx) => (data as { status: RepairStatus; updated_by: number; note: string | null; created_at: string }[])
      .map((row) => ({ status: row.status, status_label: statusLabel(row.status, ctx.role), updated_by: row.updated_by, note: row.note, created_at: row.created_at })),
  }),
  tool({
    name: 'search_customers',
    kind: 'read',
    roles: ['TECHNICIAN'],
    description: 'Tìm khách hàng theo tên, số điện thoại hoặc email để lấy customer_id khi tạo yêu cầu sửa chữa. Nhiều kết quả thì hỏi người dùng chọn, không tự đoán.',
    schema: searchSchema('Tên, số điện thoại hoặc email của khách hàng'),
    autofill: [],
    request: (args) => ({ method: 'GET', service: 'sales', path: '/customers', query: { keyword: args.keyword, size: SEARCH_LIMIT } }),
    activity: (args) => `Tìm khách hàng "${args.keyword}"`,
    summarize: (data) => (data as SalesCustomer[]).slice(0, SEARCH_LIMIT).map((customer) => ({
      customer_id: customer.customerId, fullname: customer.fullname, phone: customer.phone, email: customer.email,
    })),
  }),
  tool({
    name: 'search_product_variants',
    kind: 'read',
    roles: ['TECHNICIAN'],
    description: 'Tìm thiết bị theo tên sản phẩm, hãng, phiên bản hoặc SKU để lấy variant_id khi tạo yêu cầu sửa chữa. Nhiều kết quả thì hỏi người dùng chọn, không tự đoán.',
    schema: searchSchema('Tên sản phẩm, hãng, phiên bản hoặc SKU, ví dụ "iPhone 15 128GB"'),
    autofill: [],
    request: () => [
      { method: 'GET', service: 'catalog', path: '/products' },
      { method: 'GET', service: 'catalog', path: '/product_variants' },
    ],
    activity: (args) => `Tìm sản phẩm "${args.keyword}"`,
    summarize: (data, _ctx, args) => {
      const [products, variants] = data as [CatalogProduct[], CatalogVariant[]];
      return matchVariants(products, variants, args.keyword);
    },
  }),
  tool({
    name: 'record_diagnosis',
    kind: 'write',
    roles: ['TECHNICIAN'],
    description: 'Ghi chẩn đoán, loại sửa chữa và chi phí cho phiếu (repair_id) đang Đang chẩn đoán; phiếu chuyển sang Chờ khách hàng xác nhận (UC-03). Gọi khi kỹ thuật viên đưa chẩn đoán và giá; người dùng sẽ xác nhận trên thẻ. "không bảo hành" là REPAIR, "1,5 triệu" là 1500000.',
    schema: recordDiagnosisSchema,
    operationId: 'recordDiagnosis',
    autofill: ['updated_by'],
    request: (args, ctx) => ({ method: 'PUT', path: `/repair-records/${args.repair_id}/diagnosis`, body: { ...args, updated_by: ctx.userId } }),
    activity: (args) => `Ghi chẩn đoán phiếu #${args.repair_id}`,
    summarize: (data, ctx) => summarizeRecord(data as RepairRecordResult, ctx),
    recordId: (args) => args.repair_id,
    card: (args, _ctx, current) => ({
      title: 'Ghi chẩn đoán & báo giá',
      target: `Phiếu sửa chữa #${args.repair_id}`,
      fields: [
        repairIdField(args.repair_id),
        { key: 'diagnosis', label: 'Chẩn đoán', value: args.diagnosis, type: 'longtext', editable: true, required: true },
        { key: 'type', label: 'Loại', value: args.type, type: 'enum', editable: true, required: true, options: TYPE_OPTIONS },
        { key: 'cost', label: 'Chi phí', value: args.cost, type: 'money', editable: true, required: true },
      ],
      statusChange: { from: label(current ?? 'DIAGNOSING'), to: STATUS_LABELS.WAITING_FOR_CUSTOMER_APPROVAL },
      irreversible: false,
    }),
    changed: recordChanged,
  }),
  tool({
    name: 'update_repair_status',
    kind: 'write',
    roles: ['TECHNICIAN'],
    description: 'Đổi trạng thái phiếu: nhận việc (DIAGNOSING), không sửa được (UNREPAIRABLE, bắt buộc note), đã trả máy cho khách (RETURNED) (UC-04). Sửa xong thì dùng complete_repair, không dùng RETURNED. Không dùng để đồng ý hay từ chối thay khách.',
    schema: updateStatusSchema,
    operationId: 'updateRepairStatus',
    autofill: ['updated_by'],
    request: (args, ctx) => ({ method: 'PATCH', path: `/repair-records/${args.repair_id}/status`, body: { ...args, updated_by: ctx.userId } }),
    activity: (args) => `Cập nhật trạng thái phiếu #${args.repair_id}`,
    summarize: (data, ctx) => summarizeRecord(data as RepairRecordResult, ctx),
    recordId: (args) => args.repair_id,
    card: (args, _ctx, current) => ({
      title: 'Cập nhật trạng thái sửa chữa',
      target: `Phiếu sửa chữa #${args.repair_id}`,
      fields: [
        repairIdField(args.repair_id),
        { key: 'status', label: 'Trạng thái mới', value: args.status, type: 'enum', editable: true, required: true, options: STATUS_OPTIONS },
        { key: 'note', label: 'Ghi chú', value: args.note ?? '', type: 'longtext', editable: true, required: args.status === 'UNREPAIRABLE' },
      ],
      statusChange: { from: label(current), to: STATUS_LABELS[args.status] },
      irreversible: args.status === 'UNREPAIRABLE' || args.status === 'RETURNED',
    }),
    changed: recordChanged,
  }),
  tool({
    name: 'complete_repair',
    kind: 'write',
    roles: ['TECHNICIAN'],
    description: 'Hoàn tất sửa chữa ("sửa xong", "đã hoàn thành") và ghi kết quả cho phiếu đang Đang sửa chữa (UC-05).',
    schema: completeRepairSchema,
    operationId: 'completeRepair',
    autofill: ['updated_by'],
    request: (args, ctx) => ({ method: 'PUT', path: `/repair-records/${args.repair_id}/completion`, body: { ...args, updated_by: ctx.userId } }),
    activity: (args) => `Hoàn tất phiếu #${args.repair_id}`,
    summarize: (data, ctx) => summarizeRecord(data as RepairRecordResult, ctx),
    recordId: (args) => args.repair_id,
    card: (args, _ctx, current) => ({
      title: 'Hoàn tất sửa chữa',
      target: `Phiếu sửa chữa #${args.repair_id}`,
      fields: [
        repairIdField(args.repair_id),
        { key: 'repair_result', label: 'Kết quả sửa chữa', value: args.repair_result, type: 'longtext', editable: true, required: true },
      ],
      statusChange: { from: label(current ?? 'REPAIRING'), to: STATUS_LABELS.COMPLETED },
      irreversible: false,
    }),
    changed: recordChanged,
  }),
  tool({
    name: 'submit_customer_decision',
    kind: 'write',
    roles: ['CUSTOMER'],
    description: 'Khách hàng đồng ý (APPROVE) hoặc từ chối (REJECT) sửa chữa khi phiếu đang Chờ khách hàng xác nhận (UC-09). Không hoàn tác được.',
    schema: decisionSchema,
    operationId: 'submitCustomerDecision',
    autofill: ['customer_id'],
    request: (args, ctx) => ({ method: 'POST', path: `/repair-records/${args.repair_id}/decision`, body: { ...args, customer_id: ctx.customerId } }),
    activity: (args) => `Gửi quyết định cho phiếu #${args.repair_id}`,
    summarize: (data, ctx) => summarizeRecord(data as RepairRecordResult, ctx),
    recordId: (args) => args.repair_id,
    card: (args, _ctx, current) => ({
      title: args.decision === 'APPROVE' ? 'Đồng ý sửa chữa' : 'Từ chối sửa chữa',
      target: `Phiếu sửa chữa #${args.repair_id}`,
      fields: [
        repairIdField(args.repair_id),
        { key: 'decision', label: 'Quyết định', value: args.decision, type: 'enum', editable: true, required: true, options: DECISION_OPTIONS },
        { key: 'note', label: 'Ghi chú', value: args.note ?? '', type: 'longtext', editable: true, required: false },
      ],
      statusChange: { from: label(current ?? 'WAITING_FOR_CUSTOMER_APPROVAL'), to: STATUS_LABELS[args.decision === 'APPROVE' ? 'REPAIRING' : 'CANCELLED'] },
      irreversible: true,
    }),
    changed: recordChanged,
  }),
];

export const TOOLS_BY_NAME: ReadonlyMap<string, ToolDef> = new Map(TOOLS.map((def) => [def.name, def]));

/**
 * Tools offered to the model for this user and level (Technician 10, Customer 4).
 * A customer account without a customer profile gets no tools (detailed-spec 5.2).
 * This is a quality filter, not a security boundary.
 */
export function toolsFor(ctx: ToolContext, level: 'OFF' | 'MVP' | 'GOAL_R' | 'GOAL'): ToolDef[] {
  if (level === 'OFF' || level === 'MVP') return [];
  if (ctx.role === 'CUSTOMER' && ctx.customerId === null) return [];
  return TOOLS.filter((def) => def.roles.includes(ctx.role) && (level === 'GOAL' || def.kind === 'read'));
}

/** Ollama/OpenAI function format for bindTools. */
export function toModelTool(def: ToolDef) {
  const parameters = z.toJSONSchema(def.schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
  delete parameters.$schema;
  return { type: 'function' as const, function: { name: def.name, description: def.description, parameters } };
}
