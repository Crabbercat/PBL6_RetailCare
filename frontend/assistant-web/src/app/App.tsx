import { useEffect, useState, type FormEvent } from 'react';
import type { AssistantController, AssistantHost, FeatureLevel, UserRole } from '../modules/assistant/contract';
import {
  API_BASE, apiFetch, ASSISTANT_BASE, findCustomerId, getAccessToken, login, logout, MAIN_WEB_URL, readSession,
  SESSION_EXPIRED_EVENT, type Session,
} from './session';
import './app.css';

type Mode = { kind: 'live'; session: Session } | { kind: 'mock'; role: UserRole };

const QUICK_REPLIES: Record<UserRole, string[]> = {
  TECHNICIAN: ['Các trạng thái của phiếu sửa chữa?', 'Lỗi INVALID_TRANSITION là gì?', 'Danh sách yêu cầu sửa chữa'],
  CUSTOMER: ['Máy của tôi sửa tới đâu rồi?', 'Bảo hành và sửa chữa khác gì nhau?', 'Khi nào tôi cần xác nhận?'],
};
const ROLE_LABEL: Record<UserRole, string> = { TECHNICIAN: 'Kỹ thuật viên', CUSTOMER: 'Khách hàng' };
const LEVEL_LABEL: Record<FeatureLevel, string> = { OFF: 'Tắt', MVP: 'Hỏi đáp', GOAL_R: 'Tra cứu', GOAL: 'Thao tác' };

function LoginPage({ onLogin, onMock }: { onLogin(session: Session): void; onMock(role: UserRole): void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try { onLogin(await login(username, password)); } catch (reason) { setError((reason as Error).message); } finally { setBusy(false); }
  };

  return (
    <main className="app-login">
      <form onSubmit={(event) => void submit(event)}>
        <h1>Trợ lý sửa chữa</h1>
        <p className="app-muted">Đăng nhập bằng tài khoản RetailCare.</p>
        <label>Tên đăng nhập<input autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} /></label>
        <label>Mật khẩu<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="app-error" role="alert">{error}</p>}
        <button className="app-btn app-btn--primary" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
        <div className="app-mock">
          <span className="app-muted">Không cần backend:</span>
          <button type="button" className="app-btn" onClick={() => onMock('TECHNICIAN')}>Dữ liệu giả – Kỹ thuật viên</button>
          <button type="button" className="app-btn" onClick={() => onMock('CUSTOMER')}>Dữ liệu giả – Khách hàng</button>
        </div>
      </form>
    </main>
  );
}

type Loaded = { controller: AssistantController; Page: typeof import('../modules/assistant/ui').AssistantPage; role: UserRole };

function ChatScreen({ mode, onExit }: { mode: Mode; onExit(): void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState<FeatureLevel>('MVP');

  useEffect(() => {
    let controller: AssistantController | null = null;
    let cancelled = false;
    (async () => {
      // Lazy: LangGraph is not part of the initial bundle (detailed-spec 3.1).
      const [module, ui] = await Promise.all([import('../modules/assistant'), import('../modules/assistant/ui')]);
      let role: UserRole;
      if (mode.kind === 'mock') {
        role = mode.role;
        controller = module.createMockAssistant({ role });
      } else {
        const mapped = module.roleFromRoleId(mode.session.roleId);
        if (!mapped) throw new Error('Vai trò của tài khoản này chưa được hỗ trợ trợ lý.');
        role = mapped;
        const host: AssistantHost = {
          apiFetch,
          getAccessToken,
          user: {
            userId: mode.session.userId, roleId: mode.session.roleId, role, displayName: mode.session.username,
            customerId: role === 'CUSTOMER' ? await findCustomerId(mode.session.userId) : null,
          },
          endpoints: { api: API_BASE, assistant: ASSISTANT_BASE },
          navigate: (path) => window.open(`${MAIN_WEB_URL}${path}`, '_blank', 'noopener'),
          onAuthExpired: onExit,
        };
        controller = module.createAssistant(host);
      }
      if (cancelled) { controller.dispose(); return; }
      controller.subscribe(() => setLevel(controller!.getSnapshot().featureLevel));
      setLevel(controller.getSnapshot().featureLevel);
      setLoaded({ controller, Page: ui.AssistantPage, role });
    })().catch((reason: unknown) => setError((reason as Error).message));
    return () => { cancelled = true; controller?.dispose(); };
  }, [mode, onExit]);

  const signOut = () => {
    loaded?.controller.reset();
    if (mode.kind === 'live') void logout();
    onExit();
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <strong>Trợ lý sửa chữa</strong>
        {loaded && <span className="app-chip">{ROLE_LABEL[loaded.role]}</span>}
        {loaded && <span className="app-chip">{mode.kind === 'mock' ? 'Dữ liệu giả' : LEVEL_LABEL[level]}</span>}
        <button type="button" className="app-btn app-header__out" onClick={signOut}>{mode.kind === 'mock' ? 'Thoát' : 'Đăng xuất'}</button>
      </header>
      <main className="app-main">
        {error && <p className="app-error" role="alert">{error}</p>}
        {!error && !loaded && <p className="app-muted app-loading">Đang tải trợ lý…</p>}
        {loaded && (
          <loaded.Page
            controller={loaded.controller}
            quickReplies={QUICK_REPLIES[loaded.role]}
            onNavigate={(path) => window.open(`${MAIN_WEB_URL}${path}`, '_blank', 'noopener')}
          />
        )}
      </main>
    </div>
  );
}

export function App() {
  const [mode, setMode] = useState<Mode | null>(() => {
    const session = readSession();
    return session ? { kind: 'live', session } : null;
  });

  useEffect(() => {
    const expired = () => setMode((current) => (current?.kind === 'live' ? null : current));
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  }, []);

  const [exit] = useState(() => () => setMode(null));
  if (!mode) return <LoginPage onLogin={(session) => setMode({ kind: 'live', session })} onMock={(role) => setMode({ kind: 'mock', role })} />;
  return <ChatScreen mode={mode} onExit={exit} />;
}
