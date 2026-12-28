import { useEffect, useState } from 'react';
import type { AssistantController, AssistantHost, FeatureLevel, UserRole } from '../modules/assistant/contract';
import {
  API_BASE, apiFetch, ASSISTANT_BASE, findCustomerId, getAccessToken, login, logout, MAIN_WEB_URL, readSession,
  SESSION_EXPIRED_EVENT, TEST_ACCOUNTS, TIME_ZONE, IMAGE_HOSTS, type Session,
} from './session';
import { buildTranscript, transcriptFileName } from './transcript';
import type { TestAccount } from './testAccounts';
import './app.css';

const QUICK_REPLIES: Record<UserRole, string[]> = {
  TECHNICIAN: ['Các trạng thái của phiếu sửa chữa?', 'Vì sao tôi không ghi được chẩn đoán?', 'Danh sách yêu cầu sửa chữa'],
  CUSTOMER: ['Máy của tôi sửa tới đâu rồi?', 'Bảo hành và sửa chữa khác gì nhau?', 'Khi nào tôi cần xác nhận?'],
};
const ROLE_LABEL: Record<UserRole, string> = { TECHNICIAN: 'Kỹ thuật viên', CUSTOMER: 'Khách hàng' };
const LEVEL_LABEL: Record<FeatureLevel, string> = { OFF: 'Tắt', MVP: 'Hỏi đáp', GOAL_R: 'Tra cứu', GOAL: 'Thao tác' };

/** No sign-in form: this is a test page, it signs in with a test account seeded by test-data/chatbot/seed.py (repo root). */
function AccountPicker({ onLogin }: { onLogin(session: Session): void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const choose = async (account: TestAccount) => {
    setBusy(account.username);
    setError(null);
    try {
      onLogin(await login(account.username, account.password));
    } catch (reason) {
      setError(`${(reason as Error).message}. Đã chạy \`uv run seed.py\` trong test-data/chatbot chưa?`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <main className="app-login">
      <div className="app-picker">
        <h1>Trợ lý sửa chữa</h1>
        <p className="app-muted">Trang test: chọn một tài khoản test (tạo bằng <code>uv run seed.py</code> trong <code>test-data/chatbot</code>).</p>
        {TEST_ACCOUNTS.map((account) => (
          <button key={account.username} type="button" className="app-btn app-btn--primary" disabled={busy !== null}
            onClick={() => void choose(account)}>
            {busy === account.username ? 'Đang đăng nhập…' : `${account.label} (${account.username})`}
          </button>
        ))}
        {error && <p className="app-error" role="alert">{error}</p>}
      </div>
    </main>
  );
}

type Loaded = { controller: AssistantController; Page: typeof import('../modules/assistant/ui').AssistantPage; role: UserRole };

/** Downloads what the tester saw, for one case of test-data/chatbot/manual-test-cases.md (ADR-036). */
function TranscriptButton({ loaded, session, level }: { loaded: Loaded; session: Session; level: FeatureLevel }) {
  const [caseId, setCaseId] = useState('');
  const download = () => {
    const at = new Date();
    const snapshot = loaded.controller.getSnapshot();
    const text = buildTranscript({ caseId: caseId.trim(), username: session.username, role: loaded.role, featureLevel: level, exportedAt: at,
      messages: snapshot.messages, pendingAction: snapshot.pendingAction });
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: transcriptFileName(caseId, at) });
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <span className="app-transcript">
      <input value={caseId} onChange={(event) => setCaseId(event.target.value)} placeholder="Case (vd B2.1)" aria-label="Mã case đang test" />
      <button type="button" className="app-btn" onClick={download}>Tải bản ghi</button>
    </span>
  );
}

function ChatScreen({ session, onExit }: { session: Session; onExit(): void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState<FeatureLevel>('MVP');

  useEffect(() => {
    let controller: AssistantController | null = null;
    let cancelled = false;
    (async () => {
      // Lazy: LangGraph is not part of the initial bundle (detailed-spec 3.1).
      const [module, ui] = await Promise.all([import('../modules/assistant'), import('../modules/assistant/ui')]);
      const role = module.roleFromRoleId(session.roleId);
      if (!role) throw new Error('Vai trò của tài khoản này chưa được hỗ trợ trợ lý.');
      const host: AssistantHost = {
        apiFetch,
        getAccessToken,
        user: {
          userId: session.userId, roleId: session.roleId, role, displayName: session.username,
          customerId: role === 'CUSTOMER' ? await findCustomerId(session.userId) : null,
        },
        endpoints: { api: API_BASE, assistant: ASSISTANT_BASE },
        timeZone: TIME_ZONE,
        navigate: (path) => window.open(`${MAIN_WEB_URL}${path}`, '_blank', 'noopener'),
        onAuthExpired: onExit,
      };
      controller = module.createAssistant(host);
      if (cancelled) { controller.dispose(); return; }
      controller.subscribe(() => setLevel(controller!.getSnapshot().featureLevel));
      setLevel(controller.getSnapshot().featureLevel);
      setLoaded({ controller, Page: ui.AssistantPage, role });
    })().catch((reason: unknown) => setError((reason as Error).message));
    return () => { cancelled = true; controller?.dispose(); };
  }, [session, onExit]);

  const signOut = () => {
    loaded?.controller.reset();
    void logout();
    onExit();
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <strong>Trợ lý sửa chữa</strong>
        {loaded && <span className="app-chip">{ROLE_LABEL[loaded.role]}</span>}
        {loaded && <span className="app-chip">{session.username}</span>}
        {loaded && <span className="app-chip">{LEVEL_LABEL[level]}</span>}
        {loaded && <TranscriptButton loaded={loaded} session={session} level={level} />}
        <button type="button" className="app-btn app-header__out" onClick={signOut}>Đổi tài khoản</button>
      </header>
      <main className="app-main">
        {error && <p className="app-error" role="alert">{error}</p>}
        {!error && !loaded && <p className="app-muted app-loading">Đang tải trợ lý…</p>}
        {loaded && (
          <loaded.Page
            controller={loaded.controller}
            quickReplies={QUICK_REPLIES[loaded.role]}
            imageHosts={IMAGE_HOSTS}
            showMetrics
            onNavigate={(path) => window.open(`${MAIN_WEB_URL}${path}`, '_blank', 'noopener')}
          />
        )}
      </main>
    </div>
  );
}

export function App() {
  const [session, setSession] = useState<Session | null>(readSession);

  useEffect(() => {
    const expired = () => setSession(null);
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  }, []);

  const [exit] = useState(() => () => setSession(null));
  if (!session) return <AccountPicker onLogin={setSession} />;
  return <ChatScreen session={session} onExit={exit} />;
}
