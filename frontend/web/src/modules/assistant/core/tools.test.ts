import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { CONTRACT, contractFor, toolDef } from './testing';
import { buildTools, EXECUTORS, fold, matchVariants, type ApiRequest, type ContractTool } from './tools';

/**
 * Keeps the Gateway's tool contract and this app's executors in sync with the Repair Service contract (spec 5.2):
 * path, method, required fields and enums of every Repair tool must match openapi-v1.yaml.
 * The lookups of Sales and Catalog (P3/P4) have no operationId and are tested separately.
 */
const OPENAPI = resolve(import.meta.dirname, '../../../../../../backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml');

type Schema = { $ref?: string; required?: string[]; properties?: Record<string, Schema>; enum?: unknown[]; items?: Schema };
type Operation = { operationId: string; parameters?: { name?: string; in?: string; $ref?: string }[]; requestBody?: { content: Record<string, { schema: Schema }> } };

const spec = parse(readFileSync(OPENAPI, 'utf8')) as { paths: Record<string, Record<string, Operation>> };

function deref(schema: Schema, file: string): { schema: Schema; file: string } {
  if (!schema.$ref) return { schema, file };
  const target = join(dirname(file), schema.$ref);
  return deref(parse(readFileSync(target, 'utf8')) as Schema, target);
}

function findOperation(operationId: string) {
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      if (operation.operationId === operationId) return { path, method: method.toUpperCase(), operation };
    }
  }
  throw new Error(`operation ${operationId} not in OpenAPI`);
}

const ctx = { role: 'TECHNICIAN' as const, userId: 7, customerId: 42, timeZone: 'Asia/Ho_Chi_Minh' };

/** Repair tools send exactly one request. */
function single(request: ApiRequest | ApiRequest[]): ApiRequest {
  if (Array.isArray(request)) throw new Error('expected a single request');
  return request;
}

const TOOLS = buildTools(CONTRACT);
const REPAIR_TOOLS = TOOLS.filter((def) => def.operationId);
/** Argument names and JSON Schema of a tool, as the Gateway gives them to the model. */
const parameters = (name: string) => CONTRACT.find((tool) => tool.name === name)!.parameters as { properties?: Record<string, { enum?: unknown[] }> };
const sampleArgs: Record<string, Record<string, unknown>> = {
  create_service_request: { customer_id: 42, description: 'd', items: [{ variant_id: 1503, condition: 'c' }] },
  list_service_requests: {},
  get_service_request: { request_id: 1001 },
  get_repair_record: { repair_id: 9001 },
  get_repair_history: { repair_id: 9001 },
  record_diagnosis: { repair_id: 9001, diagnosis: 'd', type: 'REPAIR', cost: 1 },
  update_repair_status: { repair_id: 9001, status: 'DIAGNOSING' },
  complete_repair: { repair_id: 9001, repair_result: 'r' },
  submit_customer_decision: { repair_id: 9001, decision: 'APPROVE' },
  confirm_device_returned: { repair_id: 9001 },
};

