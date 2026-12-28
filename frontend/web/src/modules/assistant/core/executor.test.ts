import { describe, expect, it } from 'vitest';
import { AuthExpiredError, executeTool, lookupSteps } from './executor';
import { fakeHost, json, toolDef } from './testing';

const ctx = { role: 'TECHNICIAN' as const, userId: 7, customerId: null, timeZone: 'Asia/Ho_Chi_Minh' };
const record = { repair_id: 9001, item_id: 1, technician_id: 7, status: 'DIAGNOSING', diagnosis: null, type: null, cost: null, repair_result: null, completed_at: null };
const diagnosis = toolDef('record_diagnosis');
const getRecord = toolDef('get_repair_record');
const args = { repair_id: 9001, diagnosis: 'Hỏng IC nguồn', type: 'REPAIR', cost: 1500000 };

describe('executeTool', () => {
  it('calls the Repair API through the API Gateway with an Idempotency-Key and session identity', async () => {
    const { host, calls } = fakeHost(() => json({ ...record, status: 'WAITING_FOR_CUSTOMER_APPROVAL', cost: 1500000 }));
    const outcome = await executeTool(host, diagnosis, args, ctx, { idempotencyKey: 'key-1' });
    expect(outcome.ok).toBe(true);
    expect(calls[0]).toMatchObject({
      url: 'http://api/api/v1/repair/repair-records/9001/diagnosis',
      method: 'PUT',
      body: { ...args, updated_by: 7 },
    });
    expect(calls[0].headers['idempotency-key']).toBe('key-1');
    expect(outcome.content).toContain('<tool_data>');
    expect(outcome.content).toContain('Awaiting customer approval');
  });

  it('refuses to run a write tool without an Idempotency-Key', async () => {
    const { host } = fakeHost(() => json(record));
    await expect(executeTool(host, diagnosis, args, ctx)).rejects.toThrow('Idempotency-Key');
  });

  it('retries a write once on 5xx with the same key', async () => {
    let attempt = 0;
    const { host, calls } = fakeHost(() => (++attempt === 1 ? json({ code: 'INTERNAL_ERROR' }, 500) : json(record)));
    const outcome = await executeTool(host, diagnosis, args, ctx, { idempotencyKey: 'key-1' });
    expect(outcome.ok).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls.map((call) => call.headers['idempotency-key'])).toEqual(['key-1', 'key-1']);
  });

  it('gives up after one retry on network errors', async () => {
    const { host, calls } = fakeHost(() => { throw new TypeError('offline'); });
    const outcome = await executeTool(host, getRecord, { repair_id: 9001 }, ctx);
    expect(outcome).toMatchObject({ ok: false, status: 0 });
    expect(calls).toHaveLength(2);
  });

  it('does not retry 4xx', async () => {
    const { host, calls } = fakeHost(() => json({ code: 'NOT_FOUND', message: 'Không tìm thấy phiếu sửa chữa' }, 404));
    const outcome = await executeTool(host, getRecord, { repair_id: 1 }, ctx);
    expect(calls).toHaveLength(1);
    expect(outcome).toMatchObject({ ok: false, status: 404, errorCode: 'NOT_FOUND' });
    // Work terms for the model, no HTTP or error codes it could repeat (ADR-019).
    expect(outcome.content).toContain('not found');
    expect(outcome.content).not.toMatch(/404|NOT_FOUND/);
  });

  it('throws AuthExpiredError on 401', async () => {
    const { host } = fakeHost(() => json({ code: 'INVALID_TOKEN' }, 401));
    await expect(executeTool(host, getRecord, { repair_id: 9001 }, ctx)).rejects.toBeInstanceOf(AuthExpiredError);
  });

  it('explains 403 without suggesting a workaround', async () => {
    const { host } = fakeHost(() => json({ code: 'FORBIDDEN', message: 'Không phải là kỹ thuật viên được giao phiếu sửa chữa này' }, 403));
    const outcome = await executeTool(host, diagnosis, args, ctx, { idempotencyKey: 'k' });
    expect(outcome).toMatchObject({ ok: false, status: 403 });
    expect(outcome.content).toContain('do not have permission');
    expect(outcome.content).toContain('Do not retry');
    expect(outcome.content).not.toMatch(/403|FORBIDDEN/);
  });

  it('reads the record again on 409 and lists the valid next steps', async () => {
    const { host, calls } = fakeHost((call) => (call.method === 'PUT'
      ? json({ code: 'INVALID_TRANSITION', message: 'Không thể chuyển' }, 409)
      : json({ ...record, status: 'RECEIVED' })));
    const outcome = await executeTool(host, diagnosis, args, ctx, { idempotencyKey: 'k' });
    expect(calls.map((call) => call.method)).toEqual(['PUT', 'GET']);
    expect(outcome.content).toContain('Received');
    expect(outcome.content).toContain('Diagnosing');
    expect(outcome.content).not.toMatch(/409|INVALID_TRANSITION|RECEIVED|DIAGNOSING/);
  });

  it('names the invalid fields on 422', async () => {
    const { host } = fakeHost(() => json({ code: 'VALIDATION_ERROR', message: 'cost < 0', details: ['cost'] }, 422));
    const outcome = await executeTool(host, diagnosis, args, ctx, { idempotencyKey: 'k' });
    expect(outcome.content).toContain('cost');
  });

  it('runs a lookup of another service through the API Gateway and combines its requests', async () => {
    const lookup = toolDef('search_product_variants');
    const { host, calls } = fakeHost((call) => (call.url.endsWith('/products')
      ? json([{ product_id: 1, name: 'iPhone 15', brand: 'Apple', status: 'ACTIVE' }])
      : json([{ variant_id: 11, product_id: 1, sku: 'IP15-128', name: '128GB', status: 'ACTIVE' }])));
    const outcome = await executeTool(host, lookup, { keyword: 'iphone 128' }, ctx);
    expect(calls.map((call) => call.url)).toEqual(['http://api/api/v1/catalog/products', 'http://api/api/v1/catalog/product_variants']);
    expect(outcome.ok).toBe(true);
    expect(outcome.content).toContain('"variant_id":11');
  });

  it('stops a multi-request lookup at the first error', async () => {
    const lookup = toolDef('search_product_variants');
    const { host, calls } = fakeHost(() => json({ code: 'NOT_FOUND' }, 404));
    const outcome = await executeTool(host, lookup, { keyword: 'iphone' }, ctx);
    expect(calls).toHaveLength(1);
    expect(outcome).toMatchObject({ ok: false, status: 404 });
  });

  describe('names for a service request (ADR-038)', () => {
    const request = { request_id: 9006, customer_id: 2, created_by: 8, description: 'Màn hình sọc', created_at: '2026-11-24T16:14:20Z',
      items: [{ item_id: 1, variant_id: 900011, condition: 'Sọc dọc', repair_id: 7006, status: 'WAITING_FOR_CUSTOMER_APPROVAL' }] };
    const routes = (call: { url: string }) => {
      if (call.url.endsWith('/sales/customers/2')) return json({ customerId: 2, fullname: 'Nguyễn Văn Thử', phone: '0905000111' });
      if (call.url.endsWith('/catalog/product_variants/900011')) return json({ variant_id: 900011, name: 'TestPhone 5 256GB' });
      return json(request);
    };

    it('gives a technician the customer name and the device name', async () => {
      const { host, calls } = fakeHost(routes);
      const outcome = await executeTool(host, toolDef('get_service_request'), { request_id: 9006 }, ctx);
      expect(calls.map((call) => call.url).sort()).toEqual([
        'http://api/api/v1/catalog/product_variants/900011',
        'http://api/api/v1/repair/service-requests/9006',
        'http://api/api/v1/sales/customers/2',
      ]);
      expect(outcome.content).toContain('"customer_name":"Nguyễn Văn Thử"');
      expect(outcome.content).toContain('"device":"TestPhone 5 256GB"');
      expect(outcome.substeps).toEqual([{ label: 'Look up customer name', ok: true }, { label: 'Look up device name', ok: true }]);
    });

    it('looks up each id once for a list', async () => {
      const { host, calls } = fakeHost((call) => (call.url.includes('/service-requests') ? json([request, { ...request, request_id: 9007 }]) : routes(call)));
      await executeTool(host, toolDef('list_service_requests'), {}, ctx);
      expect(calls.filter((call) => call.url.includes('/sales/customers/'))).toHaveLength(1);
      expect(calls.filter((call) => call.url.includes('/product_variants/'))).toHaveLength(1);
      // Two requests of the same customer and device: still one line each, without a count.
    });

    it('does not look up a customer for the customer themself', async () => {
      const { host, calls } = fakeHost(routes, 'CUSTOMER', 2);
      const outcome = await executeTool(host, toolDef('get_service_request'), { request_id: 9006 }, { ...ctx, role: 'CUSTOMER', customerId: 2 });
      expect(calls.some((call) => call.url.includes('/sales/'))).toBe(false);
      expect(outcome.content).not.toContain('customer_name');
      expect(outcome.content).toContain('"device":"TestPhone 5 256GB"');
    });

    it('still answers, without the name, when a lookup fails', async () => {
      const { host } = fakeHost((call) => (call.url.includes('/sales/') ? json({ code: 'FORBIDDEN' }, 403) : routes(call)));
      const outcome = await executeTool(host, toolDef('get_service_request'), { request_id: 9006 }, ctx);
      expect(outcome.ok).toBe(true);
      expect(outcome.content).not.toContain('customer_name');
      expect(outcome.content).toContain('"customer_id":2');
      expect(outcome.substeps).toEqual([{ label: 'Look up customer name (found 0)', ok: false }, { label: 'Look up device name', ok: true }]);
    });

    it('counts several ids in the step label', () => {
      const names = { customers: new Map([[2, 'A'], [3, 'B']]), variants: new Map([[5, 'X']]) };
      expect(lookupSteps({ customers: [2, 3, 2], variants: [5, 6] }, names)).toEqual([
        { label: 'Look up 2 customer names', ok: true },
        { label: 'Look up 2 device names (found 1)', ok: false },
      ]);
      expect(lookupSteps({ customers: [], variants: [] }, names)).toEqual([]);
    });
  });
});
