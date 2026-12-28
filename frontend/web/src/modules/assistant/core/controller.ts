import {
  AIMessage, AIMessageChunk, HumanMessage, ToolMessage, mapChatMessagesToStoredMessages, mapStoredMessagesToChatMessages,
  type BaseMessage, type StoredMessage,
} from '@langchain/core/messages';
import type { ToolCall } from '@langchain/core/messages/tool';
import type {
  AssistantController, AssistantError, AssistantHost, AssistantSnapshot, ChatMessage, FeatureLevel, PendingAction,
} from '../contract';
import { AuthExpiredError, currentStatus, executeTool, lookUpNames } from './executor';
import { turnMetrics } from './metrics';
import { createChatFetch, EmptyReplyError, fetchConfig, fetchQueueStatus, GatewayError, postEvent, putConsent, toAssistantError, type ChatFetchHooks } from './gateway';
import { buildAgentGraph, CONFIRM_NODE, confirmableCall, pendingToolCalls, type AgentGraph, type Decision } from './graph';
import { buildTools, type ContractTool, type ToolContext, type ToolDef } from './tools';

export const CONFIRMATION_TTL_MS = 10 * 60 * 1000;
const STORAGE_PREFIX = 'assistant:conversation:';

/** Minimal surface of the chat model (ChatOllama satisfies it). The Gateway adds the tools, so none are bound here. */
export interface ChatModelLike {
  stream(messages: BaseMessage[], options?: { signal?: AbortSignal }): Promise<AsyncIterable<AIMessageChunk>>;
}

export type ModelFactory = (input: {
  host: AssistantHost;
  fetch: typeof fetch;
}) => ChatModelLike;

export interface CreateAssistantOptions {
  /** Defaults to ChatOllama pointed at the Assistant Gateway. Tests inject a fake. */
  createModel: ModelFactory;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  now?: () => number;
}

interface Persisted {
  conversationId: string;
  chat: ChatMessage[];
  lc: StoredMessage[];
}

const uuid = () => crypto.randomUUID();
const isoNow = (now: () => number) => new Date(now()).toISOString();

class ValidationError extends Error {}

