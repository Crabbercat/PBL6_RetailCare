/**
 * Sign-in for the standalone page (detailed-spec 15). It runs on another port than
 * frontend/web, so it keeps its own session under `assistant:session`, and rewrites
 * the authFetch logic instead of importing it from the main app.
 */

const STORAGE_KEY = 'assistant:session';
export const SESSION_EXPIRED_EVENT = 'assistant:session-expired';

// From config.json through vite.config.ts, which refuses to start or build without them.
export const API_BASE = __APP_CONFIG__.apiGatewayUrl;
export const ASSISTANT_BASE = __APP_CONFIG__.assistantUrl;
export const MAIN_WEB_URL = __APP_CONFIG__.mainWebUrl;
export const TEST_ACCOUNTS = __APP_CONFIG__.testAccounts;
export const TIME_ZONE = __APP_CONFIG__.timeZone;
export const IMAGE_HOSTS = __APP_CONFIG__.imageHosts;

export interface Session {
  userId: number;
  roleId: number;
  username: string;
  accessToken: string;
  refreshToken: string;
}

export function readSession(): Session | null {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Session | null; } catch { return null; }
}

function saveSession(session: Session) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearSession() {
  localStorage.removeItem(STORAGE_KEY);
}

async function authRequest(path: string, body: unknown): Promise<Response> {
  return fetch(`${API_BASE}/api/v1/identity/auth/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function login(username: string, password: string): Promise<Session> {
  const response = await authRequest('login', { username, password });
  if (response.status === 401) throw new Error('Sai tên đăng nhập hoặc mật khẩu');
  if (!response.ok) throw new Error(`Đăng nhập thất bại (${response.status})`);
  const data = await response.json() as Session;
  const session = { userId: data.userId, roleId: data.roleId, username: data.username, accessToken: data.accessToken, refreshToken: data.refreshToken };
  saveSession(session);
  return session;
}

export async function logout() {
  const session = readSession();
  clearSession();
  if (session) await authRequest('logout', { refreshToken: session.refreshToken }).catch(() => undefined);
}

let refreshing: Promise<Session | null> | null = null;

/** Single-flight refresh; returns null (and clears the session) when it fails. */
function refreshSession(): Promise<Session | null> {
  refreshing ??= (async () => {
    const session = readSession();
    if (!session) return null;
    try {
      const response = await authRequest('refresh', { refreshToken: session.refreshToken });
      if (!response.ok) throw new Error('refresh failed');
      const data = await response.json() as Session;
      const next = { ...session, accessToken: data.accessToken, refreshToken: data.refreshToken };
      saveSession(next);
      return next;
    } catch {
      clearSession();
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
      return null;
    }
  })().finally(() => { refreshing = null; });
  return refreshing;
}

function expiresSoon(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number };
    return !payload.exp || payload.exp * 1000 - Date.now() < 30_000;
  } catch {
    return true;
  }
}

/** Access token for the Assistant Gateway stream; refreshed shortly before it expires. */
export async function getAccessToken(): Promise<string | null> {
  const session = readSession();
  if (!session) return null;
  if (!expiresSoon(session.accessToken)) return session.accessToken;
  return (await refreshSession())?.accessToken ?? null;
}

/** fetch with the session token; on 401 refreshes once and retries. */
export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const withToken = (token: string | null) => {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(input, { ...init, headers });
  };
  const response = await withToken(await getAccessToken());
  if (response.status !== 401) return response;
  const next = await refreshSession();
  return next ? withToken(next.accessToken) : response;
}

/** Customer profile of the user (Sales), as frontend/web/src/pages/account/Repair.tsx does. */
export async function findCustomerId(userId: number): Promise<number | null> {
  const response = await apiFetch(`${API_BASE}/api/v1/sales/customers?size=100`);
  if (!response.ok) return null;
  const customers = await response.json() as { customerId: number; userId: number }[];
  return customers.find((customer) => customer.userId === userId)?.customerId ?? null;
}
