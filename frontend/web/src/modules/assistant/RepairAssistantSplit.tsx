import { Bot, Columns2, Maximize2, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { authFetch } from '../../api/authFetch';
import { listCustomers } from '../../api/sales';
import { useAuth } from '../../auth/AuthContext';
import type { AssistantController, AssistantHost, UserRole } from './contract';
import { defaultOpenForViewport, resolveSplitState } from './splitLayout';
import './RepairAssistantSplit.css';

const QUICK_REPLIES: Record<UserRole, string[]> = {
  TECHNICIAN: ['Các trạng thái của phiếu sửa chữa?', 'Vì sao tôi không ghi được chẩn đoán?', 'Danh sách yêu cầu sửa chữa'],
  CUSTOMER: ['Máy của tôi sửa tới đâu rồi?', 'Bảo hành và sửa chữa khác gì nhau?', 'Khi nào tôi cần xác nhận?'],
};

const STORAGE_KEY = 'retailcare.session';

function readStoredAccessToken(): string | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { accessToken?: string } | null;
    return parsed?.accessToken ?? null;
  } catch {
    return null;
  }
}

type LoadedAssistant = {
  controller: AssistantController;
  Page: typeof import('./ui').AssistantPage;
  role: UserRole;
};

export interface RepairAssistantSplitProps {
  title: string;
  onDataChanged?(): void;
  children: ReactNode;
}

/**
 * Reusable split-view wrapper for repair screens (Customer /repair and future Staff /operations).
 * - Desktop (>= 780px content width): splits 50/50 by default, with a toggle between split and full.
 * - Narrow / mobile (< 780px): closed by default; when opened, displays full width without the split toggle.
 * - Monitoring metrics, test account picker, and transcript export are intentionally excluded.
 */
export function RepairAssistantSplit({ title, onDataChanged, children }: RepairAssistantSplitProps) {
  const { user, session, signOut } = useAuth();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(0, window.innerWidth - 320) : 0);
  const [open, setOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? defaultOpenForViewport(window.innerWidth) : false);
  const [preferFull, setPreferFull] = useState(false);
  const [loaded, setLoaded] = useState<LoadedAssistant | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const onDataChangedRef = useRef(onDataChanged);
  onDataChangedRef.current = onDataChanged;
  const signOutRef = useRef(signOut);
  signOutRef.current = signOut;
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const sessionTokenRef = useRef(session?.accessToken ?? null);
  sessionTokenRef.current = session?.accessToken ?? null;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => setContainerWidth(el.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (typeof width === 'number') setContainerWidth(width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!open || !user) return;
    let controller: AssistantController | null = null;
    let cancelled = false;

    setLoadError(null);
    (async () => {
      const [module, ui] = await Promise.all([import('./index'), import('./ui')]);
      const role = module.roleFromRoleId(user.roleId);
      if (!role) throw new Error('Vai trò của tài khoản này chưa hỗ trợ trợ lý sửa chữa.');
      let customerId: number | null = null;
      if (role === 'CUSTOMER') {
        const customers = await listCustomers();
        customerId = customers.find((c) => c.userId === user.userId)?.customerId ?? null;
      }
      const host: AssistantHost = {
        apiFetch: authFetch,
        getAccessToken: async () => readStoredAccessToken() ?? sessionTokenRef.current,
        user: {
          userId: user.userId,
          roleId: user.roleId,
          role,
          displayName: user.username,
          customerId,
        },
        endpoints: {
          api: __ASSISTANT_CONFIG__.apiGatewayUrl,
          assistant: __ASSISTANT_CONFIG__.assistantUrl,
        },
        timeZone: __ASSISTANT_CONFIG__.timeZone,
        navigate: (path) => navigateRef.current(path),
        onDataChanged: () => onDataChangedRef.current?.(),
        onAuthExpired: () => signOutRef.current(),
      };
      controller = module.createAssistant(host);
      if (cancelled) {
        controller.dispose();
        return;
      }
      setLoaded({ controller, Page: ui.AssistantPage, role });
    })().catch((reason: unknown) => {
      if (!cancelled) setLoadError(reason instanceof Error ? reason.message : 'Không thể khởi tạo trợ lý sửa chữa.');
    });

    return () => {
      cancelled = true;
      controller?.dispose();
      setLoaded(null);
    };
  }, [open, user?.userId, user?.roleId, user?.username]);

  const { mode, showFullToggle } = resolveSplitState(containerWidth, open, preferFull);
  const splitClass = mode === 'closed'
    ? 'ra-split'
    : `ra-split ra-split--open ra-split--${mode}`;

  return (
    <div className="ra-split-wrap" ref={containerRef}>
      <div className="ra-split-bar">
        <h1 className="page__title">{title}</h1>
        {user && (
          <button
            type="button"
            className={`btn btn--sm ra-split-toggle ${open ? 'btn--ghost' : 'btn--primary'}`}
            onClick={() => setOpen((prev) => !prev)}
            aria-expanded={open}
          >
            <Bot size={17} aria-hidden />
            <span>{open ? 'Ẩn trợ lý AI' : 'Mở trợ lý AI'}</span>
          </button>
        )}
      </div>

      <div className={splitClass}>
        <div className="ra-split__web">{children}</div>

        {open && user && (
          <aside className="ra-split__chat" aria-label="Trợ lý sửa chữa">
            <header className="ra-split__chat-head">
              <span className="ra-split__chat-title">
                <Bot size={18} aria-hidden />
                <span>Trợ lý sửa chữa</span>
              </span>
              <div className="ra-split__chat-actions">
                {showFullToggle && (
                  <button
                    type="button"
                    className="ra-split__head-btn"
                    onClick={() => setPreferFull((prev) => !prev)}
                    aria-label={mode === 'full' ? 'Hiển thị chia đôi màn hình' : 'Hiển thị trợ lý toàn màn hình'}
                  >
                    {mode === 'full' ? <Columns2 size={15} aria-hidden /> : <Maximize2 size={15} aria-hidden />}
                    <span>{mode === 'full' ? 'Chia đôi' : 'Toàn màn hình'}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="ra-split__head-btn"
                  onClick={() => setOpen(false)}
                  aria-label="Ẩn trợ lý AI"
                >
                  <X size={15} aria-hidden />
                  <span>Đóng</span>
                </button>
              </div>
            </header>

            <div className="ra-split__chat-body">
              {loadError && <p className="ra-split__notice ra-split__notice--error" role="alert">{loadError}</p>}
              {!loadError && !loaded && <p className="ra-split__notice" role="status">Đang tải trợ lý…</p>}
              {loaded && (
                <loaded.Page
                  controller={loaded.controller}
                  quickReplies={QUICK_REPLIES[loaded.role]}
                  imageHosts={__ASSISTANT_CONFIG__.imageHosts}
                  showMetrics={false}
                  onNavigate={(path) => navigate(path)}
                />
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