export function createAssistantController(host: AssistantHost, options: CreateAssistantOptions): AssistantController {
  const now = options.now ?? Date.now;
  const storage = options.storage === undefined ? safeSessionStorage() : options.storage;
  const storageKey = `${STORAGE_PREFIX}${host.user.userId}`;
  const ctx: ToolContext = { role: host.user.role, userId: host.user.userId, customerId: host.user.customerId, timeZone: host.timeZone };

  const restored = load(storage, storageKey);
  let conversationId = restored?.conversationId ?? uuid();
  let snapshot: AssistantSnapshot = {
    status: 'thinking',
    featureLevel: 'MVP',
    messages: restored?.chat ?? [],
    pendingAction: null,
    consent: null,
    error: null,
    mcp: null,
  };
  const listeners = new Set<() => void>();
  let disposed = false;
  let configured: FeatureLevel = 'MVP';
  let correlationId: string | null = null;
  /** Gateway correlation id of the LLM call behind each answer, so ratings label the right call (detailed-spec 7.1). */
  const correlationByMessage = new Map<string, string>();
  let lastAnswerAt: number | null = null;
  let turnAbort: AbortController | null = null;
  let expiryTimer: ReturnType<typeof setTimeout> | null = null;
  let queuePollTimer: ReturnType<typeof setInterval> | null = null;
  let lastUserMessageId: string | null = null;
  let lastSentText: string | null = null;
  let pendingArgs: Record<string, unknown> | null = null;
  let pendingCallId: string | null = null;

  /** Messages to seed a fresh LangGraph thread with (after reload, stop, error or expiry). */
  let seed: BaseMessage[] = restored ? mapStoredMessagesToChatMessages(restored.lc) : [];
  let threadId = uuid();
  let threadSeeded = false;
  let graph: AgentGraph;
  let offered = new Map<string, ToolDef>();
  let model: ChatModelLike | null = null;
  let streamingId: string | null = null;

  const set = (patch: Partial<AssistantSnapshot>) => {
    if (disposed) return;
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener());
  };
  const addMessage = (message: ChatMessage) => set({ messages: [...snapshot.messages, message] });
  const updateMessage = (id: string, update: (message: ChatMessage) => ChatMessage) =>
    set({ messages: snapshot.messages.map((message) => (message.id === id ? update(message) : message)) });
  const removeMessage = (id: string) => set({ messages: snapshot.messages.filter((message) => message.id !== id) });

  // A customer account without a customer profile gets no tools (detailed-spec 5.2).
  const toolsOff = ctx.role === 'CUSTOMER' && ctx.customerId === null;
  const chatHooks: ChatFetchHooks = {
    conversationId: () => conversationId,
    toolsOff: () => toolsOff,
    onResponse: (info) => {
      correlationId = info.correlationId;
      if (info.featureLevel && info.featureLevel !== snapshot.featureLevel) set({ featureLevel: info.featureLevel });
    },
  };
  const chatFetch = createChatFetch(host, chatHooks);

  /** The tools of the Gateway's contract (GET /config) that this app can run. */
  function configureTools(contract: ContractTool[]) {
    offered = new Map(buildTools(toolsOff ? [] : contract).map((def) => [def.name, def]));
    model = options.createModel({ host, fetch: chatFetch });
  }

  async function callModel(messages: BaseMessage[]): Promise<AIMessage> {
    set({ status: 'thinking' });
    let full: AIMessageChunk | null = null;
    let lastText = '';
    const id = uuid();
    const startedAt = now();
    let firstTextAt: number | null = null;
    streamingId = null;
    for await (const chunk of await model!.stream(messages, { signal: turnAbort?.signal })) {
      full = full ? full.concat(chunk) : chunk;
      const text = typeof chunk.content === 'string' ? chunk.content : '';
      if (!text) continue;
      lastText = text;
      firstTextAt ??= now();
      if (!streamingId) {
        streamingId = id;
        addMessage({ id, kind: 'assistant', text: '', streaming: true, createdAt: isoNow(now) });
        if (correlationId) correlationByMessage.set(id, correlationId);
        set({ status: 'streaming' });
      }
      updateMessage(id, (message) => (message.kind === 'assistant' ? { ...message, text: message.text + text } : message));
    }
    if (streamingId) {
      updateMessage(streamingId, (message) => (message.kind === 'assistant' ? { ...message, streaming: false } : message));
      lastAnswerAt = now();
    }
    const doneReason = (full?.response_metadata as { done_reason?: string } | undefined)?.done_reason;
    // No text and no tool call: say so instead of showing nothing (ADR-035).
    if (!streamingId && !full?.tool_calls?.length) throw new EmptyReplyError(doneReason);
    // The Gateway cut a reply that recited the rules and sent the refusal as its last chunk: show and keep only the
    // refusal, not the part already shown (ADR-017).
    const guarded = doneReason === 'guard' ? lastText.trim() : null;
    if (guarded !== null && streamingId) {
      updateMessage(streamingId, (message) => (message.kind === 'assistant' ? { ...message, text: guarded } : message));
    }
    if (streamingId) {
      const metrics = turnMetrics(full?.response_metadata, startedAt, firstTextAt, now(), correlationByMessage.get(streamingId) ?? correlationId);
      updateMessage(streamingId, (message) => (message.kind === 'assistant' ? { ...message, metrics } : message));
    }
    streamingId = null;
    return new AIMessage({
      id,
      content: guarded ?? (typeof full?.content === 'string' ? full.content : ''),
      tool_calls: full?.tool_calls ?? [],
    });
  }

  async function runRead(def: ToolDef, args: Record<string, unknown>) {
    set({ status: 'calling_tool' });
    const activityId = uuid();
    addMessage({ id: activityId, kind: 'tool_activity', label: def.activity(args), state: 'running' });
    try {
      const outcome = await executeTool(host, def, args, ctx, { signal: turnAbort?.signal });
      const display = outcome.ok && def.display ? def.display(outcome.data, ctx) : undefined;
      updateMessage(activityId, (message) => ({
        ...message, state: outcome.ok ? 'done' : 'failed', ...(display ? { display } : {}), ...(outcome.substeps?.length ? { substeps: outcome.substeps } : {}),
      } as ChatMessage));
      postEvent(host, { type: 'api_result', conversation_id: conversationId, correlation_id: correlationId, tool: def.name, status: outcome.status });
      return outcome;
    } catch (error) {
      updateMessage(activityId, (message) => ({ ...message, state: 'failed' } as ChatMessage));
      throw error;
    }
  }

  async function runWrite(def: ToolDef, args: Record<string, unknown>, call: ToolCall, idempotencyKey: string) {
    set({ status: 'calling_tool' });
    const actionId = call.id ?? def.name;
    const outcome = await executeTool(host, def, args, ctx, { idempotencyKey, signal: turnAbort?.signal });
    addMessage({
      id: uuid(), kind: 'action_result', actionId, outcome: outcome.ok ? 'succeeded' : 'failed',
      summary: outcome.ok ? `${def.activity(args)}: successful` : `${def.activity(args)}: failed. Check the record before trying again.`,
    });
    postEvent(host, {
      type: 'api_result', conversation_id: conversationId, correlation_id: correlationId, tool: def.name,
      status: outcome.status, idempotency_key: idempotencyKey,
    });
    if (outcome.ok && def.changed) host.onDataChanged?.(def.changed(args, outcome.data));
    return outcome;
  }

  graph = buildAgentGraph({ tools: () => offered, callModel, runRead, runWrite });
  const graphConfig = () => ({ configurable: { thread_id: threadId } });

  function persist(messages: BaseMessage[]) {
    if (!storage) return;
    const data: Persisted = { conversationId, chat: snapshot.messages, lc: mapChatMessagesToStoredMessages(messages) };
    try { storage.setItem(storageKey, JSON.stringify(data)); } catch { /* storage full or blocked: not critical */ }
  }

  /** Start a new LangGraph thread that continues from `messages` (used after stop, errors, expiry). */
  function reseed(messages: BaseMessage[]) {
    seed = messages;
    threadId = uuid();
    threadSeeded = false;
    persist(messages);
  }

  function clearQueuePoll() {
    if (queuePollTimer) { clearInterval(queuePollTimer); queuePollTimer = null; }
  }

  function startQueuePoll(reason: 'user_limit' | 'queue_full') {
    clearQueuePoll();
    set({ queueBlocked: reason });
    const pollMs = 3_000;
    queuePollTimer = setInterval(() => {
      if (disposed) { clearQueuePoll(); return; }
      void fetchQueueStatus(host).then((st) => {
        const unblocked = reason === 'user_limit'
          ? st.user_pending < st.resume_below_per_user && !st.queue_full
          : !st.queue_full;
        if (unblocked) {
          clearQueuePoll();
          set({ queueBlocked: null });
        }
      }).catch(() => undefined);
    }, pollMs);
  }

  function clearPending() {
    if (expiryTimer) clearTimeout(expiryTimer);
    expiryTimer = null;
    pendingArgs = null;
    pendingCallId = null;
  }

  async function threadMessages(): Promise<BaseMessage[]> {
    if (!threadSeeded) return seed;
    return (await graph.getState(graphConfig())).values.messages ?? [];
  }

  async function run(input: Parameters<AgentGraph['invoke']>[0]) {
    turnAbort = new AbortController();
    set({ error: null, status: 'thinking' });
    try {
      await graph.invoke(input, { ...graphConfig(), signal: turnAbort.signal });
      threadSeeded = true;
      const state = await graph.getState(graphConfig());
      const messages = state.values.messages ?? [];
      persist(messages);
      if (state.next.includes(CONFIRM_NODE)) {
        await showConfirmation(messages);
        return;
      }
      if (state.values.halted === 'loop_limit') {
        reseed(withoutDanglingCalls(messages));
        set({ status: 'idle', error: { code: 'LOOP_LIMIT', message: 'This request requires too many steps. Please split it into smaller questions.', retryable: false } });
        return;
      }
      set({ status: 'idle' });
    } catch (error) {
      threadSeeded = true;
      const messages = withoutDanglingCalls(await threadMessages().catch(() => seed));
      if (streamingId) updateMessage(streamingId, (message) => (message.kind === 'assistant' ? { ...message, streaming: false } : message));
      reseed(messages);
      if (turnAbort.signal.aborted) {
        set({ status: 'idle' });
        return;
      }
      if (error instanceof GatewayError && error.code === 'DUPLICATE_REQUEST') {
        const dropId = lastUserMessageId;
        lastUserMessageId = null;
        if (dropId) removeMessage(dropId);
        set({ status: 'idle', error: null });
        return;
      }
      if (error instanceof GatewayError && (error.code === 'QUEUE_USER_LIMIT' || error.code === 'QUEUE_FULL')) {
        addMessage({ id: uuid(), kind: 'assistant', text: error.message, streaming: false, createdAt: isoNow(now) });
        set({ status: 'idle', error: null });
        startQueuePoll(error.code === 'QUEUE_USER_LIMIT' ? 'user_limit' : 'queue_full');
        return;
      }
      if (error instanceof GatewayError && error.code === 'QUEUE_EXPIRED') {
        addMessage({ id: uuid(), kind: 'assistant', text: error.message, streaming: false, createdAt: isoNow(now) });
        set({ status: 'idle', error: null, retryText: lastSentText });
        return;
      }
      const mapped: AssistantError = error instanceof AuthExpiredError
        ? { code: 'AUTH_EXPIRED', message: 'Your session has expired. Please sign in again.', retryable: false }
        : toAssistantError(error);
      if (mapped.code === 'AUTH_EXPIRED') host.onAuthExpired?.();
      set({ status: 'idle', error: mapped, retryText: mapped.retryable ? lastSentText : null });
    } finally {
      turnAbort = null;
    }
  }

  async function showConfirmation(messages: BaseMessage[]) {
    const call = confirmableCall(pendingToolCalls(messages), offered)!;
    const def = offered.get(call.name)!;
    const args = def.schema.parse(call.args) as Record<string, unknown>;
    const [status, names] = await Promise.all([
      def.recordId ? currentStatus(host, def.recordId(args), ctx) : Promise.resolve(null),
      def.cardLookups ? lookUpNames(host, def.cardLookups(args, ctx)) : Promise.resolve(undefined),
    ]);
    const card = def.card!(args, ctx, status, names);
    const action: PendingAction = {
      id: call.id ?? uuid(),
      tool: def.name,
      ...card,
      expiresAt: new Date(now() + CONFIRMATION_TTL_MS).toISOString(),
    };
    pendingArgs = args;
    pendingCallId = action.id;
    expiryTimer = setTimeout(() => void expirePending(), CONFIRMATION_TTL_MS);
    set({ status: 'awaiting_confirmation', pendingAction: action });
  }

  /** The card is void after 10 minutes, a new message, stop or reset (detailed-spec 5.5). No LLM call. */
  async function expirePending() {
    const action = snapshot.pendingAction;
    if (!action) return;
    clearPending();
    const messages = await graph.getState(graphConfig()).then((state) => state.values.messages ?? []);
    const answers = pendingToolCalls(messages).map((call) => new ToolMessage({
      content: 'The confirmation expired. The action was NOT performed. Offer it again if the user still wants it.',
      tool_call_id: call.id ?? call.name, name: call.name,
    }));
    reseed([...messages, ...answers]);
    addMessage({ id: uuid(), kind: 'action_result', actionId: action.id, outcome: 'expired', summary: `${action.title}: confirmation expired` });
    postEvent(host, { type: 'action', conversation_id: conversationId, correlation_id: correlationId, tool: action.tool, outcome: 'expired' });
    set({ pendingAction: null, status: 'idle' });
  }

  async function resume(decision: Decision) {
    clearPending();
    set({ pendingAction: null, status: 'calling_tool' });
    await graph.updateState(graphConfig(), { decision });
    await run(null);
  }

  async function init() {
    try {
      const config = await fetchConfig(host);
      configured = config.feature_level;
      if (configured === 'OFF') {
        set({ status: 'unavailable', featureLevel: 'OFF', consent: config.consent, error: { code: 'UNAVAILABLE', message: 'Steve is currently disabled.', retryable: false } });
        return false;
      }
      configureTools(config.tools);
      set({ status: 'idle', featureLevel: configured, consent: config.consent, error: null });
      return true;
    } catch (error) {
      const mapped = toAssistantError(error);
      if (mapped.code === 'AUTH_EXPIRED') host.onAuthExpired?.();
      set({ status: 'unavailable', error: mapped });
      return false;
    }
  }
  const ready = init();

  return {
    getSnapshot: () => snapshot,

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async send(text) {
      const message = text.trim();
      if (disposed || !message || snapshot.queueBlocked) return;
      await ready;
      if (snapshot.status === 'unavailable' && snapshot.error?.retryable && !(await init())) return;
      if (snapshot.status === 'awaiting_confirmation') await expirePending();
      if (snapshot.status !== 'idle') throw new Error(`Cannot send while ${snapshot.status}`);
      if (snapshot.featureLevel !== configured) set({ featureLevel: configured });
      set({ retryText: null });
      // Asking again right after an answer is a quality signal (detailed-spec 7.1); the export decides how to use it.
      if (lastAnswerAt !== null && snapshot.messages.at(-1)?.kind === 'assistant') {
        postEvent(host, { type: 'follow_up', conversation_id: conversationId, correlation_id: correlationId,
          seconds_since_answer: Math.round((now() - lastAnswerAt) / 1000) });
      }
      const userMsgId = uuid();
      lastUserMessageId = userMsgId;
      lastSentText = message;
      addMessage({ id: userMsgId, kind: 'user', text: message, createdAt: isoNow(now) });
      const human = new HumanMessage(message);
      const messages = threadSeeded ? [human] : [...seed, human];
      await run({ messages, iteration: 0, halted: null, decision: null });
    },

    async retryLast() {
      const text = snapshot.retryText;
      if (!text || snapshot.queueBlocked) return;
      await this.send(text);
    },

    stop() {
      if (snapshot.status === 'awaiting_confirmation') {
        void expirePending();
        return;
      }
      turnAbort?.abort();
    },

    reset() {
      turnAbort?.abort();
      clearPending();
      clearQueuePoll();
      try { storage?.removeItem(storageKey); } catch { /* ignore */ }
      conversationId = uuid();
      seed = [];
      threadId = uuid();
      threadSeeded = false;
      lastUserMessageId = null;
      lastSentText = null;
      set({
        messages: [], pendingAction: null, error: null, queueBlocked: null, retryText: null,
        status: snapshot.status === 'unavailable' ? 'unavailable' : 'idle', featureLevel: configured,
      });
    },

    async confirmAction(actionId, editedArgs) {
      const action = snapshot.pendingAction;
      if (!action || action.id !== actionId || actionId !== pendingCallId || !pendingArgs) throw new Error('This confirmation is no longer valid.');
      if (Date.parse(action.expiresAt) <= now()) {
        await expirePending();
        throw new Error('This confirmation has expired.');
      }
      const def = offered.get(action.tool)!;
      const merged = { ...pendingArgs, ...(editedArgs ?? {}) };
      const parsed = def.schema.safeParse(merged);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.issues.map((issue) => `${issue.path.map(String).join('.')}: ${issue.message}`).join('; '));
      }
      const edited = editedArgs !== undefined && JSON.stringify(parsed.data) !== JSON.stringify(pendingArgs);
      postEvent(host, {
        type: 'action', conversation_id: conversationId, correlation_id: correlationId, tool: action.tool,
        outcome: edited ? 'edited' : 'confirmed', args_before: pendingArgs, args_after: parsed.data,
      });
      // Generated at click time; a retry inside executeTool reuses it (detailed-spec 5.5).
      await resume({ kind: 'confirm', args: parsed.data as Record<string, unknown>, idempotencyKey: uuid() });
    },

    cancelAction(actionId) {
      const action = snapshot.pendingAction;
      if (!action || action.id !== actionId) return;
      addMessage({ id: uuid(), kind: 'action_result', actionId, outcome: 'cancelled', summary: `${action.title}: cancelled` });
      postEvent(host, { type: 'action', conversation_id: conversationId, correlation_id: correlationId, tool: action.tool, outcome: 'cancelled', args_before: pendingArgs });
      void resume({ kind: 'cancel' });
    },

    rate(messageId, rating, reason) {
      updateMessage(messageId, (message) => (message.kind === 'assistant' ? { ...message, rating } : message));
      postEvent(host, {
        type: 'rating', conversation_id: conversationId, correlation_id: correlationByMessage.get(messageId) ?? null,
        message_id: messageId, rating, reason,
      });
      persistChatOnly();
    },

    async setConsent(granted) {
      await putConsent(host, granted);
      set({ consent: granted });
    },

    dispose() {
      turnAbort?.abort();
      clearPending();
      clearQueuePoll();
      listeners.clear();
      disposed = true;
    },
  };

  function persistChatOnly() {
    void threadMessages().then(persist).catch(() => undefined);
  }
}

/** Drops a trailing AI message whose tool calls never got an answer (stopped or failed turn). */
function withoutDanglingCalls(messages: BaseMessage[]): BaseMessage[] {
  const pending = pendingToolCalls(messages);
  if (!pending.length) return messages;
  let end = messages.length;
  while (end > 0 && ToolMessage.isInstance(messages[end - 1])) end -= 1;
  return messages.slice(0, end - 1);
}

function load(storage: CreateAssistantOptions['storage'], key: string): Persisted | null {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return null;
    const data = JSON.parse(raw) as Persisted;
    data.chat = data.chat.map((message) => (message.kind === 'assistant' ? { ...message, streaming: false } : message))
      .map((message) => (message.kind === 'tool_activity' && message.state === 'running' ? { ...message, state: 'failed' } : message));
    return data;
  } catch {
    return null;
  }
}

function safeSessionStorage(): Storage | null {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; }
}

