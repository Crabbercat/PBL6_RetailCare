import { invalidData } from './errorMessages';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getOutboxMonitoring, listAdminRecords } from './admin';

describe('Admin API', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	const operation = { operationId: 1, orderId: 2, caseId: null, attempts: 3, lastError: null, updatedAt: '2026-12-28T08:00:00' };
	const snapshot = { statuses: [{ status: 'FAILED', count: 1 }], retryAttempts: 2, staleFailedSeconds: 900, staleFailed: [operation] };

	it.each([
		{ body: [] }, { body: null }, { body: {} },
		{ body: { ...snapshot, staleFailed: null } },
		{ body: { ...snapshot, statuses: [null] } },
		{ body: { ...snapshot, statuses: [{ status: 'FAILED', count: '1' }] } },
		{ body: { ...snapshot, staleFailed: [{ ...operation, lastError: {} }] } },
		{ body: { ...snapshot, retryAttempts: -1 } },
	])('rejects malformed outbox data before rendering: $body', async ({ body }) => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(body)));
		await expect(getOutboxMonitoring()).rejects.toThrow(invalidData);
	});

	it('recovers after an empty response and accepts empty lists and nullable fields', async () => {
		const empty = { ...snapshot, statuses: [], staleFailed: [], retryAttempts: 0 };
		vi.stubGlobal('fetch', vi.fn()
			.mockResolvedValueOnce(new Response(null, { status: 204 }))
			.mockResolvedValueOnce(Response.json(empty))
			.mockResolvedValueOnce(Response.json(snapshot)));
		await expect(getOutboxMonitoring()).rejects.toThrow(invalidData);
		await expect(getOutboxMonitoring()).resolves.toEqual(empty);
		await expect(getOutboxMonitoring()).resolves.toEqual(snapshot);
	});

	it('loads and maps customer records from the Sales API', async () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([{
			customerId: 7,
			userId: 12,
			fullname: 'Test Customer',
			phone: '0900000000',
			address: 'Nha Trang',
			email: 'customer@example.com',
		}]), { status: 200 }));
		vi.stubGlobal('fetch', fetchMock);

		const records = await listAdminRecords('customers');

		expect(new URL(fetchMock.mock.calls[0][0] as string).pathname).toBe('/api/v1/sales/customers');
		expect(records).toEqual([{
			customer_id: 7,
			user_id: 12,
			fullname: 'Test Customer',
			phone: '0900000000',
			address: 'Nha Trang',
			email: 'customer@example.com',
		}]);
	});

	it('loads and maps order records from the Sales API', async () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([{
			orderId: 21,
			customerId: 7,
			createdBy: 3,
			totalAmount: 125000,
			status: 'PENDING',
			createdAt: '2026-10-25T12:00:00',
		}]), { status: 200 }));
		vi.stubGlobal('fetch', fetchMock);

		const records = await listAdminRecords('orders');

		expect(new URL(fetchMock.mock.calls[0][0] as string).pathname).toBe('/api/v1/sales/orders');
		expect(records).toEqual([{
			order_id: 21,
			customer_id: 7,
			created_by: 3,
			total_amount: 125000,
			status: 'PENDING',
			created_at: '2026-10-25T12:00:00',
		}]);
	});
});
