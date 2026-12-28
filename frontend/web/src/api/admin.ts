import { readApi, invalidData } from './errorMessages';
import type { AdminCollection, AdminRecord } from '../pages/admin/adminSchema';
import { salesApiUrl } from './baseUrls';
import { authFetch } from './authFetch';

type ApiRecord = Record<string, unknown>;

export type OutboxMonitoring = {
	statuses: Array<{ status: string; count: number }>;
	retryAttempts: number;
	staleFailedSeconds: number;
	staleFailed: Array<{ operationId: number; orderId: number; caseId: number | null; attempts: number; lastError: string | null; updatedAt: string }>;
};

function isRecord(value: unknown): value is ApiRecord {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isOutboxSnapshot(value: unknown): value is OutboxMonitoring {
	return isRecord(value)
		&& isCount(value.retryAttempts)
		&& isCount(value.staleFailedSeconds) && value.staleFailedSeconds > 0
		&& Array.isArray(value.statuses)
		&& value.statuses.every(row => isRecord(row)
			&& typeof row.status === 'string' && row.status.trim() !== '' && isCount(row.count))
		&& Array.isArray(value.staleFailed)
		&& value.staleFailed.every(row => isRecord(row)
			&& isCount(row.operationId) && isCount(row.orderId) && isCount(row.attempts)
			&& (row.caseId === null || isCount(row.caseId))
			&& (row.lastError === null || typeof row.lastError === 'string')
			&& typeof row.updatedAt === 'string' && Number.isFinite(Date.parse(row.updatedAt)));
}

export async function getOutboxMonitoring(): Promise<OutboxMonitoring> {
	const snapshot = await request<unknown>('/outbox/monitoring');
	if (!isOutboxSnapshot(snapshot)) throw new Error(invalidData);
	return snapshot;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await authFetch(salesApiUrl(path), {
		...init,
		headers: {
			'Content-Type': 'application/json',
			...init?.headers,
		},
	});

	return readApi<T>(response, path);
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

function mapRecord(record: ApiRecord, fields: string[]): AdminRecord {
	const mapped: AdminRecord = {};
	for (const field of fields) {
		mapped[field] = record[field.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase())] as AdminRecord[string];
	}
	return mapped;
}

const endpointByCollection: Record<Exclude<AdminCollection, 'customers' | 'orders'>, string> = {
	payments: '/payments', payment_cases: '/payment-cases', product_units: '/product-units', warranties: '/warranties',
};
const recordFields: Record<Exclude<AdminCollection, 'customers' | 'orders'>, string[]> = {
	payments: ['payment_id', 'order_id', 'amount', 'method', 'status', 'paid_at'],
	payment_cases: ['case_id', 'order_id', 'payment_id', 'type', 'status', 'amount', 'reason', 'decision_reason', 'restocked_at', 'created_at', 'approved_at'],
	product_units: ['unit_id', 'order_item_id', 'customer_id', 'serial_number', 'sold_at', 'status'],
	warranties: ['warranty_id', 'unit_id', 'type', 'start_date', 'end_date', 'status'],
};

export async function listAdminRecords(collection: AdminCollection): Promise<AdminRecord[]> {
	if (collection === 'customers') {
		const records = await request<ApiRecord[]>('/customers?page=1&size=100');
		return records.map(customerRecord);
	}
	if (collection === 'orders') {
		const records = await request<ApiRecord[]>('/orders?page=1&size=100');
		return records.map(orderRecord);
	}
	const records = await request<ApiRecord[]>(`${endpointByCollection[collection]}?page=1&size=100`);
	return records.map((record) => mapRecord(record, recordFields[collection]));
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

	if (collection === 'orders') return request<ApiRecord>('/orders', {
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

	const endpoint = endpointByCollection[collection];
	const payload = Object.fromEntries(Object.entries(record).map(([key, value]) => [key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()), value]));
	return request<ApiRecord>(endpoint, { method: 'POST', body: JSON.stringify(payload) }).then((created) => mapRecord(created, recordFields[collection]));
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

	if (collection === 'orders') return request<ApiRecord>(`/orders/${encodeURIComponent(id)}/status`, {
		method: 'PATCH',
		body: JSON.stringify({ status: record.status }),
	}).then(orderRecord);

	const endpoint = endpointByCollection[collection];
	const payload = Object.fromEntries(Object.entries(record).map(([key, value]) => [key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()), value]));
	if (collection === 'payment_cases') {
		return request<ApiRecord>(`${endpoint}/${encodeURIComponent(id)}/approval`, { method: 'PATCH', body: JSON.stringify({ approved: payload.status === 'APPROVED', decisionReason: payload.decisionReason ?? null }) }).then((updated) => mapRecord(updated, recordFields[collection]));
	}
	if (collection === 'payments' || collection === 'product_units') {
		return request<ApiRecord>(`${endpoint}/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: JSON.stringify(payload) }).then((updated) => mapRecord(updated, recordFields[collection]));
	}
	return request<ApiRecord>(`${endpoint}/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }).then((updated) => mapRecord(updated, recordFields[collection]));
}

export function deleteAdminRecord(collection: AdminCollection, id: string) {
	if (collection !== 'customers') {
		throw new Error('The Sales API does not support deleting orders.');
	}
	return request<void>(`/customers/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function getOrderOperations(orderId: number) {
	return request<Array<{
		operationId: number; operationType: string; status: string; attempts: number;
		variantId: number | null; quantity: number | null; nextAttemptAt: string | null;
		lastError: string | null;
	}>>('/orders/' + orderId + '/inventory-operations');
}
