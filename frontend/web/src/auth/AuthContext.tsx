import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { logout as apiLogout, type AuthSession, type SessionUser } from '../api/identity';

type AuthContextValue = { user: SessionUser | null; session: AuthSession | null; signIn: (session: AuthSession) => void; signOut: () => void };
const AuthContext = createContext<AuthContextValue | null>(null);
const STORAGE_KEY = 'retailcare.session';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as AuthSession | null; } catch { return null; }
  });
  useEffect(() => {
    const syncSession = () => {
      try { setSession(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as AuthSession | null); } catch { setSession(null); }
    };
    window.addEventListener('retailcare.session.updated', syncSession);
    return () => window.removeEventListener('retailcare.session.updated', syncSession);
  }, []);
  const value = useMemo(() => ({
    user: session,
    session,
    signIn: (nextSession: AuthSession) => { localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSession)); setSession(nextSession); },
    signOut: () => { void apiLogout(session?.refreshToken); localStorage.removeItem(STORAGE_KEY); setSession(null); },
  }), [session]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

export function isAdminUser(user: SessionUser | null) {
  return user?.roleId === 1;
}
