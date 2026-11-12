import { Navigate, useLocation } from 'react-router-dom';
import { isAdminUser, useAuth } from './AuthContext';
import type { ReactNode } from 'react';

export default function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  return user ? <>{children}</> : <Navigate to="/login" replace state={{ from: location.pathname }} />;
}

export function AdminRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return isAdminUser(user) ? <>{children}</> : <Navigate to="/" replace />;
}

export function hasRole(user: ReturnType<typeof useAuth>['user'], ...roleIds: number[]) {
  return user !== null && roleIds.includes(user.roleId);
}
