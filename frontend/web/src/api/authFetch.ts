import { refresh } from './identity';

const STORAGE_KEY = 'retailcare.session';
const SESSION_UPDATED_EVENT = 'retailcare.session.updated';

type StoredSession = { accessToken?: string; refreshToken?: string; user?: unknown };

export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  let session: StoredSession | null = null;
  try { session = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as StoredSession | null; } catch { session = null; }
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) headers.set('Content-Type', 'application/json');
  if (session?.accessToken) headers.set('Authorization', `Bearer ${session.accessToken}`);
  const response = await fetch(input, { ...init, headers });
  if (response.status !== 401 || !session?.refreshToken) return response;

  try {
    const nextSession = await refresh(session.refreshToken);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSession));
    window.dispatchEvent(new CustomEvent(SESSION_UPDATED_EVENT));
    const retryHeaders = new Headers(init.headers);
    if (!retryHeaders.has('Content-Type') && init.body) retryHeaders.set('Content-Type', 'application/json');
    retryHeaders.set('Authorization', `Bearer ${nextSession.accessToken}`);
    return fetch(input, { ...init, headers: retryHeaders });
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(SESSION_UPDATED_EVENT));
    return response;
  }
}
