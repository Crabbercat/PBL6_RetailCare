import type { ChatMessage, PendingAction } from '../modules/assistant/contract';
import { metricsLine } from '../modules/assistant/core/metrics';

/**
 * Transcript of a manual test (docs/chatbot/ADR.md ADR-036): what the tester saw, with the case of
 * test-data/chatbot/manual-test-cases.md, the numbers of each LLM call and its correlation id, as Markdown with the raw
 * messages in a JSON block at the end.
 */
export interface TranscriptInput {
  caseId: string;
  username: string;
  role: string;
  featureLevel: string;
  exportedAt: Date;
  messages: ChatMessage[];
  pendingAction: PendingAction | null;
}

function line(message: ChatMessage): string {
  switch (message.kind) {
    case 'user':
      return `**Người test:** ${message.text}`;
    case 'assistant': {
      const parts = [`**Trợ lý:**\n\n${message.text}`];
      if (message.metrics) parts.push(`_${metricsLine(message.metrics)}_`);
      if (message.rating) parts.push(`_Đánh giá: ${message.rating === 'up' ? '👍' : '👎'}_`);
      return parts.join('\n\n');
    }
    case 'tool_activity': {
      const substeps = message.substeps?.map((step) => `  - ${step.label} (${step.ok ? 'xong' : 'lỗi'})`);
      const steps = message.display?.steps.map((step) => `  - ${step.label} · ${[step.by, step.at].filter(Boolean).join(' · ')}${step.note ? ` · ${step.note}` : ''}`);
      return [`_Công cụ: ${message.label} (${message.state})_`, ...(substeps ?? []), ...(steps ?? [])].join('\n');
    }
    case 'action_result':
      return `_Thao tác: ${message.summary} (${message.outcome})_`;
  }
}

export function buildTranscript(input: TranscriptInput): string {
  const header = [
    `# Bản ghi test ${input.caseId || '(chưa ghi case)'}`,
    '',
    `- Tài khoản: ${input.username} (${input.role}), mức ${input.featureLevel}`,
    `- Xuất lúc: ${input.exportedAt.toISOString()}`,
    '',
    '## Hội thoại',
    '',
  ];
  const body = input.messages.map(line).join('\n\n');
  const pending = input.pendingAction
    ? `\n\n_Thẻ xác nhận đang mở: ${input.pendingAction.title} – ${input.pendingAction.target}_`
    : '';
  const raw = JSON.stringify({ caseId: input.caseId, messages: input.messages, pendingAction: input.pendingAction }, null, 2);
  return `${header.join('\n')}${body}${pending}\n\n## Dữ liệu gốc\n\n\`\`\`json\n${raw}\n\`\`\`\n`;
}

/** File name: ban-ghi-<case>-<yyyyMMdd-HHmmss>.md, keeping only safe characters. */
export function transcriptFileName(caseId: string, at: Date): string {
  const stamp = at.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const safe = caseId.trim().replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '');
  return `ban-ghi-${safe || 'chua-ghi-case'}-${stamp}.md`;
}
