import { identityApiUrl } from './baseUrls';
import { authFetch } from './authFetch';

export type Notification = { notificationId: number; userId: number; message: string; isRead: boolean; createdAt: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await authFetch(identityApiUrl(path), {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) }, ...init,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: string; detail?: string } | null;
    throw new Error(body?.message ?? body?.detail ?? `Notification API failed with status ${response.status}`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
export function listNotifications(userId: number) { return request<Notification[]>(`/v1/users/${userId}/notifications`); }
export function markNotificationRead(id: number) { return request<Notification>(`/v1/notifications/${id}/read`, { method: 'PATCH' }); }
export function deleteNotification(id: number) { return request<void>(`/v1/notifications/${id}`, { method: 'DELETE' }); }
