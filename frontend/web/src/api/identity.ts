import { identityApiUrl } from './baseUrls';
import { apiRequest } from './apiTransport';

export type SessionUser = {
  userId: number;
  roleId: number;
  username: string;
  email: string;
  status: string;
};

export type AuthSession = SessionUser & { accessToken: string; refreshToken: string; expiresIn: number };

export async function login(username: string, password: string): Promise<AuthSession> {
  const response = await apiRequest(identityApiUrl('/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!response.ok) throw new Error(response.status === 401 ? 'Invalid username or password' : `Login failed (${response.status})`);
  return response.json() as Promise<AuthSession>;
}

export async function register(username: string, email: string, password: string): Promise<AuthSession> {
  const response = await apiRequest(identityApiUrl('/auth/register'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, email, password }),
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(response.status === 409 ? 'Username or email already exists' : message || `Registration failed (${response.status})`);
  }
  return response.json() as Promise<AuthSession>;
}

export async function refresh(refreshToken: string): Promise<AuthSession> {
  const response = await apiRequest(identityApiUrl('/auth/refresh'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken }) });
  if (!response.ok) throw new Error('Session expired');
  return response.json() as Promise<AuthSession>;
}

export async function logout(refreshToken?: string) {
  await apiRequest(identityApiUrl('/auth/logout'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken }) });
}
