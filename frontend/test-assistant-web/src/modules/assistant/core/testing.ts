import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AIMessageChunk, type BaseMessage } from '@langchain/core/messages';
import type { AssistantHost, FeatureLevel, UserRole } from '../contract';
import type { ChatModelLike, ModelFactory } from './controller';
import { buildTools, type ContractTool, type ToolDef } from './tools';

/** Test doubles shared by the core tests. Not exported from the module. */

/**
 * The tool contract the Gateway publishes (it serves the same file through GET /config). Reading it here makes these
 * consumer tests fail when the Gateway offers a tool this app cannot run, or changes arguments under an executor.
 */
export const CONTRACT_FILE = resolve(import.meta.dirname, '../../../../../../backend/assistant-gateway/contract/tools.json');
export const CONTRACT = (JSON.parse(readFileSync(CONTRACT_FILE, 'utf8')) as { tools: ContractTool[] }).tools;

/** What GET /config returns for a role and level: the same selection as the Gateway's toolsFor. */
export function contractFor(role: UserRole, level: FeatureLevel): ContractTool[] {
  if (level !== 'GOAL_R' && level !== 'GOAL') return [];
  return CONTRACT.filter((tool) => tool.roles.includes(role) && (level === 'GOAL' || tool.kind === 'read'));
}

/** A runnable tool (contract + executor) by name. */
export function toolDef(name: string): ToolDef {
  const def = buildTools(CONTRACT).find((tool) => tool.name === name);
  if (!def) throw new Error(`no tool ${name}`);
  return def;
}

export interface ApiCall {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

export type ApiHandler = (call: ApiCall) => Response | Promise<Response>;

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

export function fakeHost(handler: ApiHandler, role: UserRole = 'TECHNICIAN', customerId: number | null = 42) {
  const calls: ApiCall[] = [];
  const events = { authExpired: 0, changed: [] as unknown[] };
  const host: AssistantHost = {
    async apiFetch(input, init = {}) {
      const call = {
        url: input,
        method: init.method ?? 'GET',
        headers: Object.fromEntries(new Headers(init.headers).entries()),
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      };
      calls.push(call);
      return handler(call);
    },
    getAccessToken: async () => 'token',
    user: { userId: 7, roleId: role === 'TECHNICIAN' ? 3 : 4, role, customerId },
    endpoints: { api: 'http://api', assistant: 'http://assistant' },
    timeZone: 'Asia/Ho_Chi_Minh',
    onAuthExpired: () => { events.authExpired += 1; },
    onDataChanged: (change) => { events.changed.push(change); },
  };
  return { host, calls, events };
}

export type ScriptStep =
  | { text: string; doneReason?: string; finalChunk?: string }
  | { toolCalls: { name: string; args: Record<string, unknown>; id?: string }[]; text?: string }
  | { error: Error };

/** Fake chat model that answers each LLM call with the next scripted step. */
export function scriptedModel(steps: ScriptStep[]) {
  const seen: BaseMessage[][] = [];
  let index = 0;
  const model: ChatModelLike = {
    async stream(messages) {
      seen.push(messages);
      const step = steps[index++] ?? { text: '(hết kịch bản)' };
      if ('error' in step) throw step.error;
      return (async function* () {
        const text = step.text ?? '';
        for (const part of text.split(/(?<= )/)) if (part) yield new AIMessageChunk({ content: part });
        if ('finalChunk' in step && step.finalChunk) yield new AIMessageChunk({ content: step.finalChunk });
        if ('doneReason' in step && step.doneReason) yield new AIMessageChunk({ content: '', response_metadata: { done_reason: step.doneReason } });
        if ('toolCalls' in step) {
          yield new AIMessageChunk({
            content: '',
            tool_calls: step.toolCalls.map((call, i) => ({ id: call.id ?? `call-${index}-${i}`, name: call.name, args: call.args, type: 'tool_call' as const })),
          });
        }
      })();
    },
  };
  const factory: ModelFactory = () => model;
  return { factory, seen, calls: () => index };
}

/** Replaces global fetch for Gateway calls (config, consent, events). Set `role` to the role of the test's user. */
export function stubGatewayFetch(featureLevel: FeatureLevel = 'GOAL', consent: boolean | null = null) {
  const requests: { url: string; method: string; headers: Record<string, string>; body?: unknown }[] = [];
  const original = globalThis.fetch;
  const stub = { role: 'TECHNICIAN' as UserRole, requests, restore: () => { globalThis.fetch = original; } };
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({ url, method: init?.method ?? 'GET', headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.endsWith('/config')) {
      return json({ role: stub.role, feature_level: featureLevel, prompt_version: 'v1', consent_notice_version: '1', consent,
        tools: contractFor(stub.role, featureLevel) });
    }
    if (url.endsWith('/consent')) return new Response(null, { status: 204 });
    return new Response(null, { status: 202 });
  }) as typeof fetch;
  return stub;
}

export async function waitFor(check: () => boolean, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > deadline) throw new Error('waitFor timed out');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

export function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    data,
  };
}
