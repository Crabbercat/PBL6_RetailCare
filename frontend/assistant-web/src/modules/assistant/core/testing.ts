import { AIMessageChunk, type BaseMessage } from '@langchain/core/messages';
import type { AssistantHost, UserRole } from '../contract';
import type { ChatModelLike, ModelFactory } from './controller';

/** Test doubles shared by the core tests. Not exported from the module. */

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
    onAuthExpired: () => { events.authExpired += 1; },
    onDataChanged: (change) => { events.changed.push(change); },
  };
  return { host, calls, events };
}

export type ScriptStep =
  | { text: string }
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

/** Replaces global fetch for Gateway calls (config, consent, events). */
export function stubGatewayFetch(featureLevel = 'GOAL', consent: boolean | null = null) {
  const requests: { url: string; method: string; body?: unknown }[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.endsWith('/config')) return json({ role: 'TECHNICIAN', feature_level: featureLevel, prompt_version: 'v1', consent_notice_version: '1', consent });
    if (url.endsWith('/consent')) return new Response(null, { status: 204 });
    return new Response(null, { status: 202 });
  }) as typeof fetch;
  return { requests, restore: () => { globalThis.fetch = original; } };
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
