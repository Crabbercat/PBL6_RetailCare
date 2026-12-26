import type { ActionField, ToolDisplay, UserRole } from '../contract';
import { argsSchema, type ArgsSchema, type JsonSchema } from './argsSchema';
import { formatMoney, formatTime, STATUS_LABELS, statusLabel, type RepairStatus } from './repair';

/**
 * What each tool does and which arguments it takes is the Gateway's tool contract (backend/assistant-gateway/
 * contract/tools.json): the Gateway gives it to the model and to this app (GET /config), and ignores any tools a client
 * sends. This file only knows how to RUN a tool: the API request, the summary sent back to the model and the
 * confirmation card. Field names follow openapi-v1.yaml (snake_case). Identity fields (created_by, updated_by, own
 * customer_id) are never model arguments: code fills them from the session, and the validator drops them if sent.
 */

export interface ToolContext {
  role: UserRole;
  userId: number;
  customerId: number | null;
  /** IANA time zone for the times given to the model (ADR-034). */
  timeZone: string;
}

export interface ApiRequest {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH';
  /** API Gateway service; the path is relative to `/api/v1/<service>`. Default: repair. */
  service?: 'repair' | 'sales' | 'catalog';
  path: string;
  query?: Record<string, string | number>;
  body?: Record<string, unknown>;
}

/** Ids to name: customers in Sales, product variants in the catalog. */
export interface Lookups {
  customers: number[];
  variants: number[];
}

/** The names found for Lookups; an id that could not be read is simply missing. */
export interface Names {
  customers: ReadonlyMap<number, string>;
  variants: ReadonlyMap<number, string>;
}

export const NO_NAMES: Names = { customers: new Map(), variants: new Map() };

export interface ActionCard {
  title: string;
  target: string;
  fields: ActionField[];
  statusChange?: { from: string; to: string };
  irreversible: boolean;
}

/** One tool of the Gateway's contract, as GET /config returns it for this user and level. */
export interface ContractTool {
  name: string;
  kind: 'read' | 'write';
  roles: readonly UserRole[];
  description: string;
  parameters: JsonSchema;
}

/** How this app runs a tool; keyed by the contract's tool name. */
export interface ToolExecutor<A = Record<string, unknown>> {
  /** openapi-v1.yaml operation of a Repair tool; checked by tools.test.ts. Lookups of other services have none. */
  operationId?: string;
  /** Body/query fields filled by code, never by the model. */
  autofill: readonly string[];
  /** Read tools may need several requests; summarize then receives the results in the same order. */
  request(args: A, ctx: ToolContext): ApiRequest | ApiRequest[];
  activity(args: A): string;
  /** Read tools: ids in the result whose names the executor looks up before summarize (ADR-038). */
  lookups?(data: unknown, ctx: ToolContext): Lookups;
  /** Compact the API result before it goes back to the model. `names` holds the names found for `lookups`. */
  summarize(data: unknown, ctx: ToolContext, args: A, names?: Names): unknown;
  /** Write tools: ids in the args whose names should be looked up for the confirmation card. */
  cardLookups?(args: A, ctx: ToolContext): Lookups;
  /** Write tools: the confirmation card, built only from structured args and optional looked-up names. */
  card?(args: A, ctx: ToolContext, currentStatus: RepairStatus | null, names?: Names): ActionCard;
  /** Write tools: the repair record whose current status the card should show. */
  recordId?(args: A): number;
  /** Read tools that show their result themselves (e.g. a timeline), from the raw API data (ADR-033). */
  display?(data: unknown, ctx: ToolContext): ToolDisplay;
  /** Write tools: what to tell the host app after success. */
  changed?(args: A, data: unknown): { kind: 'service_request' | 'repair_record'; id: number };
}

type ServiceRequestResult = { request_id: number; customer_id: number; description: string; created_at: string;
  items: { item_id: number; variant_id: number; condition: string; repair_id: number; status: RepairStatus; handed_over_at?: string | null }[] };
type RepairRecordResult = { repair_id: number; item_id: number; technician_id: number | null; status: RepairStatus;
  diagnosis: string | null; type: string | null; cost: number | null; repair_result: string | null; completed_at: string | null; handed_over_at?: string | null };

// What the model gets back (docs/chatbot/ADR.md): status labels only, no codes (ADR-018); who did something as
// "bạn" / "kỹ thuật viên khác" / "khách hàng", never a user id, since no API gives staff names (ADR-021); times in
// the page's time zone (ADR-034).

/** Who holds a repair record, as the technician asking sees it. */
function technicianLabel(technicianId: number | null, ctx: ToolContext): string {
  if (technicianId === null) return 'chưa có kỹ thuật viên nhận';
  return technicianId === ctx.userId ? 'bạn' : 'kỹ thuật viên khác';
}

