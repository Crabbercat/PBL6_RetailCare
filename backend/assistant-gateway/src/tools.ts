import { readFileSync } from 'node:fs';
import type { UserRole } from './auth.js';
import type { FeatureLevel } from './config.js';
import { ConfigError } from './configError.js';

/**
 * The tool contract (detailed-spec 5.2, plus the UC-01 lookups of P3/P4) is owned by the Gateway: `toolsFile`
 * (contract/tools.json) says what each tool does and what arguments it takes. The Gateway alone decides which tools
 * the model sees, and ignores any tools a client sends, so a client cannot rewrite a description or a schema.
 * The browser gets the same definitions from GET /config, validates arguments against them and runs the API calls.
 * This is a quality boundary, not a security one: the REST API decides permissions.
 */
export interface ContractTool {
  name: string;
  kind: 'read' | 'write';
  roles: UserRole[];
  description: string;
  /** JSON Schema (type "object") of the arguments. */
  parameters: Record<string, unknown>;
}

const ROLES: readonly UserRole[] = ['TECHNICIAN', 'CUSTOMER'];
const FIELDS = ['name', 'kind', 'roles', 'description', 'parameters'];

/** Reads and checks the contract; every problem is reported at once, so the Gateway never starts on a bad one. */
export function loadToolContract(file: string): ContractTool[] {
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new ConfigError([`${file}: không đọc được (${(error as Error).message})`]);
  }
  const tools = (json as { tools?: unknown })?.tools;
  if (!Array.isArray(tools)) throw new ConfigError([`${file}: phải là { "tools": [...] }`]);
  const problems: string[] = [];
  const names = new Set<string>();
  tools.forEach((raw, i) => {
    const tool = raw as Record<string, unknown>;
    const where = `${file}: tools[${i}]${typeof tool?.name === 'string' ? ` (${tool.name})` : ''}`;
    if (typeof tool !== 'object' || tool === null) return problems.push(`${where} phải là object`);
    for (const key of Object.keys(tool).filter((key) => !FIELDS.includes(key))) problems.push(`${where}: khóa lạ "${key}"`);
    if (typeof tool.name !== 'string' || !/^[a-z][a-z0-9_]*$/.test(tool.name)) problems.push(`${where}: "name" phải là snake_case`);
    else if (names.has(tool.name)) problems.push(`${where}: trùng tên`);
    else names.add(tool.name);
    if (tool.kind !== 'read' && tool.kind !== 'write') problems.push(`${where}: "kind" phải là read hoặc write`);
    if (!Array.isArray(tool.roles) || !tool.roles.length || !tool.roles.every((role) => ROLES.includes(role as UserRole))) {
      problems.push(`${where}: "roles" phải là mảng khác rỗng gồm ${ROLES.join(', ')}`);
    }
    if (typeof tool.description !== 'string' || !tool.description.trim()) problems.push(`${where}: "description" phải là chuỗi không rỗng`);
    const parameters = tool.parameters as Record<string, unknown> | undefined;
    if (typeof parameters !== 'object' || parameters === null || parameters.type !== 'object') {
      problems.push(`${where}: "parameters" phải là JSON Schema có "type": "object"`);
    }
    return undefined;
  });
  if (problems.length) throw new ConfigError(problems);
  return tools as ContractTool[];
}

/** Tools the model may see for this role and level: read tools at GOAL_R, read and write tools at GOAL, none below. */
export function toolsFor(contract: readonly ContractTool[], role: UserRole, level: FeatureLevel): ContractTool[] {
  if (level !== 'GOAL_R' && level !== 'GOAL') return [];
  return contract.filter((tool) => tool.roles.includes(role) && (level === 'GOAL' || tool.kind === 'read'));
}

/** Ollama `tools` entry. */
export function toOllamaTool(tool: ContractTool) {
  return { type: 'function' as const, function: { name: tool.name, description: tool.description, parameters: tool.parameters } };
}
