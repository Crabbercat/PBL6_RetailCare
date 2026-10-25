import type { AdminCollection, AdminRecord } from '../pages/admin/adminSchema';
import { salesApiUrl } from './baseUrls';

type ApiRecord = Record<string, unknown>;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(salesApiUrl(path), {
		...init,
		headers: {
			'Content-Type': 'application/json',
			...init?.headers,
		},
	});

	if (!response.ok) {
		const body = await response.json().catch(() => null) as { message?: string; detail?: string } | null;
		throw new Error(body?.message ?? body?.detail ?? `Backend API ${path} failed with status ${response.status}`);
	}

	if (response.status === 204) return undefined as T;
	return response.json() as Promise<T>;
}

function customerRecord(record: ApiRecord): AdminRecord {
	return {
		customer_id: record.customerId as number,
		user_id: record.userId as number | null,
		fullname: record.fullname as string | null,
		phone: record.phone as string | null,
		address: record.address as string | null,
		email: record.email as string | null,
	};
}

function orderRecord(record: ApiRecord): AdminRecord {
	return {
		order_id: record.orderId as number,
		customer_id: record.customerId as number,
		created_by: record.createdBy as number | null,
		total_amount: record.totalAmount as number | null,
		status: record.status as string | null,
		created_at: record.createdAt as string | null,
	};
}

export async function listAdminRecords(collection: AdminCollection): Promise<AdminRecord[]> {
	if (collection === 'customers') {
		const records = await request<ApiRecord[]>('/customers?page=1&size=100');
		return records.map(customerRecord);
	}
	const records = await request<ApiRecord[]>('/orders?page=1&size=100');
	return records.map(orderRecord);
}

export function createAdminRecord(collection: AdminCollection, record: AdminRecord) {
	if (collection === 'customers') {
		return request<ApiRecord>('/customers', {
			method: 'POST',
			body: JSON.stringify({
				fullname: record.fullname,
				phone: record.phone,
				address: record.address,
				email: record.email,
			}),
		}).then(customerRecord);
	}

	return request<ApiRecord>('/orders', {
		method: 'POST',
		body: JSON.stringify({
			customerId: record.customer_id,
			items: [{
				variantId: record.variant_id,
				quantity: record.quantity,
				unitPrice: record.unit_price,
			}],
		}),
	}).then(orderRecord);
}

export function updateAdminRecord(collection: AdminCollection, id: string, record: AdminRecord) {
	if (collection === 'customers') {
		return request<ApiRecord>(`/customers/${encodeURIComponent(id)}`, {
			method: 'PUT',
			body: JSON.stringify({
				fullname: record.fullname,
				phone: record.phone,
				address: record.address,
				email: record.email,
			}),
		}).then(customerRecord);
	}

	return request<ApiRecord>(`/orders/${encodeURIComponent(id)}/status`, {
		method: 'PATCH',
		body: JSON.stringify({ status: record.status }),
	}).then(orderRecord);
}

export function deleteAdminRecord(collection: AdminCollection, id: string) {
	if (collection !== 'customers') {
		throw new Error('The Sales API does not support deleting orders.');
	}
	return request<void>(`/customers/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
