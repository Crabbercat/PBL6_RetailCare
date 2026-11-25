import { describe, expect, it } from 'vitest';
import { buildTranscript, transcriptFileName } from './transcript';

describe('manual test transcript (ADR-036)', () => {
  const at = new Date('2026-11-25T03:40:05Z');

  it('has the case, the conversation with numbers and timeline, and the raw messages', () => {
    const text = buildTranscript({ caseId: 'B2.2', username: 'test.technician', role: 'TECHNICIAN', featureLevel: 'GOAL', exportedAt: at, pendingAction: null,
      messages: [
        { id: '1', kind: 'user', text: 'Lịch sử phiếu 7006', createdAt: '' },
        { id: '2a', kind: 'tool_activity', label: 'Xem yêu cầu #9006', state: 'done', substeps: [{ label: 'Tra tên khách hàng', ok: true }, { label: 'Tra tên máy', ok: false }] },
        { id: '2', kind: 'tool_activity', label: 'Xem lịch sử phiếu #7006', state: 'done',
          display: { kind: 'timeline', steps: [{ label: 'Đã tiếp nhận', by: 'bạn', at: '24/11/2026 23:14', note: null }] } },
        { id: '3', kind: 'assistant', text: 'Phiếu đang chờ khách xác nhận.', streaming: false, createdAt: '', rating: 'up',
          metrics: { firstTextMs: 1200, totalMs: 3400, doneReason: 'stop', correlationId: 'c-1' } },
      ] });
    expect(text).toContain('# Bản ghi test B2.2');
    expect(text).toContain('**Người test:** Lịch sử phiếu 7006');
    expect(text).toContain('  - Đã tiếp nhận · bạn · 24/11/2026 23:14');
    expect(text).toContain('_Công cụ: Xem yêu cầu #9006 (done)_\n  - Tra tên khách hàng (xong)\n  - Tra tên máy (lỗi)');
    expect(text).toContain('_chữ đầu 1,2 s · tổng 3,4 s · kết thúc: stop · id c-1_');
    expect(text).toContain('_Đánh giá: 👍_');
    expect(text).toContain('```json');
  });

  it('names the file after the case and time, with safe characters', () => {
    expect(transcriptFileName('B2.2', at)).toBe('ban-ghi-B2.2-20261125-034005.md');
    expect(transcriptFileName(' C3 / phân quyền ', at)).toBe('ban-ghi-C3-phân-quyền-20261125-034005.md');
    expect(transcriptFileName('', at)).toBe('ban-ghi-chua-ghi-case-20261125-034005.md');
  });
});
