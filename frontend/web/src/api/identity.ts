import { readApi } from './errorMessages';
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
  return readApi<AuthSession>(response, 'login');
}

export async function register(username: string, email: string, password: string): Promise<AuthSession> {
  const response = await apiRequest(identityApiUrl('/auth/register'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, email, password }),
  });
  return readApi<AuthSession>(response, 'register');
}

export async function refresh(refreshToken: string): Promise<AuthSession> {
  const response = await apiRequest(identityApiUrl('/auth/refresh'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken }) });
  return readApi<AuthSession>(response, 'refresh');
}

export async function logout(refreshToken?: string) {
  await apiRequest(identityApiUrl('/auth/logout'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken }) });
}
