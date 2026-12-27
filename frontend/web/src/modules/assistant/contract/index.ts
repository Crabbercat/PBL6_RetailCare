/**
 * Contract between the host app, the assistant core and the chat UI
 * (detailed-spec 3.2). Types only, no runtime code besides the version.
 * Adding optional fields is fine; renaming/removing is breaking and must bump CONTRACT_VERSION.
 */
export const CONTRACT_VERSION = 1;

/* ---------- Host app → module ---------- */

export type UserRole = 'TECHNICIAN' | 'CUSTOMER';

export interface AssistantHost {
  /** fetch that attaches the token and refreshes the session. Used for every REST call of the tools. */
  apiFetch(input: string, init?: RequestInit): Promise<Response>;
  /** Current access token, only for the stream to the Assistant Gateway. The module never stores it. */
  getAccessToken(): Promise<string | null>;
  /**
   * Signed-in user. `role` is derived by the app from `roleId`; `customerId` is looked up from Sales
   * (null if the account has no customer profile). Used to pick tools, fill identity fields and display;
   * real permissions are decided by the API.
   */
  user: { userId: number; roleId: number; role: UserRole; customerId: number | null; displayName?: string };
  /** `api`: Orchestrator base URL (VITE_API_GATEWAY_URL). `assistant`: Assistant Gateway base URL. */
  endpoints: { api: string; assistant: string };
  /** IANA time zone the times in answers are shown in, e.g. "Asia/Ho_Chi_Minh" (APIs return UTC). */
  timeZone: string;
  /** The module asks the app to open a screen (deep link in an answer). */
  navigate?(path: string): void;
  /** Business data just changed, so the app can refresh the open screen. */
  onDataChanged?(change: { kind: 'service_request' | 'repair_record'; id: number }): void;
  /** Session expired and could not be refreshed: the app handles signing in again. */
  onAuthExpired?(): void;
}

/* ---------- Module → UI ---------- */

export interface AssistantController {
  /** Current immutable snapshot; the reference only changes when something changed. */
  getSnapshot(): AssistantSnapshot;
  /** Subscribe to snapshot changes; returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;

  /**
   * Send a user message. Rejected unless status is 'idle' or 'awaiting_confirmation'
   * (a new message invalidates the pending confirmation card, detailed-spec 5.5).
   */
  send(text: string): Promise<void>;
  /** Stop the running turn (stop streaming, never run a pending tool). */
  stop(): void;
  /** Retry the last failed or expired user message. */
  retryLast?(): Promise<void>;
  /** Clear the conversation and start a new one. */
  reset(): void;

  /** User clicked Confirm on the card; `editedArgs` is present if they edited fields. */
  confirmAction(actionId: string, editedArgs?: Record<string, unknown>): Promise<void>;
  /** User clicked Cancel on the card. */
  cancelAction(actionId: string): void;

  /** Rate an assistant answer. */
  rate(messageId: string, rating: 'up' | 'down', reason?: string): void;
  /** Record the data-collection consent choice. */
  setConsent(granted: boolean): Promise<void>;

  /** Release resources; the controller is unusable afterwards. */
  dispose(): void;
}

export type FeatureLevel = 'OFF' | 'MVP' | 'GOAL_R' | 'GOAL';

export interface AssistantSnapshot {
  status: 'idle' | 'thinking' | 'streaming' | 'calling_tool' | 'awaiting_confirmation' | 'unavailable';
  featureLevel: FeatureLevel;
  messages: ChatMessage[];
  /** Pending confirmation card; at most one at a time. */
  pendingAction: PendingAction | null;
  /** null: the user has not been asked yet. */
  consent: boolean | null;
  error: AssistantError | null;
  /** Non-null when sending is temporarily blocked by gateway queue limits. */
  queueBlocked?: 'user_limit' | 'queue_full' | null;
  /** Last failed/expired user message available for one-click retry. */
  retryText?: string | null;
  /** Backup goal (MCP): null means the UI shows nothing about MCP. */
  mcp: McpInstallInfo | null;
}

export interface McpInstallInfo {
  serverUrl: string;
  platforms: { id: 'claude' | 'chatgpt' | 'gemini' | string; label: string; steps: string[]; skillDownloadUrl?: string }[];
}

export type ChatMessage =
  | { id: string; kind: 'user'; text: string; createdAt: string }
  | { id: string; kind: 'assistant'; text: string; streaming: boolean; createdAt: string;
      links?: { label: string; path: string }[]; rating?: 'up' | 'down'; metrics?: TurnMetrics }
  | { id: string; kind: 'tool_activity'; label: string; state: 'running' | 'done' | 'failed'; display?: ToolDisplay;
      substeps?: ToolSubstep[] }
  | { id: string; kind: 'action_result'; actionId: string;
      outcome: 'succeeded' | 'failed' | 'cancelled' | 'expired'; summary: string };

/**
 * Numbers of the LLM call behind an answer (docs/chatbot/ADR.md ADR-025), from Ollama's last line: shown by the test
 * page, kept in exported transcripts. Times in milliseconds.
 */
export interface TurnMetrics {
  model?: string;
  correlationId?: string;
  /** From sending to the first visible text. */
  firstTextMs: number;
  totalMs: number;
  loadMs?: number;
  promptEvalMs?: number;
  evalMs?: number;
  promptTokens?: number;
  outputTokens?: number;
  doneReason?: string;
}

/** What a tool did besides its main request, e.g. looking up names (ADR-038), shown under the tool on the page. */
export interface ToolSubstep {
  label: string;
  ok: boolean;
}

/** Structured result a read tool shows itself, instead of the model writing it out (ADR-033). */
export type ToolDisplay = {
  kind: 'timeline';
  steps: { label: string; by: string; at: string | null; note: string | null }[];
};

export interface PendingAction {
  id: string;
  tool: string;                       // e.g. 'record_diagnosis'
  title: string;                      // e.g. 'Ghi chẩn đoán & báo giá'
  target: string;                     // e.g. 'Phiếu sửa chữa #9001'
  fields: ActionField[];              // built from structured args, never from model text
  statusChange?: { from: string; to: string };
  irreversible: boolean;
  expiresAt: string;
}

export interface ActionField {
  key: string;
  label: string;
  value: unknown;
  type: 'text' | 'longtext' | 'number' | 'money' | 'enum' | 'list';
  editable: boolean;
  required: boolean;
  options?: { value: string; label: string }[];
}

export interface AssistantError {
  code: 'UNAVAILABLE' | 'AUTH_EXPIRED' | 'RATE_LIMITED' | 'LOOP_LIMIT' | 'EMPTY_REPLY' | 'INTERNAL';
  message: string;                    // ready to show to the user
  retryable: boolean;
}

/* ---------- Backup goal (detailed-spec 14.6) ---------- */

export interface McpConnection {
  id: string;
  clientName: string;
  scopes: ('repair.read' | 'repair.write')[];
  createdAt: string;
  lastUsedAt: string | null;
}

export interface McpConnectionsApi {
  list(): Promise<McpConnection[]>;
  revoke(id: string): Promise<void>;
}
