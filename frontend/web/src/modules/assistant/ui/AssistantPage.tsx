import { Bot, CircleAlert, CircleCheck, CircleX, Clock, Loader2, RotateCcw, Send, Square, ThumbsDown, ThumbsUp } from 'lucide-react';
import { isValidElement, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { AssistantController, AssistantSnapshot, ChatMessage } from '../contract';
import { parseChart } from './chart';
import { ConfirmCard } from './ConfirmCard';
import { ChartView, MetricsLine, TimelineView } from './Visuals';
import './assistant.css';

export interface AssistantPageProps {
  controller: AssistantController;
  /** Quick suggestions under the input. */
  quickReplies?: string[];
  /** Internal links in answers open through this (host.navigate). */
  onNavigate?(path: string): void;
  /** Hosts images in answers may come from (e.g. product images); any other image is not loaded. Empty: no images. */
  imageHosts?: readonly string[];
  /** Show the numbers of each LLM call under the answer (test page only, ADR-025). */
  showMetrics?: boolean;
  /** Optional proactive assistant message shown when the conversation has not started yet. */
  proactiveMessage?: string;
}

export function useAssistantSnapshot(controller: AssistantController): AssistantSnapshot {
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot);
}

const STATUS_TEXT: Partial<Record<AssistantSnapshot['status'], string>> = {
  thinking: 'Đang suy nghĩ…',
  streaming: 'Đang trả lời…',
  calling_tool: 'Đang tra cứu…',
  awaiting_confirmation: 'Chờ bạn xác nhận thao tác',
};

const allowedImage = (src: string | undefined, hosts: readonly string[]) => {
  if (!src) return false;
  try {
    const url = new URL(src);
    return url.protocol === 'https:' && hosts.includes(url.hostname);
  } catch {
    return false;
  }
};

/** The text of a ```chart block, or null for any other code block. */
function chartSource(children: ReactNode): string | null {
  if (!isValidElement<{ className?: string; children?: ReactNode }>(children)) return null;
  const { className, children: code } = children.props;
  return className === 'language-chart' && typeof code === 'string' ? code : null;
}

/**
 * Safe markdown (detailed-spec 8, ADR-032): GFM tables, ```chart blocks drawn as charts, images only from imageHosts,
 * no raw HTML, only app-internal links.
 */
export function SafeMarkdown({ text, onNavigate, imageHosts }: { text: string; onNavigate?(path: string): void; imageHosts: readonly string[] }) {
  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      components={{
        a: ({ href, children }) => (href && href.startsWith('/') && !href.startsWith('//') ? (
          <a href={href} onClick={(event) => { event.preventDefault(); onNavigate?.(href); }}>{children}</a>
        ) : <span>{children}</span>),
        img: ({ src, alt }) => (typeof src === 'string' && allowedImage(src, imageHosts)
          ? <img src={src} alt={alt ?? ''} loading="lazy" referrerPolicy="no-referrer" className="ra-img" />
          : <span>{alt}</span>),
        table: ({ children }) => <div className="ra-table"><table>{children}</table></div>,
        pre: ({ children }) => {
          const source = chartSource(children);
          const spec = source === null ? null : parseChart(source);
          return spec ? <ChartView spec={spec} /> : <pre>{children}</pre>;
        },
      }}
    >
      {text}
    </Markdown>
  );
}

interface ViewOptions { onNavigate?(path: string): void; imageHosts: readonly string[]; showMetrics: boolean }

function MessageView({ message, controller, options }: { message: ChatMessage; controller: AssistantController; options: ViewOptions }) {
  switch (message.kind) {
    case 'user':
      return <div className="ra-msg ra-msg--user">{message.text}</div>;
    case 'assistant':
      return (
        <div className="ra-msg ra-msg--assistant">
          <SafeMarkdown text={message.text} onNavigate={options.onNavigate} imageHosts={options.imageHosts} />
          {message.streaming ? <span className="ra-caret" aria-hidden /> : (
            <div className="ra-rate">
              <button type="button" aria-label="Hữu ích" aria-pressed={message.rating === 'up'} className={message.rating === 'up' ? 'ra-on' : ''} onClick={() => controller.rate(message.id, 'up')}><ThumbsUp size={14} /></button>
              <button type="button" aria-label="Không hữu ích" aria-pressed={message.rating === 'down'} className={message.rating === 'down' ? 'ra-on' : ''} onClick={() => controller.rate(message.id, 'down')}><ThumbsDown size={14} /></button>
            </div>
          )}
          {options.showMetrics && message.metrics && !message.streaming && <MetricsLine metrics={message.metrics} />}
        </div>
      );
    case 'tool_activity':
      return (
        <>
          <div className={`ra-activity ra-activity--${message.state}`}>
            {message.state === 'running' ? <Loader2 size={14} className="ra-spin" /> : message.state === 'done' ? <CircleCheck size={14} /> : <CircleX size={14} />}
            {message.label}
          </div>
          {message.substeps && message.substeps.length > 0 && (
            <ul className="ra-substeps">
              {message.substeps.map((step) => (
                <li key={step.label} className={step.ok ? undefined : 'ra-substeps__failed'}>
                  {step.ok ? <CircleCheck size={12} /> : <CircleX size={12} />}
                  {step.label}
                </li>
              ))}
            </ul>
          )}
          {message.display?.kind === 'timeline' && <TimelineView display={message.display} />}
        </>
      );
    case 'action_result': {
      const Icon = message.outcome === 'succeeded' ? CircleCheck : message.outcome === 'expired' ? Clock : message.outcome === 'cancelled' ? CircleX : CircleAlert;
      return <div className={`ra-result ra-result--${message.outcome}`}><Icon size={14} /> {message.summary}</div>;
    }
  }
}

