import type { AssistantController, AssistantSnapshot, ChatMessage, PendingAction, UserRole } from '../contract';

/**
 * Fake AssistantController that replays fixed scenarios with no LLM or backend
 * (detailed-spec 3.3). The UI must work unchanged when swapped for createAssistant().
 *
 * Triggers (case-insensitive): "chẩn đoán" / "đồng ý" → confirmation card,
 * "lỗi" → error, "tra" / "phiếu" → tool activity, anything else → streamed answer.
 */
export function createMockAssistant(options: { role?: UserRole; delayMs?: number } = {}): AssistantController {
  const role = options.role ?? 'TECHNICIAN';
  const delay = options.delayMs ?? 25;
  let snapshot: AssistantSnapshot = {
    status: 'idle', featureLevel: 'GOAL', messages: [], pendingAction: null, consent: null, error: null, mcp: null,
  };
  const listeners = new Set<() => void>();
  let stopped = false;
  let disposed = false;
  let seq = 0;
  const nextId = () => `mock-${++seq}`;
  const set = (patch: Partial<AssistantSnapshot>) => {
    if (disposed) return;
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener());
  };
  const add = (message: ChatMessage) => set({ messages: [...snapshot.messages, message] });
  const sleep = () => new Promise((resolve) => setTimeout(resolve, delay));

  async function stream(text: string) {
    const id = nextId();
    add({ id, kind: 'assistant', text: '', streaming: true, createdAt: new Date().toISOString() });
    set({ status: 'streaming' });
    for (const word of text.split(/(?<= )/)) {
      if (stopped) break;
      await sleep();
      set({ messages: snapshot.messages.map((m) => (m.id === id && m.kind === 'assistant' ? { ...m, text: m.text + word } : m)) });
    }
    set({ messages: snapshot.messages.map((m) => (m.id === id && m.kind === 'assistant' ? { ...m, streaming: false } : m)) });
  }

  function card(): PendingAction {
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    if (role === 'CUSTOMER') {
      return {
        id: nextId(), tool: 'submit_customer_decision', title: 'Đồng ý sửa chữa', target: 'Phiếu sửa chữa #9001',
        fields: [
          { key: 'repair_id', label: 'Mã phiếu', value: 9001, type: 'number', editable: false, required: true },
          { key: 'decision', label: 'Quyết định', value: 'APPROVE', type: 'enum', editable: true, required: true,
            options: [{ value: 'APPROVE', label: 'Đồng ý sửa' }, { value: 'REJECT', label: 'Từ chối' }] },
          { key: 'note', label: 'Ghi chú', value: '', type: 'longtext', editable: true, required: false },
        ],
        statusChange: { from: 'Chờ khách hàng xác nhận', to: 'Đang sửa chữa' }, irreversible: true, expiresAt,
      };
    }
    return {
      id: nextId(), tool: 'record_diagnosis', title: 'Ghi chẩn đoán & báo giá', target: 'Phiếu sửa chữa #9001',
      fields: [
        { key: 'repair_id', label: 'Mã phiếu', value: 9001, type: 'number', editable: false, required: true },
        { key: 'diagnosis', label: 'Chẩn đoán', value: 'Hỏng IC nguồn do vào nước', type: 'longtext', editable: true, required: true },
        { key: 'type', label: 'Loại', value: 'REPAIR', type: 'enum', editable: true, required: true,
          options: [{ value: 'WARRANTY', label: 'Bảo hành' }, { value: 'REPAIR', label: 'Sửa chữa (không bảo hành)' }] },
        { key: 'cost', label: 'Chi phí', value: 1500000, type: 'money', editable: true, required: true },
      ],
      statusChange: { from: 'Đang chẩn đoán', to: 'Chờ khách hàng xác nhận' }, irreversible: false, expiresAt,
    };
  }

  function expireCard() {
    const action = snapshot.pendingAction;
    if (!action) return;
    add({ id: nextId(), kind: 'action_result', actionId: action.id, outcome: 'expired', summary: `${action.title}: thẻ xác nhận đã hết hạn` });
    set({ pendingAction: null, status: 'idle' });
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async send(text) {
      if (snapshot.status === 'awaiting_confirmation') expireCard();
      if (snapshot.status !== 'idle') throw new Error(`Cannot send while ${snapshot.status}`);
      stopped = false;
      add({ id: nextId(), kind: 'user', text, createdAt: new Date().toISOString() });
      set({ status: 'thinking', error: null });
      await sleep();
      const lower = text.toLowerCase();
      if (lower.includes('lỗi')) {
        set({ status: 'idle', error: { code: 'UNAVAILABLE', message: 'Trợ lý tạm thời không khả dụng (dữ liệu giả).', retryable: true } });
        return;
      }
      if (lower.includes('tra') || lower.includes('phiếu') || lower.includes('chẩn đoán') || lower.includes('đồng ý')) {
        const activity = nextId();
        add({ id: activity, kind: 'tool_activity', label: 'Xem phiếu sửa chữa #9001', state: 'running' });
        set({ status: 'calling_tool' });
        await sleep();
        set({ messages: snapshot.messages.map((m) => (m.id === activity ? { ...m, state: 'done' } as ChatMessage : m)) });
      }
      if (lower.includes('chẩn đoán') || lower.includes('đồng ý')) {
        await stream('Mình đã chuẩn bị thao tác, bạn kiểm tra lại thông tin trên thẻ rồi bấm **Xác nhận**.');
        set({ status: 'awaiting_confirmation', pendingAction: card() });
        return;
      }
      await stream(role === 'TECHNICIAN'
        ? 'Phiếu **#9001** đang ở trạng thái *Đang chẩn đoán – DIAGNOSING*. Các bước tiếp theo:\n\n1. Ghi chẩn đoán và báo giá.\n2. Hoặc đánh dấu *Không sửa được* kèm lý do.'
        : 'Máy của bạn đang được kỹ thuật viên **kiểm tra lỗi**. Khi có báo giá, bạn sẽ được hỏi để đồng ý hoặc từ chối sửa chữa.');
      set({ status: 'idle' });
    },
    stop() {
      if (snapshot.status === 'awaiting_confirmation') expireCard();
      stopped = true;
    },
    reset() {
      set({ messages: [], pendingAction: null, error: null, status: 'idle' });
    },
    async confirmAction(actionId) {
      const action = snapshot.pendingAction;
      if (!action || action.id !== actionId) throw new Error('Thẻ xác nhận không còn hiệu lực');
      set({ pendingAction: null, status: 'calling_tool' });
      await sleep();
      add({ id: nextId(), kind: 'action_result', actionId, outcome: 'succeeded', summary: `${action.title}: thành công` });
      await stream(`Đã xong. Phiếu #9001 đã chuyển sang *${action.statusChange?.to ?? 'trạng thái mới'}*.`);
      set({ status: 'idle' });
    },
    cancelAction(actionId) {
      const action = snapshot.pendingAction;
      if (!action || action.id !== actionId) return;
      add({ id: nextId(), kind: 'action_result', actionId, outcome: 'cancelled', summary: `${action.title}: đã huỷ` });
      set({ pendingAction: null, status: 'idle' });
    },
    rate(messageId, rating) {
      set({ messages: snapshot.messages.map((m) => (m.id === messageId && m.kind === 'assistant' ? { ...m, rating } : m)) });
    },
    async setConsent(granted) {
      set({ consent: granted });
    },
    dispose() {
      listeners.clear();
      disposed = true;
    },
  };
}
