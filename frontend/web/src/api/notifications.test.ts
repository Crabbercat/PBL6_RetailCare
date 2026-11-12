import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteNotification, listNotifications, markNotificationRead } from './notifications';

describe('Notifications API', () => {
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
