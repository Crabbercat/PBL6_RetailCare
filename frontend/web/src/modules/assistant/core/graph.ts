import { AIMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import type { ToolCall } from '@langchain/core/messages/tool';
import { Annotation, END, MemorySaver, MessagesAnnotation, START, StateGraph } from '@langchain/langgraph/web';
import type { ToolOutcome } from './executor';
import type { ToolDef } from './tools';

export const MAX_LLM_CALLS_PER_TURN = 6;
export const CONFIRM_NODE = 'confirm';

/** Set by the controller (from a button click) right before resuming at the confirm node. */
export type Decision =
  | { kind: 'confirm'; args: Record<string, unknown>; idempotencyKey: string }
  | { kind: 'cancel' };

export const AgentState = Annotation.Root({
  ...MessagesAnnotation.spec,
  iteration: Annotation<number>({ reducer: (_old, next) => next, default: () => 0 }),
  decision: Annotation<Decision | null>({ reducer: (_old, next) => next, default: () => null }),
  halted: Annotation<'loop_limit' | null>({ reducer: (_old, next) => next, default: () => null }),
});

export type AgentStateValue = typeof AgentState.State;

export interface GraphDeps {
  /** Tools offered to the model this turn (role + feature level). */
  tools(): ReadonlyMap<string, ToolDef>;
  callModel(messages: BaseMessage[]): Promise<AIMessage>;
  runRead(def: ToolDef, args: Record<string, unknown>, call: ToolCall): Promise<ToolOutcome>;
  runWrite(def: ToolDef, args: Record<string, unknown>, call: ToolCall, idempotencyKey: string): Promise<ToolOutcome>;
}

/** Tool calls of the last AI message that have no ToolMessage answer yet. */
export function pendingToolCalls(messages: BaseMessage[]): ToolCall[] {
  let index = messages.length - 1;
  const answered = new Set<string>();
  while (index >= 0 && ToolMessage.isInstance(messages[index])) {
    answered.add((messages[index] as ToolMessage).tool_call_id);
    index -= 1;
  }
  const last = messages[index];
  if (!last || !AIMessage.isInstance(last)) return [];
  return (last.tool_calls ?? []).filter((call) => !call.id || !answered.has(call.id));
}

/** A write call that passes its schema: it must wait for the user's confirmation. */
export function confirmableCall(calls: ToolCall[], tools: ReadonlyMap<string, ToolDef>): ToolCall | undefined {
  return calls.find((call) => {
    const def = tools.get(call.name);
    return def?.kind === 'write' && def.schema.safeParse(call.args).success;
  });
}

function toolMessage(call: ToolCall, content: string): ToolMessage {
  return new ToolMessage({ content, tool_call_id: call.id ?? call.name, name: call.name });
}

function validationMessage(error: { issues: { path: PropertyKey[]; message: string }[] }): string {
  const issues = error.issues.map((issue) => `${issue.path.map(String).join('.') || '(root)'}: ${issue.message}`).join('; ');
  return `Invalid arguments. No request was sent: ${issues}. Correct the arguments or ask the user for clarification.`;
}

export function buildAgentGraph(deps: GraphDeps) {
  const route = (state: AgentStateValue) => {
    if (state.halted) return END;
    const last = state.messages.at(-1);
    if (!last) return END;
    const pending = pendingToolCalls(state.messages);
    if (pending.length) {
      // Reads and invalid calls first; then confirmable writes, one card at a time.
      const tools = deps.tools();
      return pending.some((call) => !confirmableCall([call], tools)) ? 'read_tools' : CONFIRM_NODE;
    }
    if (AIMessage.isInstance(last)) return END;
    return 'agent';
  };

  const agent = async (state: AgentStateValue) => {
    if (state.iteration >= MAX_LLM_CALLS_PER_TURN) return { halted: 'loop_limit' as const };
    const reply = await deps.callModel(state.messages);
    return { messages: [reply], iteration: state.iteration + 1 };
  };

  /** Everything except confirmable write calls: reads run (in parallel), invalid calls get an error back. */
  const readTools = async (state: AgentStateValue) => {
    const tools = deps.tools();
    const pending = pendingToolCalls(state.messages);
    const confirmable = new Set(pending.filter((call) => confirmableCall([call], tools)));
    const messages = await Promise.all(pending.filter((call) => !confirmable.has(call)).map(async (call) => {
      const def = tools.get(call.name);
    if (!def) return toolMessage(call, `Tool ${call.name} is unavailable or not allowed for this user.`);
      const parsed = def.schema.safeParse(call.args);
      if (!parsed.success) return toolMessage(call, validationMessage(parsed.error));
      const outcome = await deps.runRead(def, parsed.data as Record<string, unknown>, call);
      return toolMessage(call, outcome.content);
    }));
    return { messages };
  };

  /** Runs only after the controller set `decision` from a button click (interruptBefore). One write per confirmation. */
  const confirm = async (state: AgentStateValue) => {
    const tools = deps.tools();
    const call = confirmableCall(pendingToolCalls(state.messages), tools);
    const decision = state.decision;
    if (!call || !decision) return { decision: null };
    if (decision.kind === 'cancel') {
    return { decision: null, messages: [toolMessage(call, 'The user cancelled. The action was NOT performed.')] };
    }
    const def = tools.get(call.name)!;
    const parsed = def.schema.safeParse(decision.args);
    if (!parsed.success) return { decision: null, messages: [toolMessage(call, validationMessage(parsed.error))] };
    const outcome = await deps.runWrite(def, parsed.data as Record<string, unknown>, call, decision.idempotencyKey);
    return { decision: null, messages: [toolMessage(call, outcome.content)] };
  };

  return new StateGraph(AgentState)
    .addNode('agent', agent)
    .addNode('read_tools', readTools)
    .addNode(CONFIRM_NODE, confirm)
    .addConditionalEdges(START, route, ['agent', 'read_tools', CONFIRM_NODE, END])
    .addConditionalEdges('agent', route, ['agent', 'read_tools', CONFIRM_NODE, END])
    .addConditionalEdges('read_tools', route, ['agent', 'read_tools', CONFIRM_NODE, END])
    .addConditionalEdges(CONFIRM_NODE, route, ['agent', 'read_tools', CONFIRM_NODE, END])
    // Static breakpoint instead of interrupt(): interrupt() needs AsyncLocalStorage, which browsers lack.
    .compile({ checkpointer: new MemorySaver(), interruptBefore: [CONFIRM_NODE] });
}

export type AgentGraph = ReturnType<typeof buildAgentGraph>;
