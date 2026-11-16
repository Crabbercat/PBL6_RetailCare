import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Turning the interaction log into a fine-tuning set (detailed-spec 7.2, 7.3): personal data masked, quality labels
 * from the client events, and the "good sample" filter. Also deletion by user_ref and GPU usage for budgeting.
 */

export type Stream = 'conversations' | 'llm_calls' | 'events' | 'ops';
type Json = Record<string, unknown>;

/** Daily JSONL records of a stream, optionally limited to [from, to] (YYYY-MM-DD, inclusive). */
export function readStream(dir: string, stream: Stream, from?: string, to?: string): Json[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((name) => ({ name, day: new RegExp(`^${stream}-(\\d{4}-\\d{2}-\\d{2})\\.jsonl$`).exec(name)?.[1] }))
    .filter((file): file is { name: string; day: string } => Boolean(file.day) && (!from || file.day! >= from) && (!to || file.day! <= to))
    .sort((a, b) => a.day.localeCompare(b.day))
    .flatMap(({ name }) => readFileSync(join(dir, name), 'utf8').split('\n').filter((line) => line.trim())
      .flatMap((line) => { try { return [JSON.parse(line) as Json]; } catch { return []; } }));
}

/* ---------- Personal data ---------- */

const SENSITIVE_KEYS: Record<string, string> = { fullname: '<NAME>', phone: '<PHONE>', email: '<EMAIL>', address: '<ADDRESS>' };

const PATTERNS: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '<EMAIL>'],
  [/\b(?:imei|serial|s\/n|sn)\s*[:#]?\s*[A-Z0-9-]{6,}/gi, '<SERIAL>'],
  [/(?<!\d)\d{15}(?!\d)/g, '<IMEI>'],
  [/(?<![\d])(?:\+84|84|0)(?:[\s.-]?\d){8,10}(?![\d])/g, '<PHONE>'],
  [/\b\d+[A-Za-z]?(?:\/\d+)*\s+(?:đường|phố|ngõ|ngách|hẻm|kiệt)\s+[^\n,.;"]+/giu, '<ADDRESS>'],
];

/** Masks contact data, IMEI/serial numbers, addresses and the given names in free text. */
export function maskText(text: string, names: ReadonlySet<string> = new Set()): string {
  let masked = text;
  for (const name of [...names].sort((a, b) => b.length - a.length)) {
    if (name.trim().length >= 2) masked = masked.split(name).join('<NAME>');
  }
  for (const [pattern, tag] of PATTERNS) masked = masked.replace(pattern, tag);
  return masked;
}

/** Masks structured contact fields (e.g. search_customers results) and collects the names it saw. */
function maskValue(value: unknown, names: Set<string>): unknown {
  if (Array.isArray(value)) return value.map((item) => maskValue(item, names));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => {
      if (key in SENSITIVE_KEYS && typeof inner === 'string' && inner) {
        if (key === 'fullname') names.add(inner);
        return [key, SENSITIVE_KEYS[key]];
      }
      return [key, maskValue(inner, names)];
    }));
  }
  return value;
}

/** Masks the JSON inside <tool_data> blocks first, so names found there are masked everywhere else too. */
function maskToolData(content: string, names: Set<string>): string {
  return content.replace(/<tool_data>\n([\s\S]*?)\n<\/tool_data>/g, (block, json: string) => {
    try {
      return `<tool_data>\n${JSON.stringify(maskValue(JSON.parse(json), names))}\n</tool_data>`;
    } catch {
      return block;
    }
  });
}

interface Message { role: string; content?: string; tool_calls?: { function: { name: string; arguments: unknown } }[]; [key: string]: unknown }

export function maskConversation(messages: Message[]): Message[] {
  const names = new Set<string>();
  const withTools = messages.map((message) => (typeof message.content === 'string' ? { ...message, content: maskToolData(message.content, names) } : message));
  return withTools.map((message) => ({
    ...message,
    ...(typeof message.content === 'string' ? { content: maskText(message.content, names) } : {}),
    ...(message.tool_calls ? { tool_calls: message.tool_calls.map((call) => ({ function: { name: call.function.name, arguments: maskValue(maskArgs(call.function.arguments, names), names) } })) } : {}),
  }));
}

function maskArgs(args: unknown, names: Set<string>): unknown {
  if (typeof args === 'string') return maskText(args, names);
  if (Array.isArray(args)) return args.map((item) => maskArgs(item, names));
  if (args && typeof args === 'object') return Object.fromEntries(Object.entries(args).map(([key, value]) => [key, maskArgs(value, names)]));
  return args;
}

/* ---------- Dataset ---------- */

export interface Labels {
  rating?: 'up' | 'down';
  action?: 'confirmed' | 'edited' | 'cancelled' | 'expired';
  api_status?: number;
  follow_up_seconds?: number;
}

export interface Sample {
  messages: Message[];
  tools: unknown[];
  meta: { correlation_id: string; model: unknown; prompt_version: unknown; kb_version: unknown; role: unknown;
    feature_level: unknown; labels: Labels; good: boolean };
}