describe.each(REPAIR_TOOLS.map((def) => [def.name, def] as const))('%s', (_name, def) => {
  const { path, method, operation } = findOperation(def.operationId!);
  const args = sampleArgs[def.name];

  it('calls the OpenAPI path and method', () => {
    const request = single(def.request(def.schema.parse(args) as Record<string, unknown>, ctx));
    expect(request.method).toBe(method);
    const pattern = new RegExp(`^${path.replace(/\{[^}]+\}/g, '[0-9]+')}$`);
    expect(request.path).toMatch(pattern);
    expect((def.kind === 'write')).toBe(method !== 'GET');
  });

  it('covers every required body field with model args or autofill, and nothing else', () => {
    const body = operation.requestBody?.content['application/json']?.schema;
    if (!body) return;
    const { schema } = deref(body, OPENAPI);
    const modelKeys = Object.keys(parameters(def.name).properties ?? {});
    for (const field of schema.required ?? []) {
      // repair_id in the body comes from the path; the model gives it as an argument.
      expect([...modelKeys, ...def.autofill], `required ${field}`).toContain(field);
    }
    for (const key of [...modelKeys, ...def.autofill]) expect(Object.keys(schema.properties ?? {})).toContain(key);
    for (const key of def.autofill) expect(modelKeys, `${key} must not be a model argument`).not.toContain(key);
  });

  it('uses enums allowed by OpenAPI', () => {
    const body = operation.requestBody?.content['application/json']?.schema;
    if (!body) return;
    const { schema } = deref(body, OPENAPI);
    const model = parameters(def.name);
    for (const [key, prop] of Object.entries(schema.properties ?? {})) {
      if (!prop.enum || def.autofill.includes(key)) continue;
      const modelEnum = model.properties?.[key]?.enum ?? [];
      expect(modelEnum.length, key).toBeGreaterThan(0);
      for (const value of modelEnum) expect(prop.enum, key).toContain(value);
    }
  });

  it('autofills identity from the session even if the model sends one', () => {
    const parsed = def.schema.parse({ ...args, created_by: 999, updated_by: 999 }) as Record<string, unknown>;
    expect(parsed.created_by).toBeUndefined();
    expect(parsed.updated_by).toBeUndefined();
    const request = single(def.request(parsed, ctx));
    if (def.autofill.includes('updated_by')) expect(request.body?.updated_by).toBe(7);
    if (def.autofill.includes('created_by')) expect(request.body?.created_by).toBe(7);
  });
});

describe('contract and executors', () => {
  it('can run every tool the Gateway offers, and has no executor the contract lacks', () => {
    expect(Object.keys(EXECUTORS).sort()).toEqual(CONTRACT.map((tool) => tool.name).sort());
    expect(TOOLS).toHaveLength(CONTRACT.length);
    expect(contractFor('TECHNICIAN', 'GOAL')).toHaveLength(10);
    expect(contractFor('CUSTOMER', 'GOAL')).toHaveLength(6);
  });

  it('takes name, kind, description and argument rules from the contract', () => {
    const def = toolDef('record_diagnosis');
    const tool = CONTRACT.find((entry) => entry.name === 'record_diagnosis')!;
    expect({ name: def.name, kind: def.kind, description: def.description }).toEqual({ name: tool.name, kind: tool.kind, description: tool.description });
  });

  it('leaves out a tool it cannot run instead of running something unknown', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const unknown: ContractTool = { name: 'delete_everything', kind: 'write', roles: ['TECHNICIAN'], description: 'd', parameters: { type: 'object' } };
    expect(buildTools([unknown, ...contractFor('CUSTOMER', 'GOAL_R')]).map((def) => def.name)).toEqual(['list_service_requests', 'get_service_request', 'get_repair_record', 'get_repair_history']);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('delete_everything'));
    warn.mockRestore();
  });

  it('requires a note when marking a repair unrepairable', () => {
    const def = toolDef('update_repair_status');
    expect(def.schema.safeParse({ repair_id: 1, status: 'UNREPAIRABLE' }).success).toBe(false);
    expect(def.schema.safeParse({ repair_id: 1, status: 'UNREPAIRABLE', note: '  ' }).success).toBe(false);
    expect(def.schema.safeParse({ repair_id: 1, status: 'UNREPAIRABLE', note: 'cháy main' }).success).toBe(true);
    expect(def.schema.safeParse({ repair_id: 1, status: 'DIAGNOSING' }).success).toBe(true);
  });

  it('uses the customer id from the session for customer reads and decisions', () => {
    const customer = { role: 'CUSTOMER' as const, userId: 5, customerId: 42, timeZone: 'Asia/Ho_Chi_Minh' };
    const read = toolDef('get_repair_record');
    expect(single(read.request({ repair_id: 9001 }, customer)).query).toEqual({ customer_id: 42 });
    expect(single(read.request({ repair_id: 9001 }, ctx)).query).toBeUndefined();
    const decision = toolDef('submit_customer_decision');
    const parsed = decision.schema.parse({ repair_id: 9001, decision: 'APPROVE', customer_id: 1 }) as Record<string, unknown>;
    expect(single(decision.request(parsed, customer)).body?.customer_id).toBe(42);
  });
});

