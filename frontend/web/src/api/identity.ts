import { identityApiUrl } from './baseUrls';

export type SessionUser = {
  userId: number;
  roleId: number;
  username: string;
  email: string;
  status: string;
};

export async function login(username: string, password: string): Promise<SessionUser> {
  const response = await fetch(identityApiUrl('/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!response.ok) throw new Error(response.status === 401 ? 'Invalid username or password' : `Login failed (${response.status})`);
  return response.json() as Promise<SessionUser>;
}

export async function register(username: string, email: string, password: string): Promise<SessionUser> {
  const response = await fetch(identityApiUrl('/auth/register'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, email, password }),
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(response.status === 409 ? 'Username or email already exists' : message || `Registration failed (${response.status})`);
  }
  return response.json() as Promise<SessionUser>;
}
