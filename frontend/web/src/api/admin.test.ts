import { afterEach, describe, expect, it, vi } from 'vitest';
import { listAdminRecords } from './admin';

describe('Admin API', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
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