function labelsByCall(events: Json[]): Map<string, { labels: Labels; argsAfter?: unknown; tool?: string }> {
  const byCall = new Map<string, { labels: Labels; argsAfter?: unknown; tool?: string }>();
  for (const event of events) {
    const id = typeof event.correlation_id === 'string' ? event.correlation_id : null;
    if (!id) continue;
    const entry = byCall.get(id) ?? { labels: {} };
    if (event.type === 'rating' && (event.rating === 'up' || event.rating === 'down')) entry.labels.rating = event.rating;
    if (event.type === 'action' && typeof event.outcome === 'string') {
      entry.labels.action = event.outcome as Labels['action'];
      entry.tool = typeof event.tool === 'string' ? event.tool : undefined;
      if (event.outcome === 'edited' || event.outcome === 'confirmed') entry.argsAfter = event.args_after;
    }
    if (event.type === 'api_result' && typeof event.status === 'number') entry.labels.api_status = event.status;
    if (event.type === 'follow_up' && typeof event.seconds_since_answer === 'number') entry.labels.follow_up_seconds = event.seconds_since_answer;
    byCall.set(id, entry);
  }
  return byCall;
}

/**
 * Good sample (detailed-spec 7.3): a thumbs-up, or a write that was confirmed and succeeded. A write whose arguments
 * the user edited is good with the edited arguments as the answer. Thumbs-down, cancelled/expired cards and failed
 * API calls are never good.
 */
export function isGood(labels: Labels): boolean {
  if (labels.rating === 'down' || labels.action === 'cancelled' || labels.action === 'expired') return false;
  if (labels.api_status !== undefined && (labels.api_status < 200 || labels.api_status >= 300)) return false;
  if (labels.rating === 'up') return true;
  return (labels.action === 'confirmed' || labels.action === 'edited') && labels.api_status !== undefined;
}

export function buildDataset(calls: Json[], events: Json[], options: { all?: boolean } = {}): Sample[] {
  const labels = labelsByCall(events);
  return calls.flatMap((call) => {
    const id = String(call.correlation_id ?? '');
    const entry = labels.get(id) ?? { labels: {} };
    const good = isGood(entry.labels);
    if (!good && !options.all) return [];
    const response = (call.response ?? {}) as { content?: string; tool_calls?: Message['tool_calls'] };
    const toolCalls = (response.tool_calls ?? []).map((toolCall) => (
      entry.labels.action === 'edited' && toolCall.function.name === entry.tool && entry.argsAfter !== undefined
        ? { function: { name: toolCall.function.name, arguments: entry.argsAfter } }
        : toolCall));
    const answer: Message = { role: 'assistant', content: response.content ?? '', ...(toolCalls.length ? { tool_calls: toolCalls } : {}) };
    return [{
      messages: maskConversation([...((call.messages ?? []) as Message[]), answer]),
      tools: (call.tools ?? []) as unknown[],
      meta: { correlation_id: id, model: call.model, prompt_version: call.prompt_version, kb_version: call.kb_version,
        role: call.role, feature_level: call.feature_level, labels: entry.labels, good },
    }];
  });
}

/* ---------- Deletion and usage ---------- */

/** Removes every log line and the consent record of one user (detailed-spec 7.2). Returns the lines removed. */
export function deleteUser(dir: string, userRef: string): number {
  if (!existsSync(dir)) return 0;
  let removed = 0;
  for (const name of readdirSync(dir).filter((file) => file.endsWith('.jsonl'))) {
    const path = join(dir, name);
    const lines = readFileSync(path, 'utf8').split('\n').filter((line) => line.trim());
    const kept = lines.filter((line) => { try { return (JSON.parse(line) as Json).user_ref !== userRef; } catch { return true; } });
    if (kept.length !== lines.length) {
      removed += lines.length - kept.length;
      writeFileSync(path, kept.length ? `${kept.join('\n')}\n` : '');
    }
  }
  const consentFile = join(dir, 'consent.json');
  if (existsSync(consentFile)) {
    const consent = JSON.parse(readFileSync(consentFile, 'utf8')) as Record<string, unknown>;
    if (userRef in consent) {
      delete consent[userRef];
      writeFileSync(consentFile, JSON.stringify(consent, null, 2));
    }
  }
  return removed;
}

export interface DayUsage { day: string; calls: number; degraded: number; gpu_seconds: number; avg_latency_ms: number }

/** Estimated GPU time per day from the ops log (detailed-spec 9.4.2). */
export function usageByDay(ops: Json[]): DayUsage[] {
  const days = new Map<string, { calls: number; degraded: number; gpu: number; latency: number }>();
  for (const record of ops) {
    if (record.kind !== 'llm_call' || typeof record.at !== 'string') continue;
    const day = record.at.slice(0, 10);
    const entry = days.get(day) ?? { calls: 0, degraded: 0, gpu: 0, latency: 0 };
    entry.calls += 1;
    if (record.degraded === true) entry.degraded += 1;
    entry.gpu += typeof record.gpu_ms === 'number' ? record.gpu_ms : 0;
    entry.latency += typeof record.latency_ms === 'number' ? record.latency_ms : 0;
    days.set(day, entry);
  }
  return [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, entry]) => ({
    day, calls: entry.calls, degraded: entry.degraded,
    gpu_seconds: Math.round(entry.gpu / 1000), avg_latency_ms: entry.calls ? Math.round(entry.latency / entry.calls) : 0,
  }));
}
