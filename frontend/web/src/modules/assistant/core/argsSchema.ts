/**
 * Validates tool arguments against the JSON Schema of the Gateway's tool contract (GET /config), before any API call.
 * Covers the subset the contract uses: object (properties, required), string (minLength, maxLength, pattern),
 * integer/number (minimum, maximum, exclusiveMinimum, exclusiveMaximum), boolean, array (items, minItems, maxItems),
 * enum, const and if/then/else. Strings are trimmed, and keys the schema does not declare are dropped, so identity
 * fields the model might send (created_by, updated_by, customer_id) never reach a request.
 * Same result shape as zod's safeParse, which the agent graph and the controller already use.
 */

export interface JsonSchema {
  type?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: unknown[];
  const?: unknown;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  minItems?: number;
  maxItems?: number;
  if?: JsonSchema;
  then?: JsonSchema;
  else?: JsonSchema;
}

export interface Issue {
  path: PropertyKey[];
  message: string;
}

export type ParseResult =
  | { success: true; data: Record<string, unknown> }
  | { success: false; error: { issues: Issue[] } };

export interface ArgsSchema {
  safeParse(value: unknown): ParseResult;
  parse(value: unknown): Record<string, unknown>;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Returns the cleaned value (trimmed strings, undeclared keys dropped) and appends problems to `issues`. */
function check(value: unknown, schema: JsonSchema, path: PropertyKey[], issues: Issue[]): unknown {
  const fail = (message: string) => { issues.push({ path, message }); return value; };
  let out = value;
  if (schema.type === 'object' || schema.properties) {
    if (!isObject(value)) return fail('phải là object');
    const cleaned: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(schema.properties ?? {})) {
      if (value[key] !== undefined) cleaned[key] = check(value[key], child, [...path, key], issues);
    }
    out = cleaned;
  } else if (schema.type === 'array') {
    if (!Array.isArray(value)) return fail('phải là danh sách');
    if (schema.minItems !== undefined && value.length < schema.minItems) fail(`cần ít nhất ${schema.minItems} phần tử`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) fail(`tối đa ${schema.maxItems} phần tử`);
    out = schema.items ? value.map((item, i) => check(item, schema.items!, [...path, i], issues)) : value;
  } else if (schema.type === 'string') {
    if (typeof value !== 'string') return fail('phải là chuỗi');
    const text = value.trim();
    if (schema.minLength !== undefined && text.length < schema.minLength) fail(schema.minLength === 1 ? 'không được để trống' : `cần ít nhất ${schema.minLength} ký tự`);
    if (schema.maxLength !== undefined && text.length > schema.maxLength) fail(`tối đa ${schema.maxLength} ký tự`);
    if (schema.pattern !== undefined && !new RegExp(schema.pattern, 'u').test(text)) fail('không đúng định dạng');
    out = text;
  } else if (schema.type === 'integer' || schema.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fail('phải là số');
    if (schema.type === 'integer' && !Number.isInteger(value)) fail('phải là số nguyên');
    if (schema.minimum !== undefined && value < schema.minimum) fail(`phải ≥ ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) fail(`phải ≤ ${schema.maximum}`);
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) fail(`phải > ${schema.exclusiveMinimum}`);
    if (schema.exclusiveMaximum !== undefined && value >= schema.exclusiveMaximum) fail(`phải < ${schema.exclusiveMaximum}`);
  } else if (schema.type === 'boolean') {
    if (typeof value !== 'boolean') return fail('phải là true hoặc false');
  }
  if (schema.enum && !schema.enum.includes(out)) fail(`phải là một trong: ${schema.enum.join(', ')}`);
  if ('const' in schema && out !== schema.const) fail(`phải là ${String(schema.const)}`);
  if (isObject(out)) {
    for (const key of schema.required ?? []) if (out[key] === undefined) issues.push({ path: [...path, key], message: 'bắt buộc' });
  }
  if (schema.if) {
    // The branch only adds checks (e.g. a required note); the value keeps the shape cleaned above.
    const branch = matches(out, schema.if) ? schema.then : schema.else;
    if (branch) check(out, branch, path, issues);
  }
  return out;
}

/** Whether `value` satisfies `schema` (used for `if`). */
function matches(value: unknown, schema: JsonSchema): boolean {
  const issues: Issue[] = [];
  check(value, schema, [], issues);
  return issues.length === 0;
}

export function argsSchema(parameters: JsonSchema): ArgsSchema {
  const safeParse = (value: unknown): ParseResult => {
    const issues: Issue[] = [];
    const data = check(value ?? {}, parameters, [], issues);
    return issues.length ? { success: false, error: { issues } } : { success: true, data: data as Record<string, unknown> };
  };
  return {
    safeParse,
    parse(value) {
      const result = safeParse(value);
      if (!result.success) throw new Error(result.error.issues.map((issue) => `${issue.path.map(String).join('.') || '(gốc)'}: ${issue.message}`).join('; '));
      return result.data;
    },
  };
}