describe('lookups for UC-01 (P3/P4)', () => {
  const customers = toolDef('search_customers');
  const variants = toolDef('search_product_variants');

  it('are technician-only reads outside the Repair contract', () => {
    for (const def of [customers, variants]) {
      expect(def.kind).toBe('read');
      expect(CONTRACT.find((tool) => tool.name === def.name)!.roles).toEqual(['TECHNICIAN']);
      expect(def.operationId).toBeUndefined();
    }
    expect(contractFor('CUSTOMER', 'GOAL').map((tool) => tool.name)).not.toContain('search_customers');
  });

  it('searches Sales customers by keyword and returns only what identifies them', () => {
    expect(single(customers.request({ keyword: '0905' }, ctx))).toEqual(
      { method: 'GET', service: 'sales', path: '/customers', query: { keyword: '0905', size: 10 } });
    expect(customers.summarize([{ customerId: 3, userId: 8, fullname: 'Trần B', phone: '0905', email: null, address: 'x' }], ctx, { keyword: '0905' }))
      .toEqual([{ customer_id: 3, fullname: 'Trần B', phone: '0905', email: null }]);
  });

  it('reads products and variants from the catalog and matches every word without diacritics', () => {
    const requests = variants.request({ keyword: 'x' }, ctx) as ApiRequest[];
    expect(requests.map((request) => `${request.service} ${request.path}`)).toEqual(['catalog /products', 'catalog /product_variants']);
    const products = [{ product_id: 1, name: 'Điện thoại iPhone 15', brand: 'Apple', status: 'ACTIVE' },
      { product_id: 2, name: 'Galaxy S24', brand: 'Samsung', status: 'ACTIVE' }];
    const rows = [{ variant_id: 11, product_id: 1, sku: 'IP15-128', name: '128GB Đen', status: 'ACTIVE' },
      { variant_id: 12, product_id: 1, sku: 'IP15-256', name: '256GB Trắng', status: 'ACTIVE' },
      { variant_id: 21, product_id: 2, sku: 'S24-256', name: '256GB', status: 'ACTIVE' }];
    expect(matchVariants(products, rows, 'dien thoai iphone 128').map((row) => row.variant_id)).toEqual([11]);
    expect(matchVariants(products, rows, '256').map((row) => row.variant_id)).toEqual([12, 21]);
    expect(variants.summarize([products, rows], ctx, { keyword: 'samsung' }))
      .toEqual([{ variant_id: 21, product: 'Galaxy S24', brand: 'Samsung', variant: '256GB', sku: 'S24-256' }]);
    expect(fold('Đổi MÀN')).toBe('doi man');
  });
});

