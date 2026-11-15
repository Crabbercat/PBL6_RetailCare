import { describe, expect, it } from 'vitest';
import { createMockAssistant } from './createMockAssistant';

describe('createMockAssistant', () => {
  it('streams an answer', async () => {
    const mock = createMockAssistant({ delayMs: 0 });
    await mock.send('Trạng thái là gì?');
    expect(mock.getSnapshot().messages.map((m) => m.kind)).toEqual(['user', 'assistant']);
    expect(mock.getSnapshot().status).toBe('idle');
  });

  it('plays the confirmation scenario', async () => {
    const mock = createMockAssistant({ delayMs: 0, role: 'CUSTOMER' });
    await mock.send('Ok đồng ý sửa');
    const action = mock.getSnapshot().pendingAction!;
    expect(action).toMatchObject({ tool: 'submit_customer_decision', irreversible: true });
    await mock.confirmAction(action.id);
    expect(mock.getSnapshot().messages.some((m) => m.kind === 'action_result' && m.outcome === 'succeeded')).toBe(true);
  });

  it('expires the card when a new message arrives', async () => {
    const mock = createMockAssistant({ delayMs: 0 });
    await mock.send('Ghi chẩn đoán');
    await mock.send('khác');
    expect(mock.getSnapshot().messages.some((m) => m.kind === 'action_result' && m.outcome === 'expired')).toBe(true);
  });

  it('notifies subscribers and shows errors', async () => {
    const mock = createMockAssistant({ delayMs: 0 });
    let changes = 0;
    const unsubscribe = mock.subscribe(() => { changes += 1; });
    await mock.send('lỗi');
    unsubscribe();
    expect(changes).toBeGreaterThan(0);
    expect(mock.getSnapshot().error?.code).toBe('UNAVAILABLE');
  });
});