/** Who made a status change. Only the customer approves or rejects, so those rows are the customer's. */
function changedByLabel(status: RepairStatus, updatedBy: number, ctx: ToolContext): string {
  if (status === 'RETURNED') {
    if (updatedBy === 0) return 'hệ thống';
    return ctx.role === 'CUSTOMER' ? 'bạn' : 'khách hàng';
  }
  if (status === 'REPAIRING' || status === 'CANCELLED') return ctx.role === 'CUSTOMER' ? 'bạn' : 'khách hàng';
  if (ctx.role === 'TECHNICIAN' && updatedBy === ctx.userId) return 'bạn';
  return ctx.role === 'CUSTOMER' ? 'kỹ thuật viên' : 'kỹ thuật viên khác';
}

type HistoryRow = { status: RepairStatus; updated_by: number; note: string | null; created_at: string };

/** Status changes of a repair record, oldest first, as both the model and the timeline see them. */
function historySteps(data: unknown, ctx: ToolContext): ToolDisplay['steps'] {
  return (data as HistoryRow[]).map((row) => ({
    label: statusLabel(row.status), by: changedByLabel(row.status, row.updated_by, ctx), at: formatTime(row.created_at, ctx.timeZone), note: row.note,
  }));
}

/**
 * Repair only gives ids: the executor looks up the customer's name (Sales, technicians only, since a customer only
 * sees their own requests) and the device name (catalog), so the model can say them without another tool call
 * (ADR-038). Staff names have no API, so technicians stay "bạn" / "kỹ thuật viên khác" (ADR-021).
 */
function requestLookups(requests: ServiceRequestResult[], ctx: ToolContext): Lookups {
  return {
    customers: ctx.role === 'TECHNICIAN' ? requests.map((request) => request.customer_id) : [],
    variants: requests.flatMap((request) => request.items?.map((item) => item.variant_id) ?? []),
  };
}

function summarizeRequest(request: ServiceRequestResult, ctx: ToolContext, names: Names = NO_NAMES) {
  return {
    request_id: request.request_id,
    customer_id: ctx.role === 'TECHNICIAN' ? request.customer_id : undefined,
    customer_name: ctx.role === 'TECHNICIAN' ? names.customers.get(request.customer_id) : undefined,
    description: request.description,
    created_at: formatTime(request.created_at, ctx.timeZone),
    items: request.items?.map((item) => ({
      repair_id: item.repair_id, variant_id: item.variant_id, device: names.variants.get(item.variant_id), condition: item.condition,
      status_label: statusLabel(item.status),
    })),
  };
}

function summarizeRecord(record: RepairRecordResult, ctx: ToolContext) {
  return {
    repair_id: record.repair_id,
    status_label: statusLabel(record.status),
    technician: ctx.role === 'TECHNICIAN' ? technicianLabel(record.technician_id, ctx) : undefined,
    diagnosis: record.diagnosis,
    type: record.type,
    cost: record.cost,
    cost_label: record.cost === null ? null : formatMoney(record.cost),
    repair_result: record.repair_result,
    completed_at: formatTime(record.completed_at, ctx.timeZone),
    ...(record.handed_over_at ? { handed_over_at: formatTime(record.handed_over_at, ctx.timeZone) } : {}),
  };
}

const customerQuery = (ctx: ToolContext) =>
  (ctx.role === 'CUSTOMER' && ctx.customerId !== null ? { customer_id: ctx.customerId } : undefined);

const label = (status: RepairStatus | null) => (status ? STATUS_LABELS[status] : 'Không rõ');

const recordChanged = <A extends { repair_id: number }>(args: A) => ({ kind: 'repair_record' as const, id: args.repair_id });

type CreateArgs = { customer_id: number; description: string; items: { variant_id: number; condition: string }[] };
type RequestIdArgs = { request_id: number };
type RepairIdArgs = { repair_id: number };
type DiagnosisArgs = { repair_id: number; diagnosis: string; type: 'WARRANTY' | 'REPAIR'; cost: number };
type StatusArgs = { repair_id: number; status: 'DIAGNOSING' | 'UNREPAIRABLE' | 'RETURNED'; note?: string };
type CompleteArgs = { repair_id: number; repair_result: string };
type DecisionArgs = { repair_id: number; decision: 'APPROVE' | 'REJECT'; note?: string };
type SearchArgs = { keyword: string };

const TYPE_OPTIONS = [{ value: 'WARRANTY', label: 'Bảo hành' }, { value: 'REPAIR', label: 'Sửa chữa (không bảo hành)' }];
const STATUS_OPTIONS = [
  { value: 'DIAGNOSING', label: STATUS_LABELS.DIAGNOSING },
  { value: 'UNREPAIRABLE', label: STATUS_LABELS.UNREPAIRABLE },
  { value: 'RETURNED', label: STATUS_LABELS.RETURNED },
];
const DECISION_OPTIONS = [{ value: 'APPROVE', label: 'Đồng ý sửa' }, { value: 'REJECT', label: 'Từ chối' }];
const repairIdField = (value: number): ActionField => ({ key: 'repair_id', label: 'Mã phiếu', value, type: 'number', editable: false, required: true });

