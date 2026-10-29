import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { SessionUser } from '../api/identity';

type AuthContextValue = { user: SessionUser | null; signIn: (user: SessionUser) => void; signOut: () => void };
const AuthContext = createContext<AuthContextValue | null>(null);
const STORAGE_KEY = 'retailcare.session';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as SessionUser | null; } catch { return null; }
  });
  const value = useMemo(() => ({
    user,
    signIn: (nextUser: SessionUser) => { localStorage.setItem(STORAGE_KEY, JSON.stringify(nextUser)); setUser(nextUser); },
    signOut: () => { localStorage.removeItem(STORAGE_KEY); setUser(null); },
  }), [user]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