describe('what the model gets back (ADR-018, ADR-021, ADR-034)', () => {
  const record = { repair_id: 7006, item_id: 1, technician_id: 7, status: 'WAITING_FOR_CUSTOMER_APPROVAL', diagnosis: 'Hỏng cáp màn hình',
    type: 'REPAIR', cost: 1500000, repair_result: null, completed_at: '2026-11-24T16:14:20.942Z' };

  it('a repair record: label only, who holds it in words, local time', () => {
    const summary = toolDef('get_repair_record').summarize(record, ctx, { repair_id: 7006 });
    expect(summary).toMatchObject({ status_label: 'Chờ khách hàng xác nhận', technician: 'bạn', cost_label: expect.stringMatching(/^1\.500\.000\s₫$/), completed_at: '24/11/2026 23:14' });
    expect(JSON.stringify(summary)).not.toMatch(/WAITING_FOR|technician_id/);
    expect(toolDef('get_repair_record').summarize({ ...record, technician_id: 10 }, ctx, { repair_id: 7006 })).toMatchObject({ technician: 'kỹ thuật viên khác' });
    expect(toolDef('get_repair_record').summarize({ ...record, technician_id: null }, ctx, { repair_id: 7006 })).toMatchObject({ technician: 'chưa có kỹ thuật viên nhận' });
  });

  it('history: who changed each status in words, never a user id', () => {
    const rows = [
      { status: 'RECEIVED', updated_by: 7, note: null, created_at: '2026-11-24T16:14:20Z' },
      { status: 'DIAGNOSING', updated_by: 10, note: null, created_at: '2026-11-24T16:15:00Z' },
      { status: 'REPAIRING', updated_by: 2, note: 'Đồng ý', created_at: '2026-11-24T17:00:00Z' },
    ];
    const summary = toolDef('get_repair_history').summarize(rows, ctx, { repair_id: 7007 }) as Record<string, unknown>[];
    expect(summary).toEqual([
      { status_label: 'Đã tiếp nhận', changed_by: 'bạn', note: null, at: '24/11/2026 23:14' },
      { status_label: 'Đang chẩn đoán', changed_by: 'kỹ thuật viên khác', note: null, at: '24/11/2026 23:15' },
      { status_label: 'Đang sửa chữa', changed_by: 'khách hàng', note: 'Đồng ý', at: '25/11/2026 00:00' },
    ]);
    const customerCtx = { role: 'CUSTOMER' as const, userId: 2, customerId: 1, timeZone: 'Asia/Ho_Chi_Minh' };
    const returnedSummary = toolDef('get_repair_history').summarize([
      { status: 'RETURNED', updated_by: 2, note: null, created_at: '2026-11-24T18:00:00Z' },
      { status: 'RETURNED', updated_by: 0, note: 'Tự động', created_at: '2026-11-25T18:00:00Z' },
    ], customerCtx, { repair_id: 7007 }) as Record<string, unknown>[];
    expect(returnedSummary).toEqual([
      { status_label: 'Đã trả máy', changed_by: 'bạn', note: null, at: '25/11/2026 01:00' },
      { status_label: 'Đã trả máy', changed_by: 'hệ thống', note: 'Tự động', at: '26/11/2026 01:00' },
    ]);
  });

  it('a service request: labels only, local time', () => {
    const request = { request_id: 9006, customer_id: 2, description: 'Màn hình sọc', created_at: '2026-11-24T16:14:20Z',
      items: [{ item_id: 1, variant_id: 900011, condition: 'Sọc dọc', repair_id: 7006, status: 'WAITING_FOR_CUSTOMER_APPROVAL' }] };
    const summary = toolDef('get_service_request').summarize(request, ctx, { request_id: 9006 });
    expect(summary).toMatchObject({ created_at: '24/11/2026 23:14', items: [{ status_label: 'Chờ khách hàng xác nhận' }] });
    expect(JSON.stringify(summary)).not.toContain('WAITING_FOR');
  });

  it('create_service_request card includes looked-up customer and device names', () => {
    const def = toolDef('create_service_request');
    const args = { customer_id: 1, description: 'Không lên nguồn', items: [{ variant_id: 900011, condition: 'Đổ nước' }] };
    expect(def.cardLookups?.(args, ctx)).toEqual({ customers: [1], variants: [900011] });
    const withNames = def.card!(args, ctx, null, {
      customers: new Map([[1, 'Nguyễn Văn Thử']]),
      variants: new Map([[900011, 'TestPhone 5 256GB']]),
    });
    expect(withNames.target).toBe('Nguyễn Văn Thử (#1)');
    expect(withNames.fields).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'customer_name', label: 'Tên khách hàng', value: 'Nguyễn Văn Thử', editable: false }),
      expect.objectContaining({ key: 'device_names', label: 'Tên thiết bị', value: 'TestPhone 5 256GB (#900011) — Đổ nước', editable: false }),
    ]));
    const withoutNames = def.card!(args, ctx, null);
    expect(withoutNames.target).toBe('Khách hàng #1');
    expect(withoutNames.fields.map((f) => f.key)).not.toContain('customer_name');
    expect(withoutNames.fields.map((f) => f.key)).not.toContain('device_names');
  });
});
