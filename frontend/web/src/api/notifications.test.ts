import { afterEach, describe, expect, it, vi } from 'vitest';
import { notificationTarget, deleteNotification, displayNotification, listNotifications, markNotificationRead } from './notifications';

describe('Notifications API', () => {
	it.each([
		['đã sửa xong. Vui lòng đến cửa hàng để nhận lại máy.', 'is complete. Please pick up your device at the store.'],
		['đã được kỹ thuật viên xác nhận bàn giao máy. Vui lòng xác nhận đã nhận máy trong vòng 24 giờ (quá 24 giờ hệ thống sẽ tự động xác nhận).', 'was marked as handed over by the technician. Please confirm receipt within 24 hours. Otherwise, receipt will be confirmed automatically.'],
		['đã được hệ thống tự động xác nhận đã nhận máy sau 24 giờ kể từ khi kỹ thuật viên bàn giao.', 'was automatically marked as received 24 hours after the technician handed over the device.'],
	])('shows historical repair notifications in English: %s', (source, translated) => {
		const item = { notificationId: 1, userId: 2, isRead: false, createdAt: '', message: 'Phiếu sửa chữa #42 ' + source };
		expect(displayNotification(item)).toEqual({ ...item, message: 'Repair #42 ' + translated });
		expect(displayNotification({ ...item, message: 'Ghi chú riêng' }).message).toBe('Ghi chú riêng');
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('requests a user notification list through the identity gateway route', async () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response('[]', { status: 200 }));
		vi.stubGlobal('fetch', fetchMock);

		await listNotifications(7);

		expect(new URL(fetchMock.mock.calls[0][0] as string).pathname)
			.toBe('/api/v1/identity/users/7/notifications');
	});

	it('marks a notification as read through the identity gateway route', async () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
		vi.stubGlobal('fetch', fetchMock);

		await markNotificationRead(12);

		expect(new URL(fetchMock.mock.calls[0][0] as string).pathname)
			.toBe('/api/v1/identity/notifications/12/read');
		expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'PATCH' });
	});

	it('deletes a notification through the identity gateway route', async () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);

		await deleteNotification(12);

		expect(new URL(fetchMock.mock.calls[0][0] as string).pathname)
			.toBe('/api/v1/identity/notifications/12');
		expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'DELETE' });
	});
});

it('links only identified order and repair notifications',()=>{
  expect(notificationTarget('Order #67 - Payment: SUCCESS')).toBe('/orders/67');
  expect(notificationTarget('Repair #52 status COMPLETED')).toBe('/repair?repair=52');
  expect(notificationTarget('Phiếu sửa chữa #12 đã sửa xong')).toBe('/repair?repair=12');
  expect(notificationTarget('Demo: Invoice dispute received.')).toBeNull();
});
