import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';
import { TOOLS, toModelTool, toolsFor } from './tools';

/**
 * Keeps the tools in sync with the Repair Service contract (detailed-spec 5.2):
 * path, method, required fields and enums of every tool must match openapi-v1.yaml.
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

const ctx = { role: 'TECHNICIAN' as const, userId: 7, customerId: 42 };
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
};

describe.each(TOOLS.map((def) => [def.name, def] as const))('%s', (_name, def) => {
  const { path, method, operation } = findOperation(def.operationId);
  const args = sampleArgs[def.name];

  it('calls the OpenAPI path and method', () => {
    const request = def.request(def.schema.parse(args) as Record<string, unknown>, ctx);
    expect(request.method).toBe(method);
    const pattern = new RegExp(`^${path.replace(/\{[^}]+\}/g, '[0-9]+')}$`);
    expect(request.path).toMatch(pattern);
    expect((def.kind === 'write')).toBe(method !== 'GET');
  });

  it('covers every required body field with model args or autofill, and nothing else', () => {
    const body = operation.requestBody?.content['application/json']?.schema;
    if (!body) return;
    const { schema } = deref(body, OPENAPI);
    const modelKeys = Object.keys((z.toJSONSchema(def.schema) as { properties?: object }).properties ?? {});
    for (const field of schema.required ?? []) {
      // repair_id in the body comes from the path; the model gives it as an argument.
      expect([...modelKeys, ...def.autofill], `required ${field}`).toContain(field);
    }
    for (const key of [...modelKeys, ...def.autofill]) expect(Object.keys(schema.properties ?? {})).toContain(key);
    for (const key of def.autofill) expect(modelKeys, `${key} must not be a model argument`).not.toContain(key);
  });

  it('uses the same enums as OpenAPI', () => {
    const body = operation.requestBody?.content['application/json']?.schema;
    if (!body) return;
    const { schema } = deref(body, OPENAPI);
    const model = z.toJSONSchema(def.schema) as { properties?: Record<string, { enum?: unknown[] }> };
    for (const [key, prop] of Object.entries(schema.properties ?? {})) {
      if (prop.enum) expect(model.properties?.[key]?.enum, key).toEqual(prop.enum);
    }
  });

  it('autofills identity from the session even if the model sends one', () => {
    const parsed = def.schema.parse({ ...args, created_by: 999, updated_by: 999 }) as Record<string, unknown>;
    expect(parsed.created_by).toBeUndefined();
    expect(parsed.updated_by).toBeUndefined();
    const request = def.request(parsed, ctx);
    if (def.autofill.includes('updated_by')) expect(request.body?.updated_by).toBe(7);
    if (def.autofill.includes('created_by')) expect(request.body?.created_by).toBe(7);
  });

  it('exports a JSON schema for the model', () => {
    const exported = toModelTool(def);
    expect(exported.function.name).toBe(def.name);
    expect(exported.function.parameters.type).toBe('object');
  });
});

describe('toolsFor', () => {
  it('offers 8 tools to a technician and 4 to a customer at GOAL', () => {
    expect(toolsFor(ctx, 'GOAL')).toHaveLength(8);
    expect(toolsFor({ role: 'CUSTOMER', userId: 1, customerId: 42 }, 'GOAL')).toHaveLength(4);
  });

  it('offers only reads at GOAL_R and nothing at MVP', () => {
    expect(toolsFor(ctx, 'GOAL_R').every((def) => def.kind === 'read')).toBe(true);
    expect(toolsFor(ctx, 'MVP')).toHaveLength(0);
  });

  it('offers nothing to a customer account without a customer profile', () => {
    expect(toolsFor({ role: 'CUSTOMER', userId: 1, customerId: null }, 'GOAL')).toHaveLength(0);
  });

  it('requires a note when marking a repair unrepairable', () => {
    const def = TOOLS.find((tool) => tool.name === 'update_repair_status')!;
    expect(def.schema.safeParse({ repair_id: 1, status: 'UNREPAIRABLE' }).success).toBe(false);
    expect(def.schema.safeParse({ repair_id: 1, status: 'UNREPAIRABLE', note: 'cháy main' }).success).toBe(true);
  });

  it('uses the customer id from the session for customer reads and decisions', () => {
    const customer = { role: 'CUSTOMER' as const, userId: 5, customerId: 42 };
    const read = TOOLS.find((tool) => tool.name === 'get_repair_record')!;
    expect(read.request({ repair_id: 9001 }, customer).query).toEqual({ customer_id: 42 });
    expect(read.request({ repair_id: 9001 }, ctx).query).toBeUndefined();
    const decision = TOOLS.find((tool) => tool.name === 'submit_customer_decision')!;
    const parsed = decision.schema.parse({ repair_id: 9001, decision: 'APPROVE', customer_id: 1 }) as Record<string, unknown>;
    expect(decision.request(parsed, customer).body?.customer_id).toBe(42);
  });
});
