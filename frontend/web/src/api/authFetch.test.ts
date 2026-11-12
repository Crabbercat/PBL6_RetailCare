import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authFetch } from './authFetch';

const session = {
  userId: 10, roleId: 4, username: 'customer', email: 'customer@example.com', status: 'ACTIVE',
  accessToken: 'expired-access', refreshToken: 'refresh-1', expiresIn: 900,
};

function installStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

describe('authFetch', () => {
  let storage: ReturnType<typeof installStorage>;

  beforeEach(() => {
    storage = installStorage();
    storage.setItem('retailcare.session', JSON.stringify(session));
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', { dispatchEvent: vi.fn() });
    vi.stubGlobal('CustomEvent', class CustomEvent { constructor(public type: string) {} });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('shares one refresh request across concurrent 401 responses', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const refreshed = { ...session, accessToken: 'access-2', refreshToken: 'refresh-2' };
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.endsWith('/auth/refresh')) return new Response(JSON.stringify(refreshed), { status: 200 });
      if (calls.filter((call) => !call.url.endsWith('/auth/refresh')).length <= 2) return new Response('', { status: 401 });
      return new Response('{}', { status: 200 });
    }));

    const [first, second] = await Promise.all([authFetch('/protected/a'), authFetch('/protected/b')]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(calls.filter((call) => call.url.endsWith('/auth/refresh'))).toHaveLength(1);
    expect(JSON.parse(storage.getItem('retailcare.session')!)).toMatchObject({ accessToken: 'access-2', refreshToken: 'refresh-2' });
  });

  it('performs only one retry and does not refresh in a loop', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('/auth/refresh')) return new Response(JSON.stringify({ ...session, accessToken: 'access-2', refreshToken: 'refresh-2' }), { status: 200 });
      return new Response('', { status: 401 });
    }));

    const response = await authFetch('/protected');

    expect(response.status).toBe(401);
    expect(calls.filter((url) => url.endsWith('/auth/refresh'))).toHaveLength(1);
    expect(calls.filter((url) => url === '/protected')).toHaveLength(2);
  });
});