/** Lower case, no Vietnamese diacritics: "Điện thoại" matches "dien thoai". */
export function fold(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
}

type SalesCustomer = { customerId: number; userId: number | null; fullname: string | null; phone: string | null; email: string | null };
type CatalogProduct = { product_id: number; name: string | null; brand: string | null; status: string | null };
type CatalogVariant = { variant_id: number; product_id: number; sku: string | null; name: string | null; status: string | null };

const SEARCH_LIMIT = 10;
const LIST_LIMIT = 20;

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

function executor<A>(def: ToolExecutor<A>): ToolExecutor {
  return def as unknown as ToolExecutor;
}

export const EXECUTORS: Readonly<Record<string, ToolExecutor>> = {
  create_service_request: executor<CreateArgs>({
    operationId: 'createServiceRequest',
    autofill: ['created_by'],
    request: (args, ctx) => ({ method: 'POST', path: '/service-requests', body: { ...args, created_by: ctx.userId } }),
    activity: () => 'Tạo yêu cầu sửa chữa',
    summarize: (data, ctx) => summarizeRequest(data as ServiceRequestResult, ctx),
    cardLookups: (args) => ({ customers: [args.customer_id], variants: args.items.map((item) => item.variant_id) }),
    card: (args, _ctx, _current, names = NO_NAMES) => {
      const customerName = names.customers.get(args.customer_id);
      const hasDeviceNames = args.items.some((item) => names.variants.has(item.variant_id));
      const deviceSummary = args.items
        .map((item) => {
          const device = names.variants.get(item.variant_id);
          return device ? `${device} (#${item.variant_id}) — ${item.condition}` : `#${item.variant_id} — ${item.condition}`;
        })
        .join('\n');
      return {
        title: 'Tạo yêu cầu sửa chữa',
        target: customerName ? `${customerName} (#${args.customer_id})` : `Khách hàng #${args.customer_id}`,
        fields: [
          ...(customerName ? [{ key: 'customer_name', label: 'Tên khách hàng', value: customerName, type: 'text' as const, editable: false, required: false }] : []),
          { key: 'customer_id', label: 'Mã khách hàng', value: args.customer_id, type: 'number', editable: true, required: true },
          { key: 'description', label: 'Mô tả vấn đề', value: args.description, type: 'longtext', editable: true, required: true },
          ...(hasDeviceNames ? [{ key: 'device_names', label: 'Tên thiết bị', value: deviceSummary, type: 'longtext' as const, editable: false, required: false }] : []),
          { key: 'items', label: 'Thiết bị (mã biến thể | tình trạng)', value: args.items, type: 'list', editable: true, required: true },
        ],
        statusChange: { from: 'Chưa có', to: STATUS_LABELS.RECEIVED },
        irreversible: false,
      };
    },
    changed: (_args, data) => ({ kind: 'service_request', id: (data as ServiceRequestResult).request_id }),
  }),
  list_service_requests: executor<Record<string, never>>({
    operationId: 'getServiceRequests',
    autofill: ['customer_id'],
    request: (_args, ctx) => ({ method: 'GET', path: '/service-requests', query: customerQuery(ctx) }),
    activity: () => 'Xem danh sách yêu cầu sửa chữa',
    lookups: (data, ctx) => requestLookups((data as ServiceRequestResult[]).slice(0, LIST_LIMIT), ctx),
    summarize: (data, ctx, _args, names) => (data as ServiceRequestResult[]).slice(0, LIST_LIMIT).map((request) => summarizeRequest(request, ctx, names)),
  }),
  get_service_request: executor<RequestIdArgs>({
    operationId: 'getServiceRequestById',
    autofill: ['customer_id'],
    request: (args, ctx) => ({ method: 'GET', path: `/service-requests/${args.request_id}`, query: customerQuery(ctx) }),
    activity: (args) => `Xem yêu cầu #${args.request_id}`,
    lookups: (data, ctx) => requestLookups([data as ServiceRequestResult], ctx),
    summarize: (data, ctx, _args, names) => summarizeRequest(data as ServiceRequestResult, ctx, names),
  }),
  get_repair_record: executor<RepairIdArgs>({
    operationId: 'getRepairRecordById',
    autofill: ['customer_id'],
    request: (args, ctx) => ({ method: 'GET', path: `/repair-records/${args.repair_id}`, query: customerQuery(ctx) }),
    activity: (args) => `Xem phiếu sửa chữa #${args.repair_id}`,
    summarize: (data, ctx) => summarizeRecord(data as RepairRecordResult, ctx),
  }),
  get_repair_history: executor<RepairIdArgs>({
    operationId: 'getRepairHistory',
    autofill: [],
    request: (args) => ({ method: 'GET', path: `/repair-records/${args.repair_id}/history` }),
    activity: (args) => `Xem lịch sử phiếu #${args.repair_id}`,
    summarize: (data, ctx) => historySteps(data, ctx).map((step) => ({ status_label: step.label, changed_by: step.by, note: step.note, at: step.at })),
    display: (data, ctx) => ({ kind: 'timeline', steps: historySteps(data, ctx) }),
  }),
  search_customers: executor<SearchArgs>({
    autofill: [],
    request: (args) => ({ method: 'GET', service: 'sales', path: '/customers', query: { keyword: args.keyword, size: SEARCH_LIMIT } }),
    activity: (args) => `Tìm khách hàng "${args.keyword}"`,
    summarize: (data) => (data as SalesCustomer[]).slice(0, SEARCH_LIMIT).map((customer) => ({
      customer_id: customer.customerId, fullname: customer.fullname, phone: customer.phone, email: customer.email,
    })),
  }),
  search_product_variants: executor<SearchArgs>({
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
  record_diagnosis: executor<DiagnosisArgs>({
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
  update_repair_status: executor<StatusArgs>({
    operationId: 'updateRepairStatus',
    autofill: ['updated_by'],
    request: (args, ctx) => ({ method: 'PATCH', path: `/repair-records/${args.repair_id}/status`, body: { ...args, updated_by: ctx.userId } }),
    activity: (args) => `Cập nhật trạng thái phiếu #${args.repair_id}`,
    summarize: (data, ctx) => summarizeRecord(data as RepairRecordResult, ctx),
    recordId: (args) => args.repair_id,
    card: (args, _ctx, current) => ({
      title: args.status === 'RETURNED' ? 'Xác nhận bàn giao máy (chờ khách xác nhận)' : 'Cập nhật trạng thái sửa chữa',
      target: `Phiếu sửa chữa #${args.repair_id}`,
      fields: [
        repairIdField(args.repair_id),
        { key: 'status', label: 'Trạng thái mới', value: args.status, type: 'enum', editable: true, required: true, options: STATUS_OPTIONS },
        { key: 'note', label: 'Ghi chú', value: args.note ?? '', type: 'longtext', editable: true, required: args.status === 'UNREPAIRABLE' },
      ],
      statusChange: {
        from: label(current),
        to: args.status === 'RETURNED' ? 'Chờ khách hàng xác nhận đã nhận máy' : STATUS_LABELS[args.status],
      },
      irreversible: args.status === 'UNREPAIRABLE',
    }),
    changed: recordChanged,
  }),
  complete_repair: executor<CompleteArgs>({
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
  submit_customer_decision: executor<DecisionArgs>({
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
  confirm_device_returned: executor<{ repair_id: number; note?: string }>({
    operationId: 'updateRepairStatus',
    autofill: ['updated_by', 'status'],
    request: (args, ctx) => ({ method: 'PATCH', path: `/repair-records/${args.repair_id}/status`, body: { ...args, status: 'RETURNED', updated_by: ctx.userId } }),
    activity: (args) => `Xác nhận đã nhận máy phiếu #${args.repair_id}`,
    summarize: (data, ctx) => summarizeRecord(data as RepairRecordResult, ctx),
    recordId: (args) => args.repair_id,
    card: (args, _ctx, current) => ({
      title: 'Xác nhận đã nhận máy',
      target: `Phiếu sửa chữa #${args.repair_id}`,
      fields: [
        repairIdField(args.repair_id),
        { key: 'note', label: 'Ghi chú', value: args.note ?? '', type: 'longtext', editable: true, required: false },
      ],
      statusChange: { from: label(current ?? 'COMPLETED'), to: STATUS_LABELS.RETURNED },
      irreversible: true,
    }),
    changed: recordChanged,
  }),
};

/** A contract tool this app can run: the Gateway's definition plus the local executor and argument validator. */
export interface ToolDef extends ToolExecutor {
  name: string;
  kind: 'read' | 'write';
  description: string;
  schema: ArgsSchema;
}

/**
 * Joins the contract tools of this user and level (GET /config) with their executors. A tool this app cannot run is
 * left out, so a call to it is answered "not available" instead of running something unknown.
 */
export function buildTools(contract: readonly ContractTool[]): ToolDef[] {
  return contract.flatMap((tool) => {
    const run = EXECUTORS[tool.name];
    if (!run) {
      console.warn(`[assistant] tool ${tool.name} of the Gateway contract has no executor in this app`);
      return [];
    }
    return [{ ...run, name: tool.name, kind: tool.kind, description: tool.description, schema: argsSchema(tool.parameters) }];
  });
}
