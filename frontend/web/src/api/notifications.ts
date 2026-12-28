import { readApi } from './errorMessages';
import { identityApiUrl } from './baseUrls';
import { authFetch } from './authFetch';

export type Notification = { notificationId: number; userId: number; message: string; isRead: boolean; createdAt: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await authFetch(identityApiUrl(path), {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) }, ...init,
  });
  return readApi<T>(response, path);
}
// Translate only known historical system templates, never free-form staff messages.
const legacyRepairs = new Map([
  ['đã sửa xong. Vui lòng đến cửa hàng để nhận lại máy.',
    'is complete. Please pick up your device at the store.'],
  ['đã được kỹ thuật viên xác nhận bàn giao máy. Vui lòng xác nhận đã nhận máy trong vòng 24 giờ (quá 24 giờ hệ thống sẽ tự động xác nhận).',
    'was marked as handed over by the technician. Please confirm receipt within 24 hours. Otherwise, receipt will be confirmed automatically.'],
  ['đã được hệ thống tự động xác nhận đã nhận máy sau 24 giờ kể từ khi kỹ thuật viên bàn giao.',
    'was automatically marked as received 24 hours after the technician handed over the device.'],
]);

export function displayNotification(item: Notification): Notification {
  const match = /^Phiếu sửa chữa #(\d+) (.+)$/.exec(item.message);
  const text = match && legacyRepairs.get(match[2]);
  return match && text ? { ...item, message: `Repair #${match[1]} ${text}` } : item;
}

export async function listNotifications(userId: number) {
  const items = await request<Notification[]>(`/users/${userId}/notifications`);
  return items.map(displayNotification);
}
export async function markNotificationRead(id: number) {
  const item = await request<Notification>(`/notifications/${id}/read`, { method: 'PATCH' });
  return displayNotification(item);
}
export function deleteNotification(id: number) { return request<void>(`/notifications/${id}`, { method: 'DELETE' }); }

export function notificationTarget(message:string) {
  const order=/^(?:Order|Đơn hàng)\s*#(\d+)\b/i.exec(message.trim());
  if(order) return '/orders/'+order[1];
  const repair=/^(?:Repair|Phiếu sửa chữa)\s*#(\d+)\b/i.exec(message.trim());
  return repair ? '/repair?repair='+repair[1] : null;
}
