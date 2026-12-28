import { describe, expect, it } from 'vitest';
import { argsSchema } from './argsSchema';
import { toolDef } from './testing';

describe('argsSchema', () => {
  const create = toolDef('create_service_request').schema;

  it('trims strings and drops keys the contract does not declare, nested ones too', () => {
    const result = create.safeParse({
      customer_id: 42, description: '  Màn hình sọc  ', created_by: 999,
      items: [{ variant_id: 1503, condition: ' trầy ', repair_id: 1 }],
    });
    expect(result).toEqual({ success: true, data: { customer_id: 42, description: 'Màn hình sọc', items: [{ variant_id: 1503, condition: 'trầy' }] } });
  });

  it('names every problem with its path', () => {
    const result = create.safeParse({ customer_id: 0, description: '   ', items: [] });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues).toEqual([
      { path: ['customer_id'], message: 'must be > 0' },
      { path: ['description'], message: 'cannot be blank' },
      { path: ['items'], message: 'requires at least 1 item' },
    ]);
    expect(create.safeParse({ customer_id: 1.5, description: 'x', items: [{ variant_id: '7', condition: 'c' }] }).success).toBe(false);
    expect(create.safeParse({ description: 'x', items: [{ variant_id: 7, condition: 'c' }] })).toMatchObject({
      success: false, error: { issues: [{ path: ['customer_id'], message: 'required' }] },
    });
  });

  it('checks enums, and if/then rules only when they apply', () => {
    const status = toolDef('update_repair_status').schema;
    expect(status.safeParse({ repair_id: 1, status: 'DONE' })).toMatchObject({ success: false, error: { issues: [{ path: ['status'] }] } });
    expect(status.safeParse({ repair_id: 1, status: 'UNREPAIRABLE' })).toMatchObject({ success: false, error: { issues: [{ path: ['note'], message: 'required' }] } });
    expect(status.safeParse({ repair_id: 1, status: 'DIAGNOSING' }).success).toBe(true);
    expect(status.safeParse({ repair_id: 1, status: 'RETURNED' }).success).toBe(true);
  });

  it('accepts missing arguments as an empty object for tools without any', () => {
    expect(toolDef('list_service_requests').schema.safeParse(undefined)).toEqual({ success: true, data: {} });
  });

  it('throws a readable error from parse', () => {
    const schema = argsSchema({ type: 'object', properties: { n: { type: 'number', minimum: 0 }, ok: { type: 'boolean' } }, required: ['n'] });
    expect(() => schema.parse({ n: -1, ok: 'yes' })).toThrow('n: must be ≥ 0; ok: must be true or false');
    expect(schema.parse({ n: 2 })).toEqual({ n: 2 });
  });
});
