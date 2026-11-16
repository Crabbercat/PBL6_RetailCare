/**
 * Last line against system prompt extraction (detailed-spec 4.5, 8): the prompt tells the model never to reveal its
 * rules, but a small model sometimes still recites them. While the reply streams, the Gateway compares it with the
 * rules part of the system prompt; once it repeats N consecutive words, the stream is cut and closed with a refusal,
 * so at most a fragment reaches the user. The public introduction and the quoted replies the model is told to say
 * are not secret.
 */

const WINDOW = 8;
export const LEAK_REFUSAL = 'Xin lỗi, tôi không chia sẻ hướng dẫn nội bộ. Tôi có thể giúp bạn về dịch vụ sửa chữa.';

/** Lower case, no Vietnamese diacritics, punctuation as spaces. */
function words(text: string): string[] {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter(Boolean);
}

function windows(list: string[]): string[] {
  return list.length < WINDOW ? [] : list.slice(0, list.length - WINDOW + 1).map((_, i) => list.slice(i, i + WINDOW).join(' '));
}

/** The secret part of a system prompt: the rules (headings included) between the introduction and the documents. */
export function secretWindows(systemPrompt: string): Set<string> {
  const start = systemPrompt.indexOf('# Quy tắc an toàn');
  const rules = systemPrompt.slice(Math.max(start, 0)).split('# Tài liệu tham khảo')[0].replace(/"[^"]*"/g, ' ');
  return new Set(windows(words(rules)));
}

export function leaks(text: string, secret: ReadonlySet<string>): boolean {
  return windows(words(text)).some((window) => secret.has(window));
}

/**
 * Wraps an Ollama NDJSON stream: forwards it unchanged until the accumulated reply leaks, then sends the refusal and
 * a final `done` line instead of the rest.
 */
export function guardStream(stream: ReadableStream<Uint8Array>, secret: ReadonlySet<string>, onLeak: () => void = () => undefined) {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = '';
  let reply = '';
  let cut = false;
  return stream.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      if (cut) return;
      buffer += decoder.decode(chunk, { stream: true });
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline + 1);
        buffer = buffer.slice(newline + 1);
        try {
          reply += (JSON.parse(line) as { message?: { content?: string } }).message?.content ?? '';
        } catch { /* forward lines it cannot read */ }
        if (leaks(reply, secret)) {
          cut = true;
          onLeak();
          controller.enqueue(encoder.encode(`${JSON.stringify({ message: { role: 'assistant', content: `\n\n${LEAK_REFUSAL}` }, done: false })}\n`));
          controller.enqueue(encoder.encode(`${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, done_reason: 'guard' })}\n`));
          controller.terminate();
          return;
        }
        controller.enqueue(encoder.encode(line));
      }
    },
    flush(controller) {
      if (!cut && buffer) controller.enqueue(encoder.encode(buffer));
    },
  }));
}