function ConsentNotice({ controller }: { controller: AssistantController }) {
  const [busy, setBusy] = useState(false);
  const choose = (granted: boolean) => {
    setBusy(true);
    controller.setConsent(granted).catch(() => setBusy(false));
  };
  return (
    <div className="ra-consent" role="region" aria-label="Thu thập dữ liệu">
      <p>
        Để cải thiện Steve, nội dung trò chuyện có thể được lưu (đã ẩn danh mã người dùng, lưu tối đa 180 ngày) để huấn luyện mô hình.
        Bạn vẫn dùng Steve bình thường nếu từ chối.
      </p>
      <div>
        <button type="button" className="ra-btn ra-btn--primary" disabled={busy} onClick={() => choose(true)}>Đồng ý</button>
        <button type="button" className="ra-btn" disabled={busy} onClick={() => choose(false)}>Từ chối</button>
      </div>
    </div>
  );
}

export function AssistantPage({ controller, quickReplies = [], onNavigate, imageHosts = [], showMetrics = false, proactiveMessage }: AssistantPageProps) {
  const options: ViewOptions = { onNavigate, imageHosts, showMetrics };
  const snapshot = useAssistantSnapshot(controller);
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const busy = ['thinking', 'streaming', 'calling_tool'].includes(snapshot.status);
  const canSend = !snapshot.queueBlocked && (snapshot.status === 'idle' || snapshot.status === 'awaiting_confirmation' || (snapshot.status === 'unavailable' && !!snapshot.error?.retryable));

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [snapshot.messages, snapshot.pendingAction]);

  const send = (value: string) => {
    const message = value.trim();
    if (!message || !canSend) return;
    setText('');
    controller.send(message).catch(() => undefined);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    send(text);
  };

  return (
    <div className="ra-page">
      {snapshot.consent === null && snapshot.status !== 'unavailable' && <ConsentNotice controller={controller} />}

      <div className="ra-list" ref={listRef} aria-live="polite">
        {snapshot.messages.length === 0 && (
          proactiveMessage ? (
            <div className="ra-msg ra-msg--assistant" role="status">
              <SafeMarkdown text={proactiveMessage} onNavigate={onNavigate} imageHosts={imageHosts} />
            </div>
          ) : (
            <div className="ra-empty">
              <Bot size={32} />
              <p>Tôi là Steve, một AI hỗ trợ thông tin sửa chữa cho hệ thống RetailCare.</p>
            </div>
          )
        )}
        {snapshot.messages.map((message) => <MessageView key={message.id} message={message} controller={controller} options={options} />)}
        {snapshot.pendingAction && (
          <ConfirmCard
            key={snapshot.pendingAction.id}
            action={snapshot.pendingAction}
            onConfirm={(edited) => controller.confirmAction(snapshot.pendingAction!.id, edited)}
            onCancel={() => controller.cancelAction(snapshot.pendingAction!.id)}
          />
        )}
        {STATUS_TEXT[snapshot.status] && snapshot.status !== 'awaiting_confirmation' && (
          <div className="ra-status"><Loader2 size={14} className="ra-spin" /> {STATUS_TEXT[snapshot.status]}</div>
        )}
      </div>

      {snapshot.error && (
        <div className="ra-error" role="alert">
          <CircleAlert size={16} />
          <span>{snapshot.error.message}</span>
          {snapshot.error.retryable && snapshot.retryText && controller.retryLast && canSend && (
            <button type="button" className="ra-btn" onClick={() => void controller.retryLast?.()}>Thử lại</button>
          )}
        </div>
      )}

      {!snapshot.error && snapshot.retryText && controller.retryLast && canSend && (
        <div className="ra-quick">
          <button type="button" onClick={() => void controller.retryLast?.()}>Thử lại câu vừa rồi</button>
        </div>
      )}

      {quickReplies.length > 0 && (
        <div className="ra-quick">
          {quickReplies.map((reply) => <button key={reply} type="button" disabled={!canSend} onClick={() => send(reply)}>{reply}</button>)}
        </div>
      )}

      <form className="ra-composer" onSubmit={submit}>
        <button type="button" className="ra-icon" aria-label="Cuộc trò chuyện mới" onClick={() => controller.reset()} disabled={busy}><RotateCcw size={18} /></button>
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={snapshot.status === 'unavailable' ? 'Steve tạm thời không khả dụng' : 'Ask Steve…'}
          maxLength={4000}
          aria-label="Tin nhắn"
        />
        {busy ? (
          <button type="button" className="ra-icon" aria-label="Dừng" onClick={() => controller.stop()}><Square size={18} /></button>
        ) : (
          <button type="submit" className="ra-icon ra-icon--primary" aria-label="Gửi" disabled={!canSend || !text.trim()}><Send size={18} /></button>
        )}
      </form>
    </div>
  );
}
