import type { UserRole } from './auth.js';
import type { FeatureLevel } from './config.js';

/**
 * Tool names per role (detailed-spec 5.2, plus the UC-01 lookups of P3/P4). The frontend owns the definitions;
 * the Gateway only drops tools the role/level should not offer to the model.
 * This is a quality filter, not a security boundary: the REST API decides permissions.
 */
const READ_TOOLS: Record<UserRole, readonly string[]> = {
  TECHNICIAN: ['list_service_requests', 'get_service_request', 'get_repair_record', 'get_repair_history',
    'search_customers', 'search_product_variants'],
  CUSTOMER: ['list_service_requests', 'get_service_request', 'get_repair_record'],
};

const WRITE_TOOLS: Record<UserRole, readonly string[]> = {
  TECHNICIAN: ['create_service_request', 'record_diagnosis', 'update_repair_status', 'complete_repair'],
  CUSTOMER: ['submit_customer_decision'],
};

export function allowedToolNames(role: UserRole, level: FeatureLevel): Set<string> {
  if (level === 'GOAL_R') return new Set(READ_TOOLS[role]);
  if (level === 'GOAL') return new Set([...READ_TOOLS[role], ...WRITE_TOOLS[role]]);
  return new Set();
}

interface OllamaTool {
  type: 'function';
  function: { name: string; description?: string; parameters?: unknown };
}

function isOllamaTool(value: unknown): value is OllamaTool {
  const tool = value as OllamaTool;
  return typeof tool === 'object' && tool !== null && tool.type === 'function'
    && typeof tool.function === 'object' && tool.function !== null && typeof tool.function.name === 'string';
}

export function filterTools(tools: unknown, allowed: Set<string>): OllamaTool[] {
  if (!Array.isArray(tools)) return [];
  return tools.filter(isOllamaTool).filter((tool) => allowed.has(tool.function.name))
    .map((tool) => ({ type: 'function', function: { name: tool.function.name, description: tool.function.description, parameters: tool.function.parameters } }));
}
