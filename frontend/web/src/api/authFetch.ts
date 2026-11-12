import { refresh, type AuthSession } from './identity';
import { apiRequest } from './apiTransport';

const STORAGE_KEY = 'retailcare.session';
const SESSION_UPDATED_EVENT = 'retailcare.session.updated';

type StoredSession = { accessToken?: string; refreshToken?: string; user?: unknown };

let refreshInFlight: Promise<AuthSession> | null = null;

function readSession(): StoredSession | null {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as StoredSession | null; }
  catch { return null; }
}

function refreshOnce(refreshToken: string) {
  if (!refreshInFlight) {
    refreshInFlight = refresh(refreshToken).finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const session = readSession();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) headers.set('Content-Type', 'application/json');
  if (session?.accessToken) headers.set('Authorization', `Bearer ${session.accessToken}`);
  const response = await apiRequest(input, { ...init, headers });
  if (response.status !== 401 || !session?.refreshToken) return response;

  try {
    const nextSession = await refreshOnce(session.refreshToken);
    const currentSession = readSession();
    // A different tab/request may have rotated the token while this request was
    // waiting. Never overwrite that newer session with an older result.
    if (!currentSession?.refreshToken || currentSession.refreshToken === session.refreshToken) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSession));
    }
    window.dispatchEvent(new CustomEvent(SESSION_UPDATED_EVENT));
    const retryHeaders = new Headers(init.headers);
    if (!retryHeaders.has('Content-Type') && init.body) retryHeaders.set('Content-Type', 'application/json');
    retryHeaders.set('Authorization', `Bearer ${nextSession.accessToken}`);
    return apiRequest(input, { ...init, headers: retryHeaders });
  } catch {
    // Do not clear a session that another request has already refreshed.
    if (readSession()?.refreshToken === session.refreshToken) localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(SESSION_UPDATED_EVENT));
    return response;
  }
}
